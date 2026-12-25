package com.oneterm.calendar;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.oneterm.calendar.core.CalendarTimeUtils;
import com.oneterm.calendar.core.ConflictDetector;
import com.oneterm.calendar.core.ConflictFreeSlotFinder;
import com.oneterm.calendar.core.IcsExporter;
import com.oneterm.calendar.core.ReviewPathScheduler;
import com.oneterm.calendar.core.WorkloadCalculator;
import com.oneterm.calendar.dto.ApplyConflictResolutionRequest;
import com.oneterm.calendar.dto.BatchCreateReviewTopicsRequest;
import com.oneterm.calendar.dto.CalendarEventDto;
import com.oneterm.calendar.dto.CalendarOverviewResponse;
import com.oneterm.calendar.dto.ConflictPairDto;
import com.oneterm.calendar.dto.ConflictResolutionOptionDto;
import com.oneterm.calendar.dto.CreateReviewTopicRequest;
import com.oneterm.calendar.dto.ResolveConflictRequest;
import com.oneterm.calendar.dto.ResolveConflictResponse;
import com.oneterm.calendar.dto.ReviewTopicDto;
import com.oneterm.calendar.dto.ScheduleReviewTopicsRequest;
import com.oneterm.calendar.dto.SuggestCourseTopicsRequest;
import com.oneterm.calendar.dto.SuggestCourseTopicsResponse;
import com.oneterm.calendar.dto.UpdateReviewTopicRequest;
import com.oneterm.common.BusinessException;
import com.oneterm.common.CurrentUserProvider;
import com.oneterm.common.ErrorCode;
import com.oneterm.extract.dto.EventInputDto;
import com.oneterm.extract.service.EventService;
import com.oneterm.llm.ChatMessage;
import com.oneterm.llm.ChatResult;
import com.oneterm.llm.LlmGateway;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * 日历、冲突检测、任务密度热力图、考前复习排期、考点体系智能提炼与 ICS 导出业务服务。
 */
@Service
public class CalendarService {

    private final CalendarRepository calendarRepository;
    private final CurrentUserProvider currentUserProvider;
    private final LlmGateway llmGateway;
    private final ObjectMapper objectMapper;
    private final EventService eventService;

    public CalendarService(CalendarRepository calendarRepository, CurrentUserProvider currentUserProvider) {
        this(calendarRepository, currentUserProvider, null, new ObjectMapper(), null);
    }

    public CalendarService(
            CalendarRepository calendarRepository,
            CurrentUserProvider currentUserProvider,
            LlmGateway llmGateway,
            ObjectMapper objectMapper
    ) {
        this(calendarRepository, currentUserProvider, llmGateway, objectMapper, null);
    }

    @Autowired
    public CalendarService(
            CalendarRepository calendarRepository,
            CurrentUserProvider currentUserProvider,
            @Autowired(required = false) LlmGateway llmGateway,
            ObjectMapper objectMapper,
            @Autowired(required = false) EventService eventService
    ) {
        this.calendarRepository = calendarRepository;
        this.currentUserProvider = currentUserProvider;
        this.llmGateway = llmGateway;
        this.objectMapper = objectMapper != null ? objectMapper : new ObjectMapper();
        this.eventService = eventService;
    }

    public CalendarOverviewResponse getOverview(String semesterStartRaw, String semesterEndRaw) {
        long userId = currentUserProvider.requireCurrentUserId();
        LocalDate semesterStart = parseOptionalDate(semesterStartRaw, "semesterStart");
        LocalDate semesterEnd = parseOptionalDate(semesterEndRaw, "semesterEnd");

        List<CalendarEventDto> events = calendarRepository.findEventsByUserId(userId);
        List<ReviewTopicDto> reviewTopics = calendarRepository.findReviewTopicsByUserId(userId, null);
        List<ConflictPairDto> conflicts = ConflictDetector.detectConflicts(events);

        WorkloadCalculator.WorkloadSummary summary = WorkloadCalculator.calculate(
                events,
                reviewTopics,
                semesterStart,
                semesterEnd
        );

        return new CalendarOverviewResponse(
                events,
                reviewTopics,
                conflicts,
                summary.dailyHeatmap(),
                summary.weeklyDensity(),
                summary.freestDay(),
                summary.busiestDay(),
                summary.busiestWeek()
        );
    }

