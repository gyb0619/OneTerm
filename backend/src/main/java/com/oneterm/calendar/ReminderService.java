package com.oneterm.calendar;

import com.oneterm.calendar.core.CalendarTimeUtils;
import com.oneterm.calendar.core.ConflictDetector;
import com.oneterm.calendar.dto.CalendarEventDto;
import com.oneterm.calendar.dto.ConflictPairDto;
import com.oneterm.calendar.dto.ReminderItemDto;
import com.oneterm.calendar.dto.RemindersSummaryResponse;
import com.oneterm.calendar.dto.ReviewTopicDto;
import com.oneterm.common.BusinessException;
import com.oneterm.common.CurrentUserProvider;
import com.oneterm.common.ErrorCode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 智能教务提醒聚合服务：临期考试 / 截止 / 冲突 / 今日日程 / 今日复习，
 * 自动过滤已结束事项，并支持「忽略」与「稍后提醒」状态。
 * 所有"今天"的判断均显式基于 Asia/Shanghai 时区。
 */
@Service
public class ReminderService {

    private static final Pattern ITEM_ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");

    private final CalendarRepository calendarRepository;
    private final CurrentUserProvider currentUserProvider;
    private final ReminderStateRepository stateRepository;
    private final Clock clock;

    @Autowired
    public ReminderService(
            CalendarRepository calendarRepository,
            CurrentUserProvider currentUserProvider,
            ReminderStateRepository stateRepository
    ) {
        this(calendarRepository, currentUserProvider, stateRepository, Clock.system(CalendarTimeUtils.SHANGHAI_ZONE));
    }

    public ReminderService(
            CalendarRepository calendarRepository,
            CurrentUserProvider currentUserProvider,
            ReminderStateRepository stateRepository,
            Clock clock
    ) {
        this.calendarRepository = calendarRepository;
        this.currentUserProvider = currentUserProvider;
        this.stateRepository = stateRepository;
        this.clock = clock;
    }

    /**
     * 智能教务提醒中心：自动聚合今日日程、临期考试倒计时、临期截止、时间冲突预警与今日复习待办。
     */
    public RemindersSummaryResponse getReminders(String referenceDateRaw) {
        return getReminders(referenceDateRaw, false);
    }

    /**
     * 智能教务提醒中心（支持在当前日期无待处理提醒且用户已有日程时自动回退到最优锚点日期）。
     */
    public RemindersSummaryResponse getReminders(String referenceDateRaw, boolean smartFallback) {
        long userId = currentUserProvider.requireCurrentUserId();
        List<CalendarEventDto> events = calendarRepository.findEventsByUserId(userId);
        List<ReviewTopicDto> reviewTopics = calendarRepository.findReviewTopicsByUserId(userId, null);
        List<ConflictPairDto> conflicts = ConflictDetector.detectConflicts(events);

        // 1. 基准时间：默认使用 Asia/Shanghai 的当前时刻；演示/调试可通过 referenceDate 显式指定
        ZonedDateTime nowRef = ZonedDateTime.now(clock);
        LocalDate refDate = nowRef.toLocalDate();
        boolean explicitRef = referenceDateRaw != null && !referenceDateRaw.isBlank();
        if (explicitRef) {
            try {
                refDate = LocalDate.parse(referenceDateRaw.trim());
                nowRef = refDate.atStartOfDay(CalendarTimeUtils.SHANGHAI_ZONE);
            } catch (Exception ignored) {
                explicitRef = false;
            }
        }

        RemindersSummaryResponse primary = buildSummary(userId, events, reviewTopics, conflicts, nowRef, refDate);
        if (smartFallback && !explicitRef && primary.totalCount() == 0 && !events.isEmpty()) {
            LocalDate anchorDate = resolveBestAnchorDate(events, conflicts);
            if (anchorDate != null && !anchorDate.equals(refDate)) {
                ZonedDateTime anchorNow = anchorDate.atStartOfDay(CalendarTimeUtils.SHANGHAI_ZONE);
                RemindersSummaryResponse fallback = buildSummary(userId, events, reviewTopics, conflicts, anchorNow, anchorDate);
                if (fallback.totalCount() > 0) {
                    return fallback;
                }
            }
        }
        return primary;
    }