    public List<ConflictPairDto> getConflicts() {
        long userId = currentUserProvider.requireCurrentUserId();
        List<CalendarEventDto> events = calendarRepository.findEventsByUserId(userId);
        return ConflictDetector.detectConflicts(events);
    }

    /**
     * 智能分析指定冲突对并给出 2 套可执行调解方案（结合无冲突空闲时段查找与优先级评估）。
     */
    public ResolveConflictResponse resolveConflict(ResolveConflictRequest request) {
        long userId = currentUserProvider.requireCurrentUserId();
        if (request == null || request.eventAId() == null || request.eventBId() == null) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "请指定冲突双方事件 ID");
        }
        if (request.eventAId().equals(request.eventBId())) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "冲突事件不能为同一条日程");
        }

        CalendarEventDto eventA = calendarRepository.findEventByIdAndUserId(request.eventAId(), userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "冲突事件不存在或无权访问"));
        CalendarEventDto eventB = calendarRepository.findEventByIdAndUserId(request.eventBId(), userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "冲突事件不存在或无权访问"));

        List<CalendarEventDto> allEvents = calendarRepository.findEventsByUserId(userId);
        ConflictFreeSlotFinder.MovableChoice choice = ConflictFreeSlotFinder.chooseMovableEvent(eventA, eventB);
        List<ConflictFreeSlotFinder.FreeSlot> freeSlots = ConflictFreeSlotFinder.findFreeSlots(choice.movableEvent(), allEvents, 3);

        ResolveConflictResponse fallback = buildDeterministicResolution(eventA, eventB, choice, freeSlots);

        if (llmGateway != null && !llmGateway.isMockMode()) {
            ResolveConflictResponse llmEnhanced = tryResolveWithLlm(userId, eventA, eventB, choice, freeSlots, fallback);
            if (llmEnhanced != null) {
                return llmEnhanced;
            }
        }
        return fallback;
    }

    /**
     * 一键应用冲突改期方案并同步更新 RAG 向量切片（强制校验 user_id 隔离）。
     */
    @Transactional
    public CalendarEventDto applyConflictResolution(ApplyConflictResolutionRequest request) {
        long userId = currentUserProvider.requireCurrentUserId();
        if (request == null || request.targetEventId() == null) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "请选择需要调整时间的日程");
        }
        ZonedDateTime newStart;
        ZonedDateTime newEnd;
        try {
            newStart = CalendarTimeUtils.parseShanghaiDateTime(request.newStartTime());
            newEnd = CalendarTimeUtils.parseShanghaiDateTime(request.newEndTime());
        } catch (IllegalArgumentException ex) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "改期时间格式不合法，应为 ISO 8601 时间戳");
        }
        if (!newStart.isBefore(newEnd)) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "结束时间必须晚于开始时间");
        }

        String formattedStart = CalendarTimeUtils.formatShanghaiDateTime(newStart);
        String formattedEnd = CalendarTimeUtils.formatShanghaiDateTime(newEnd);

        CalendarEventDto existing = calendarRepository.findEventByIdAndUserId(request.targetEventId(), userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "目标日程不存在或无权修改"));

        if (eventService != null) {
            EventInputDto input = new EventInputDto(
                    existing.type(),
                    existing.title(),
                    formattedStart,
                    formattedEnd,
                    existing.location(),
                    existing.courseName(),
                    existing.sourceText() != null ? existing.sourceText() : existing.title()
            );
            eventService.updateEvent(userId, existing.id(), input);
        } else {
            int updated = calendarRepository.updateEventTime(existing.id(), userId, formattedStart, formattedEnd);
            if (updated == 0) {
                throw new BusinessException(ErrorCode.NOT_FOUND, "目标日程不存在或无权修改");
            }
        }

        return calendarRepository.findEventByIdAndUserId(existing.id(), userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "读取改期后的日程失败"));
    }

    private ResolveConflictResponse buildDeterministicResolution(
            CalendarEventDto eventA,
            CalendarEventDto eventB,
            ConflictFreeSlotFinder.MovableChoice choice,
            List<ConflictFreeSlotFinder.FreeSlot> freeSlots
    ) {
        CalendarEventDto movable = choice.movableEvent();
        CalendarEventDto fixed = choice.fixedEvent();
        String movableTypeLabel = ConflictFreeSlotFinder.eventTypeLabel(movable.type());
        String fixedTypeLabel = ConflictFreeSlotFinder.eventTypeLabel(fixed.type());

        String summary = String.format(
                "优先级评估：「%s」（%s，优先级 %d）高于「%s」（%s，优先级 %d），建议保留前者原时段，调整后者或发送协调说明。",
                fixed.title(), fixedTypeLabel, choice.fixedPriority(),
                movable.title(), movableTypeLabel, choice.movablePriority()
        );

        String leaveText = buildLeaveMessage(movable, fixed, freeSlots);
        List<ConflictResolutionOptionDto> options = new ArrayList<>();

        if (!freeSlots.isEmpty()) {
            ConflictFreeSlotFinder.FreeSlot slot1 = freeSlots.get(0);
            options.add(new ConflictResolutionOptionDto(
                    "opt-reschedule-1",
                    "顺延调整至空闲时段：" + slot1.label(),
                    "RESCHEDULE",
                    "将「" + movable.title() + "」改期至 " + slot1.label() + "，经区间校验与本周其他日程零重叠。",
                    movable.id(),
                    movable.title(),
                    slot1.startTime(),
                    slot1.endTime(),
                    null,
                    true
            ));
        }

        if (freeSlots.size() >= 2) {
            ConflictFreeSlotFinder.FreeSlot slot2 = freeSlots.get(1);
            options.add(new ConflictResolutionOptionDto(
                    "opt-reschedule-2",
                    "备选空闲时段：" + slot2.label(),
                    "RESCHEDULE",
                    "如首选时段不便，可改期至 " + slot2.label() + "（同样与全部现有日程零冲突）。",
                    movable.id(),
                    movable.title(),
                    slot2.startTime(),
                    slot2.endTime(),
                    null,
                    false
            ));
        } else {
            options.add(new ConflictResolutionOptionDto(
                    "opt-leave",
                    "生成请假/调课协调说明",
                    "LEAVE_REQUEST",
                    "若「" + movable.title() + "」时间固定无法自行改期，可直接复制以下说明发送给任课老师或组织者。",
                    movable.id(),
                    movable.title(),
                    null,
                    null,
                    leaveText,
                    options.isEmpty()
            ));
        }

        // 确保同时提供一份可直接复制的协调请假文案作为兜底参考（若已有两个改期则附加为第 3 项，否则已在上方）
        if (options.size() == 2 && "RESCHEDULE".equals(options.get(1).strategyType())) {
            options.add(new ConflictResolutionOptionDto(
                    "opt-leave",
                    "保留现状并发送请假协调说明",
                    "LEAVE_REQUEST",
                    "若该时段无法改期，可一键复制规范说明与教师或负责人沟通。",
                    movable.id(),
                    movable.title(),
                    null,
                    null,
                    leaveText,
                    false
            ));
        }

        return new ResolveConflictResponse(eventA.id(), eventB.id(), summary, options);
    }

    private String buildLeaveMessage(
            CalendarEventDto movable,
            CalendarEventDto fixed,
            List<ConflictFreeSlotFinder.FreeSlot> freeSlots
    ) {
        String slotHint = freeSlots.isEmpty()
                ? "其他空闲教学时段"
                : freeSlots.get(0).label();
        String movableTime = formatCompactRange(movable.startTime(), movable.endTime());
        String fixedTime = formatCompactRange(fixed.startTime(), fixed.endTime());
        return String.format(
                "老师/负责人您好，我在 %s 安排的「%s」与 %s 的「%s」存在时间冲突。因后者考核/安排优先级较高无法调整，申请协调将「%s」调至 %s 或予以请假报备，烦请确认，谢谢。",
                movableTime, movable.title(),
                fixedTime, fixed.title(),
                movable.title(), slotHint
        );
    }

    private String formatCompactRange(String startRaw, String endRaw) {
        try {
            ZonedDateTime st = CalendarTimeUtils.parseShanghaiDateTime(startRaw);
            ZonedDateTime et = CalendarTimeUtils.parseShanghaiDateTime(endRaw);
            return String.format("%02d-%02d %02d:%02d-%02d:%02d",
                    st.getMonthValue(), st.getDayOfMonth(),
                    st.getHour(), st.getMinute(), et.getHour(), et.getMinute());
        } catch (IllegalArgumentException ex) {
            return startRaw;
        }
    }

    private ResolveConflictResponse tryResolveWithLlm(
            long userId,
            CalendarEventDto eventA,
            CalendarEventDto eventB,
            ConflictFreeSlotFinder.MovableChoice choice,
            List<ConflictFreeSlotFinder.FreeSlot> freeSlots,
            ResolveConflictResponse fallback
    ) {
        try {
            String slotsJson = objectMapper.writeValueAsString(freeSlots);
            List<ChatMessage> messages = List.of(
                    ChatMessage.system("""
                            你是高校教务日程冲突调解助手。请严格基于输入的冲突事件、优先级及真实空闲时间槽输出 JSON 对象：
                            {"analysisSummary":"一句话说明冲突权衡结论","recommendedReason":"给首选改期方案的一句理由","leaveMessage":"80字内礼貌规范的请假或调课协调说明"}
                            要求：严禁输出 Markdown 代码块，严禁虚构空闲时段，禁止包含任何表情符号。
                            """),
                    ChatMessage.user(String.format(
                            "固定事件：%s（%s，%s~%s）；可挪动事件：%s（%s，%s~%s）；真实无冲突槽位：%s",
                            choice.fixedEvent().title(), choice.fixedEvent().type(),
                            choice.fixedEvent().startTime(), choice.fixedEvent().endTime(),
                            choice.movableEvent().title(), choice.movableEvent().type(),
                            choice.movableEvent().startTime(), choice.movableEvent().endTime(),
                            slotsJson
                    ))
            );
            ChatResult res = llmGateway.chat(userId, "conflict_resolve", messages);
            if (res == null || res.content() == null || res.content().isBlank()) {
                return null;
            }
            String json = stripJsonFence(res.content());
            var node = objectMapper.readTree(json);
            String summary = node.path("analysisSummary").asText(fallback.analysisSummary());
            String recReason = node.path("recommendedReason").asText("");
            String leaveMsg = node.path("leaveMessage").asText("");

            List<ConflictResolutionOptionDto> enhanced = new ArrayList<>();
            for (ConflictResolutionOptionDto opt : fallback.options()) {
                if (opt.recommended() && !recReason.isBlank()) {
                    enhanced.add(new ConflictResolutionOptionDto(
                            opt.id(), opt.title(), opt.strategyType(), recReason,
                            opt.targetEventId(), opt.targetEventTitle(),
                            opt.proposedStartTime(), opt.proposedEndTime(), opt.leaveMessage(), true
                    ));
                } else if ("LEAVE_REQUEST".equals(opt.strategyType()) && !leaveMsg.isBlank()) {
                    enhanced.add(new ConflictResolutionOptionDto(
                            opt.id(), opt.title(), opt.strategyType(), opt.description(),
                            opt.targetEventId(), opt.targetEventTitle(),
                            opt.proposedStartTime(), opt.proposedEndTime(), leaveMsg, opt.recommended()
                    ));
                } else {
                    enhanced.add(opt);
                }
            }
            return new ResolveConflictResponse(
                    eventA.id(),
                    eventB.id(),
                    summary,
                    enhanced,
                    res.usage() != null ? res.usage() : new com.oneterm.llm.TokenUsage(0, 0)
            );
        } catch (Exception ignored) {
            return null;
        }
    }

    private String stripJsonFence(String raw) {
        String s = raw.trim();
        if (s.startsWith("```")) {
            int firstNl = s.indexOf('\n');
            if (firstNl > 0) {
                s = s.substring(firstNl + 1);
            }
            int lastFence = s.lastIndexOf("```");
            if (lastFence >= 0) {
                s = s.substring(0, lastFence);
            }
        }
        int start = s.indexOf('{');
        int end = s.lastIndexOf('}');
        if (start >= 0 && end > start) {
            return s.substring(start, end + 1).trim();
        }
        return s.trim();
    }

    public List<ReviewTopicDto> getReviewTopics(Long eventId) {
        long userId = currentUserProvider.requireCurrentUserId();
        return calendarRepository.findReviewTopicsByUserId(userId, eventId);
    }

    @Transactional
    public ReviewTopicDto createReviewTopic(CreateReviewTopicRequest request) {
        long userId = currentUserProvider.requireCurrentUserId();
        if (request == null) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "请求体不能为空");
        }
        if (request.eventId() == null) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "关联事件 ID (eventId) 不能为空");
        }
        if (request.topic() == null || request.topic().isBlank()) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "复习知识点名称 (topic) 不能为空");
        }

        // 校验关联事件存在且归属当前用户（跨用户访问返回 404）
        calendarRepository.findEventByIdAndUserId(request.eventId(), userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "关联的考试或课程事件不存在"));

        String normalizedPlannedDate = null;
        if (request.plannedDate() != null && !request.plannedDate().isBlank()) {
            normalizedPlannedDate = parseOptionalDate(request.plannedDate(), "plannedDate").toString();
        }

        long topicId = calendarRepository.insertReviewTopic(
                userId,
                request.eventId(),
                request.topic().trim(),
                normalizedPlannedDate
        );

        return calendarRepository.findReviewTopicByIdAndUserId(topicId, userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "创建复习知识点失败"));
    }

    /**
     * 智能提炼指定课程全套考前复习核心知识点细点大纲（支持大模型提炼与高质量预置体系）。
     */
    public SuggestCourseTopicsResponse suggestCourseTopics(SuggestCourseTopicsRequest request) {
        long userId = currentUserProvider.requireCurrentUserId();
        String courseName = "";
        Long eventId = request != null ? request.eventId() : null;
        String eventDetail = "";

        if (eventId != null) {
            var evOpt = calendarRepository.findEventByIdAndUserId(eventId, userId);
            if (evOpt.isPresent()) {
                var ev = evOpt.get();
                courseName = ev.courseName() != null && !ev.courseName().isBlank() ? ev.courseName() : ev.title();
                eventDetail = ev.title() + " " + (ev.sourceText() != null ? ev.sourceText() : "");
            }
        }
        if ((courseName == null || courseName.isBlank()) && request != null && request.courseName() != null) {
            courseName = request.courseName().trim();
        }
        if (courseName == null || courseName.isBlank()) {
            courseName = "专业核心课程";
        }

        TopicGenerationResult generated = generateTopicsForCourse(userId, courseName, eventDetail);
        return new SuggestCourseTopicsResponse(eventId, courseName, generated.topics(), generated.usage());
    }

    /**
     * 在用户同意确认后，批量将某单科的考点列表导入 review_topics 表，并可自动执行考前倒排排期。
     */
    @Transactional
    public List<ReviewTopicDto> batchCreateReviewTopics(BatchCreateReviewTopicsRequest request) {
        long userId = currentUserProvider.requireCurrentUserId();
        if (request == null || request.eventId() == null || request.topics() == null || request.topics().isEmpty()) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "请求参数不合法，必须包含 eventId 与非空考点列表");
        }
        calendarRepository.findEventByIdAndUserId(request.eventId(), userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "关联的考试或课程事件不存在"));

        for (String topic : request.topics()) {
            if (topic != null && !topic.isBlank()) {
                calendarRepository.insertReviewTopic(userId, request.eventId(), topic.trim(), null);
            }
        }

        if (request.autoSchedule()) {
            return scheduleReviewTopics(new ScheduleReviewTopicsRequest(null));
        }
        return calendarRepository.findReviewTopicsByUserId(userId, null);
    }

    private record TopicGenerationResult(List<String> topics, com.oneterm.llm.TokenUsage usage) {
    }

    private TopicGenerationResult generateTopicsForCourse(long userId, String courseName, String eventDetail) {
        // 1. 若大模型网关可用且未强制离线，尝试让模型梳理考点细点大纲
        com.oneterm.llm.TokenUsage consumed = new com.oneterm.llm.TokenUsage(0, 0);
        if (llmGateway != null) {
            try {
                List<ChatMessage> messages = List.of(
                        ChatMessage.system("""
                                你是一名高校计算机专业骨干教师。请针对学生选修的课程《%s》，梳理出一套完整系统、涵盖近乎所有关键细节的期末考前复习核心知识点细点大纲。
                                【要求】
                                1. 全面提炼 8~12 个最核心、常考且具体的知识点概念（适合考前日程倒排与生成交互式可视化演示，如经典算法、核心协议、底层机制、考查难点）；
                                2. 每个考点细点名称简洁明确（10~25字），格式统一；
                                3. 必须且只能输出标准 JSON 字符串数组，例如：["TCP三次握手与四次挥手过程", "滑动窗口流量控制", ...]，严禁任何额外文本或 Markdown 代码块包裹。
                                """.formatted(courseName)),
                        ChatMessage.user("请为《" + courseName + "》生成全套考点细点清单。" + (eventDetail.isBlank() ? "" : " 课程考查背景：" + eventDetail))
                );
                ChatResult res = llmGateway.chat(userId, "chat", messages);
                if (res != null && res.usage() != null) {
                    consumed = res.usage();
                }
                if (res != null && res.content() != null && !res.content().isBlank()) {
                    List<String> parsed = parseTopicJsonArray(res.content());
                    if (parsed != null && !parsed.isEmpty()) {
                        return new TopicGenerationResult(parsed, consumed);
                    }
                }
            } catch (Exception ignored) {
                // 异常时优雅降级为高质量预置体系库
            }
        }

        // 2. 高质量内置知识点细点体系库（针对常见高校计算机骨干科目）
        return new TopicGenerationResult(getPresetCourseTopics(courseName), consumed);
    }

    private List<String> getPresetCourseTopics(String rawCourseName) {
        String name = rawCourseName.toLowerCase();
        if (name.contains("网络") || name.contains("计网") || name.contains("network")) {
            return List.of(
                    "OSI七层参考模型与TCP/IP体系结构",
                    "数据链路层CRC循环冗余校验与CSMA/CD碰撞检测",
                    "网络层IP数据报分片与CIDR无分类编址",
                    "网络层路由选择算法：OSPF链路状态与RIP距离矢量",
                    "传输层TCP三次握手连接建立与四次挥手释放过程",
                    "传输层TCP滑动窗口协议与端到端流量控制",
                    "传输层TCP拥塞控制机制（慢启动、拥塞避免与快重传）",
                    "应用层DNS域名解析递归与迭代查询过程",
                    "应用层HTTP/1.1持久连接与HTTPS对称/非对称加密握手"
            );
        }
        if (name.contains("算法") || name.contains("algorithm")) {
            return List.of(
                    "算法渐进复杂度分析与主定理Master Theorem",
                    "分治策略经典实现：归并排序与快速排序复杂度分析",
                    "动态规划算法：0-1背包问题与状态转移方程构建",
                    "动态规划经典应用：最长公共子序列LCS与矩阵连乘",
                    "贪心算法核心证明：哈夫曼编码与Dijkstra单源最短路径",
                    "图搜索与状态空间遍历：广度优先BFS与深度优先DFS",
                    "回溯算法与剪枝优化：N皇后问题状态树搜索",
                    "字符串匹配算法：KMP算法前缀表Next数组推导与匹配"
            );
        }
        if (name.contains("操作") || name.contains("系统") || name.contains("os")) {
            return List.of(
                    "进程与线程模型、进程控制块PCB与进程上下文切换",
                    "进程同步与互斥：信号量机制与经典生产者-消费者问题",
                    "死锁产生的四个必要条件与银行家算法死锁避免",
                    "虚拟内存管理：分页存储、多级页表与TLB快表命中机制",
                    "页面置换算法：FIFO先进先出与LRU最近最久未使用",
                    "文件系统存储结构：目录树、软硬链接与索引节点inode",
                    "磁盘调度算法：SSTF最短寻道时间优先与SCAN电梯调度算法"
            );
        }
        if (name.contains("数据结构") || name.contains("data structure")) {
            return List.of(
                    "线性表：单链表、循环链表与双向链表边界操作",
                    "栈与队列原理及在递归与表达式求值中的应用",
                    "树与二叉树：前序/中序/后序遍历递归与非递归实现",
                    "二叉搜索树BST构建与平衡二叉树AVL旋转平衡机制",
                    "图的存储结构：邻接矩阵与邻接表转换及拓扑排序",
                    "散列表哈希函数设计与开放寻址/链地址法冲突解决",
                    "经典内部排序算法比较：冒泡、选择、堆排序与快速排序"
            );
        }
        if (name.contains("数据库") || name.contains("database") || name.contains("sql")) {
            return List.of(
                    "关系模型与E-R实体关系图向关系模式映射规则",
                    "SQL复杂联查：多表JOIN连接、子查询与分组聚合HAVING",
                    "关系范式化理论：1NF、2NF、3NF与BCNF规范化判定",
                    "数据库事务ACID四大特性与并发控制事务隔离级别",
                    "并发控制机制：封锁协议2PL与事务死锁预防和检测",
                    "B+树索引组织结构与最左前缀匹配索引优化原则",
                    "数据库故障恢复机制：WAL预写日志与检查点技术"
            );
        }
        // 通用兜底
        return List.of(
                "《" + rawCourseName + "》核心概念与基础理论架构",
                "《" + rawCourseName + "》关键技术原理与标准执行流程",
                "《" + rawCourseName + "》核心算法/协议分析与应用实践",
                "《" + rawCourseName + "》系统设计与模块划分最佳原则",
                "《" + rawCourseName + "》常考重难点问题剖析与推导",
                "《" + rawCourseName + "》期末综合应用与典型场景考查"
        );
    }

    private List<String> parseTopicJsonArray(String raw) {
        if (raw == null || raw.isBlank()) return List.of();
        String json = raw.trim();
        if (json.startsWith("```")) {
            int firstNewline = json.indexOf('\n');
            if (firstNewline > 0) json = json.substring(firstNewline + 1);
            int lastBacktick = json.lastIndexOf("```");
            if (lastBacktick >= 0) json = json.substring(0, lastBacktick);
            json = json.trim();
        }
        try {
            return objectMapper.readValue(json, new TypeReference<List<String>>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    @Transactional
    public List<ReviewTopicDto> scheduleReviewTopics(ScheduleReviewTopicsRequest request) {
        long userId = currentUserProvider.requireCurrentUserId();
        LocalDate startDate = null;
        if (request != null && request.startDate() != null && !request.startDate().isBlank()) {
            startDate = parseOptionalDate(request.startDate(), "startDate");
        }

        List<CalendarEventDto> events = calendarRepository.findEventsByUserId(userId);
        List<ReviewTopicDto> existingTopics = calendarRepository.findReviewTopicsByUserId(userId, null);
        if (existingTopics.isEmpty()) {
            return List.of();
        }

        List<ReviewTopicDto> scheduledTopics = ReviewPathScheduler.schedule(existingTopics, events, startDate);
        for (ReviewTopicDto item : scheduledTopics) {
            calendarRepository.updatePlannedDate(item.id(), userId, item.plannedDate());
        }

        return calendarRepository.findReviewTopicsByUserId(userId, null);
    }

    @Transactional
    public ReviewTopicDto updateReviewTopic(long id, UpdateReviewTopicRequest request) {
        long userId = currentUserProvider.requireCurrentUserId();
        if (request == null) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "请求体不能为空");
        }

        ReviewTopicDto existing = calendarRepository.findReviewTopicByIdAndUserId(id, userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "复习知识点不存在"));

        String newTopic = existing.topic();
        if (request.topic() != null) {
            if (request.topic().isBlank()) {
                throw new BusinessException(ErrorCode.BAD_REQUEST, "复习知识点名称不能为空");
            }
            newTopic = request.topic().trim();
        }

        String newPlannedDate = existing.plannedDate();
        if (request.plannedDate() != null) {
            if (request.plannedDate().isBlank()) {
                newPlannedDate = null;
            } else {
                newPlannedDate = parseOptionalDate(request.plannedDate(), "plannedDate").toString();
            }
        }

        boolean newDone = request.done() != null ? request.done() : existing.done();

        int rows = calendarRepository.updateReviewTopic(id, userId, newTopic, newPlannedDate, newDone);
        if (rows == 0) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "复习知识点不存在或无法更新");
        }

        return calendarRepository.findReviewTopicByIdAndUserId(id, userId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INTERNAL_ERROR, "读取更新后的知识点失败"));
    }

    @Transactional
    public void deleteReviewTopic(long id) {
        long userId = currentUserProvider.requireCurrentUserId();
        int rows = calendarRepository.deleteReviewTopicByIdAndUserId(id, userId);
        if (rows == 0) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "复习知识点不存在或无权删除");
        }
    }

    public String exportUserCalendarIcs() {
        return exportUserCalendarIcs(IcsExporter.AlarmPrefs.DEFAULT);
    }

    public String exportUserCalendarIcs(IcsExporter.AlarmPrefs prefs) {
        long userId = currentUserProvider.requireCurrentUserId();
        List<CalendarEventDto> events = calendarRepository.findEventsByUserId(userId);
        List<ReviewTopicDto> reviewTopics = calendarRepository.findReviewTopicsByUserId(userId, null);
        return IcsExporter.exportIcs(events, reviewTopics, prefs);
    }

    private static LocalDate parseOptionalDate(String raw, String fieldName) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return LocalDate.parse(raw.trim());
        } catch (DateTimeParseException ex) {
            throw new BusinessException(
                    ErrorCode.BAD_REQUEST,
                    "日期参数 " + fieldName + " 格式不合法，应为 YYYY-MM-DD"
            );
        }
    }
}