    private LocalDate resolveBestAnchorDate(List<CalendarEventDto> events, List<ConflictPairDto> conflicts) {
        if (!conflicts.isEmpty()) {
            try {
                return CalendarTimeUtils.parseLocalDate(conflicts.get(0).overlapStart());
            } catch (Exception ignored) {
            }
        }
        return events.stream()
                .map(e -> {
                    try {
                        return CalendarTimeUtils.parseLocalDate(e.startTime());
                    } catch (Exception ex) {
                        return null;
                    }
                })
                .filter(java.util.Objects::nonNull)
                .min(LocalDate::compareTo)
                .orElse(null);
    }

    private RemindersSummaryResponse buildSummary(
            long userId,
            List<CalendarEventDto> events,
            List<ReviewTopicDto> reviewTopics,
            List<ConflictPairDto> conflicts,
            ZonedDateTime now,
            LocalDate effectiveRefDate
    ) {
        String refDateStr = effectiveRefDate.toString();

        // 2. 今日日程提醒
        List<ReminderItemDto> todayEvents = new ArrayList<>();
        for (CalendarEventDto e : events) {
            try {
                LocalDate eventDate = CalendarTimeUtils.parseLocalDate(e.startTime());
                if (eventDate.equals(effectiveRefDate) && !hasEnded(e.endTime(), now)) {
                    ZonedDateTime startZdt = CalendarTimeUtils.parseShanghaiDateTime(e.startTime());
                    ZonedDateTime endZdt = CalendarTimeUtils.parseShanghaiDateTime(e.endTime());
                    String timeRange = String.format("%02d:%02d - %02d:%02d",
                            startZdt.getHour(), startZdt.getMinute(),
                            endZdt.getHour(), endZdt.getMinute());

                    String urgency = "info";
                    if ("exam".equalsIgnoreCase(e.type())) {
                        urgency = "critical";
                    } else if ("deadline".equalsIgnoreCase(e.type())) {
                        urgency = "warning";
                    }

                    todayEvents.add(new ReminderItemDto(
                            "event-" + e.id(),
                            "today_" + (e.type() != null ? e.type().toLowerCase() : "event"),
                            e.title(),
                            e.courseName() != null && !e.courseName().isBlank() ? e.courseName() : (e.location() != null ? e.location() : ""),
                            "今日 " + timeRange,
                            e.location(),
                            urgency,
                            refDateStr,
                            e.id(),
                            null
                    ));
                }
            } catch (Exception ignored) {
            }
        }

        // 3. 临期考试倒计时提醒
        List<ReminderItemDto> upcomingExams = new ArrayList<>();
        for (CalendarEventDto e : events) {
            if ("exam".equalsIgnoreCase(e.type())) {
                try {
                    if (hasEnded(e.endTime(), now)) {
                        continue;
                    }
                    LocalDate examDate = CalendarTimeUtils.parseLocalDate(e.startTime());
                    long daysDiff = ChronoUnit.DAYS.between(effectiveRefDate, examDate);
                    ZonedDateTime startZdt = CalendarTimeUtils.parseShanghaiDateTime(e.startTime());
                    String timeDisplay;
                    String urgency;

                    if (daysDiff < 0) {
                        timeDisplay = "已结束 (" + examDate + ")";
                        urgency = "info";
                    } else if (daysDiff == 0) {
                        timeDisplay = String.format("今天 %02d:%02d 开考 (急)", startZdt.getHour(), startZdt.getMinute());
                        urgency = "critical";
                    } else if (daysDiff == 1) {
                        timeDisplay = String.format("明天 %02d:%02d 开考 (剩1天)", startZdt.getHour(), startZdt.getMinute());
                        urgency = "critical";
                    } else if (daysDiff <= 3) {
                        timeDisplay = String.format("距开考仅剩 %d 天 (%02d-%02d %02d:%02d)",
                                daysDiff, examDate.getMonthValue(), examDate.getDayOfMonth(), startZdt.getHour(), startZdt.getMinute());
                        urgency = "critical";
                    } else if (daysDiff <= 7) {
                        timeDisplay = String.format("距开考还有 %d 天 (%02d-%02d %02d:%02d)",
                                daysDiff, examDate.getMonthValue(), examDate.getDayOfMonth(), startZdt.getHour(), startZdt.getMinute());
                        urgency = "warning";
                    } else {
                        timeDisplay = String.format("考期：%02d-%02d %02d:%02d (剩%d天)",
                                examDate.getMonthValue(), examDate.getDayOfMonth(), startZdt.getHour(), startZdt.getMinute(), daysDiff);
                        urgency = "info";
                    }

                    upcomingExams.add(new ReminderItemDto(
                            "exam-" + e.id(),
                            "upcoming_exam",
                            e.title(),
                            e.location() != null && !e.location().isBlank() ? "考场：" + e.location() : (e.courseName() != null ? e.courseName() : ""),
                            timeDisplay,
                            e.location(),
                            urgency,
                            examDate.toString(),
                            e.id(),
                            null
                    ));
                } catch (Exception ignored) {
                }
            }
        }
        upcomingExams.sort(Comparator.comparing(ReminderItemDto::targetDate));

        // 4. 临期大作业/实验报告截止提醒
        List<ReminderItemDto> upcomingDeadlines = new ArrayList<>();
        for (CalendarEventDto e : events) {
            if ("deadline".equalsIgnoreCase(e.type())) {
                try {
                    if (hasEnded(e.endTime(), now)) {
                        continue;
                    }
                    LocalDate deadlineDate = CalendarTimeUtils.parseLocalDate(e.endTime());
                    long daysDiff = ChronoUnit.DAYS.between(effectiveRefDate, deadlineDate);
                    ZonedDateTime endZdt = CalendarTimeUtils.parseShanghaiDateTime(e.endTime());
                    String timeDisplay;
                    String urgency;

                    if (daysDiff < 0) {
                        timeDisplay = "已截止 (" + deadlineDate + ")";
                        urgency = "info";
                    } else if (daysDiff == 0) {
                        timeDisplay = String.format("今天 %02d:%02d 截止提交 (紧急)", endZdt.getHour(), endZdt.getMinute());
                        urgency = "critical";
                    } else if (daysDiff == 1) {
                        timeDisplay = String.format("明天 %02d:%02d 截止 (剩1天)", endZdt.getHour(), endZdt.getMinute());
                        urgency = "critical";
                    } else if (daysDiff <= 3) {
                        timeDisplay = String.format("距截止还剩 %d 天 (%02d-%02d %02d:%02d)",
                                daysDiff, deadlineDate.getMonthValue(), deadlineDate.getDayOfMonth(), endZdt.getHour(), endZdt.getMinute());
                        urgency = "warning";
                    } else {
                        timeDisplay = String.format("截止时间：%02d-%02d %02d:%02d",
                                deadlineDate.getMonthValue(), deadlineDate.getDayOfMonth(), endZdt.getHour(), endZdt.getMinute());
                        urgency = "info";
                    }

                    upcomingDeadlines.add(new ReminderItemDto(
                            "deadline-" + e.id(),
                            "upcoming_deadline",
                            e.title(),
                            e.courseName() != null && !e.courseName().isBlank() ? "课程：" + e.courseName() : "重要大作业/实验",
                            timeDisplay,
                            e.location(),
                            urgency,
                            deadlineDate.toString(),
                            e.id(),
                            null
                    ));
                } catch (Exception ignored) {
                }
            }
        }
        upcomingDeadlines.sort(Comparator.comparing(ReminderItemDto::targetDate));

        // 5. 日程冲突预警提醒
        List<ReminderItemDto> conflictAlerts = new ArrayList<>();
        int conflictIdx = 0;
        for (ConflictPairDto pair : conflicts) {
            if (hasEnded(pair.overlapEnd(), now)) {
                continue;
            }
            conflictIdx++;
            String overlapStart = pair.overlapStart();
            String overlapEnd = pair.overlapEnd();
            String timeDisplay = "重叠时段：" + overlapStart + " ~ " + overlapEnd;
            try {
                ZonedDateTime st = CalendarTimeUtils.parseShanghaiDateTime(overlapStart);
                ZonedDateTime et = CalendarTimeUtils.parseShanghaiDateTime(overlapEnd);
                timeDisplay = String.format("冲突重叠：%02d-%02d %02d:%02d ~ %02d:%02d",
                        st.getMonthValue(), st.getDayOfMonth(), st.getHour(), st.getMinute(),
                        et.getHour(), et.getMinute());
            } catch (Exception ignored) {
            }

            conflictAlerts.add(new ReminderItemDto(
                    "conflict-" + pair.eventA().id() + "-" + pair.eventB().id(),
                    "conflict",
                    "时间冲突预警 (" + conflictIdx + ")",
                    pair.eventA().title() + " 与 " + pair.eventB().title(),
                    timeDisplay,
                    null,
                    "critical",
                    refDateStr,
                    pair.eventA().id(),
                    null
            ));
        }

        // 6. 今日考前复习待办打卡提醒
        List<ReminderItemDto> todayReviewTopics = new ArrayList<>();
        for (ReviewTopicDto rt : reviewTopics) {
            if (rt.plannedDate() != null && rt.plannedDate().equals(refDateStr)) {
                String coursePrefix = rt.courseName() != null && !rt.courseName().isBlank()
                        ? "《" + rt.courseName() + "》"
                        : (rt.eventTitle() != null ? rt.eventTitle() : "");
                String urgency = rt.done() ? "info" : "warning";
                todayReviewTopics.add(new ReminderItemDto(
                        "review-" + rt.id(),
                        "today_review",
                        rt.topic(),
                        coursePrefix + (rt.done() ? " · 已打卡完成" : " · 待打卡复习"),
                        rt.done() ? "今日打卡已完成" : "计划今晚 20:00 复习",
                        null,
                        urgency,
                        refDateStr,
                        rt.eventId(),
                        rt.id()
                ));
            }
        }

        // 7. 应用用户的「忽略 / 稍后提醒」状态
        Map<String, String> states = stateRepository.findByUser(userId);
        int hidden = 0;
        List<List<ReminderItemDto>> groups = new ArrayList<>();
        for (List<ReminderItemDto> g : List.of(todayEvents, upcomingExams, upcomingDeadlines, conflictAlerts, todayReviewTopics)) {
            List<ReminderItemDto> kept = new ArrayList<>();
            for (ReminderItemDto item : g) {
                if (isVisible(states.get(item.id()), states.containsKey(item.id()), now)) {
                    kept.add(item);
                } else {
                    hidden++;
                }
            }
            groups.add(kept);
        }
        todayEvents = groups.get(0);
        upcomingExams = groups.get(1);
        upcomingDeadlines = groups.get(2);
        conflictAlerts = groups.get(3);
        todayReviewTopics = groups.get(4);

        int totalCount = todayEvents.size() + upcomingExams.size() + upcomingDeadlines.size()
                + conflictAlerts.size() + todayReviewTopics.size();
        int urgentCount = 0;
        for (List<ReminderItemDto> g : groups) {
            for (ReminderItemDto item : g) {
                if ("critical".equals(item.urgencyLevel()) || "warning".equals(item.urgencyLevel())) {
                    urgentCount++;
                }
            }
        }

        return new RemindersSummaryResponse(
                totalCount,
                urgentCount,
                refDateStr,
                todayEvents,
                upcomingExams,
                upcomingDeadlines,
                conflictAlerts,
                todayReviewTopics,
                hidden
        );
    }

    public void dismiss(String itemId) {
        long userId = currentUserProvider.requireCurrentUserId();
        stateRepository.upsert(userId, validateItemId(itemId), "dismissed", null);
    }

    public void snooze(String itemId, int minutes) {
        long userId = currentUserProvider.requireCurrentUserId();
        int safeMinutes = Math.max(1, Math.min(minutes, 7 * 24 * 60));
        String until = ZonedDateTime.now(clock).plusMinutes(safeMinutes).toOffsetDateTime().toString();
        stateRepository.upsert(userId, validateItemId(itemId), "snoozed", until);
    }

    public int restoreAll() {
        return stateRepository.clear(currentUserProvider.requireCurrentUserId());
    }

    private static String validateItemId(String itemId) {
        if (itemId == null || !ITEM_ID.matcher(itemId).matches()) {
            throw new BusinessException(ErrorCode.BAD_REQUEST, "非法的提醒项 ID");
        }
        return itemId;
    }

    /** 事项（结束时间）是否已早于基准时刻。无法解析时视为未结束。 */
    static boolean hasEnded(String endTime, ZonedDateTime now) {
        try {
            return CalendarTimeUtils.parseShanghaiDateTime(endTime).isBefore(now);
        } catch (Exception ex) {
            return false;
        }
    }

    /** state==null 且存在记录表示"已忽略"；state 为时间串表示稍后提醒，到期后重新可见。 */
    static boolean isVisible(String snoozeUntil, boolean hasRecord, ZonedDateTime now) {
        if (!hasRecord) {
            return true;
        }
        if (snoozeUntil == null || snoozeUntil.isBlank()) {
            return false;
        }
        try {
            return !java.time.OffsetDateTime.parse(snoozeUntil).toInstant().isAfter(now.toInstant());
        } catch (Exception ex) {
            return true;
        }
    }
}
