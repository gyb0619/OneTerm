package com.oneterm.qa.core;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.oneterm.qa.QaActionDto;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 无 Spring 依赖的 RAG 动作卡片解析与意图兜底提取工具。
 * 负责剥离模型回复末尾的 &lt;proposed_actions&gt; JSON 块，并在必要时根据明确的日程操作意图生成安全可执行的动作建议。
 */
public final class QaActionParser {

    private static final ZoneId SHANGHAI_ZONE = ZoneId.of("Asia/Shanghai");
    private static final DateTimeFormatter ISO_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ssXXX");
    private static final Pattern ACTION_BLOCK_PATTERN = Pattern.compile(
            "<proposed_actions>\\s*(.*?)\\s*</proposed_actions>",
            Pattern.DOTALL | Pattern.CASE_INSENSITIVE
    );
    private static final Pattern TIME_RANGE_PATTERN = Pattern.compile(
            "(\\d{1,2})[:：](\\d{2})\\s*[-~至到]\\s*(\\d{1,2})[:：](\\d{2})"
    );
    private static final Pattern QUOTED_TITLE_PATTERN = Pattern.compile("[「《“\"]([^」》”\"]{2,30})[」》”\"]");
    private static final Set<String> VALID_ACTION_TYPES = Set.of(
            "CREATE_EVENT", "RESCHEDULE_EVENT", "SCHEDULE_REVIEW"
    );
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private QaActionParser() {
    }

    public record EventBrief(
            long id,
            String type,
            String title,
            String startTime,
            String endTime,
            String location,
            String courseName
    ) {
    }

    public record ParseResult(
            String cleanAnswer,
            List<QaActionDto> actions
    ) {
    }

    public static ParseResult parseAndExtract(
            String rawAnswer,
            String question,
            List<EventBrief> userEvents,
            ZonedDateTime nowShanghai
    ) {
        String safeRaw = rawAnswer == null ? "" : rawAnswer;
        ZonedDateTime now = nowShanghai != null ? nowShanghai.withZoneSameInstant(SHANGHAI_ZONE) : ZonedDateTime.now(SHANGHAI_ZONE);
        List<QaActionDto> actions = new ArrayList<>();

        Matcher matcher = ACTION_BLOCK_PATTERN.matcher(safeRaw);
        if (matcher.find()) {
            String jsonBody = matcher.group(1).trim();
            actions.addAll(parseActionArrayJson(jsonBody));
        }

        // 剥离完整块以及可能未闭合的残余标签
        String cleaned = ACTION_BLOCK_PATTERN.matcher(safeRaw).replaceAll("");
        int danglingIdx = cleaned.toLowerCase().indexOf("<proposed_actions>");
        if (danglingIdx >= 0) {
            cleaned = cleaned.substring(0, danglingIdx);
        }
        cleaned = cleaned.trim();

        // 若模型未返回动作块，则按明确操作意图进行确定性兜底提取
        if (actions.isEmpty() && question != null && !question.isBlank()) {
            actions.addAll(extractFallbackActions(question.trim(), userEvents, now));
        }

        return new ParseResult(cleaned, actions);
    }

    private static List<QaActionDto> parseActionArrayJson(String rawJson) {
        List<QaActionDto> list = new ArrayList<>();
        try {
            String json = rawJson.trim();
            if (json.startsWith("```")) {
                int firstNl = json.indexOf('\n');
                if (firstNl > 0) {
                    json = json.substring(firstNl + 1);
                }
                int lastFence = json.lastIndexOf("```");
                if (lastFence >= 0) {
                    json = json.substring(0, lastFence);
                }
                json = json.trim();
            }
            JsonNode root = MAPPER.readTree(json);
            if (!root.isArray()) {
                return list;
            }
            int idx = 0;
            for (JsonNode item : root) {
                String actionType = textOrNull(item, "actionType");
                if (actionType == null || !VALID_ACTION_TYPES.contains(actionType.toUpperCase())) {
                    continue;
                }
                idx++;
                String normalizedType = actionType.toUpperCase();
                String actionId = firstNonBlank(textOrNull(item, "actionId"), "qa-act-" + idx);
                String label = firstNonBlank(textOrNull(item, "label"), defaultLabel(normalizedType));
                String summary = firstNonBlank(textOrNull(item, "summary"), label);
                Long targetEventId = item.hasNonNull("targetEventId") ? item.get("targetEventId").asLong() : null;
                Long targetTopicId = item.hasNonNull("targetTopicId") ? item.get("targetTopicId").asLong() : null;

                list.add(new QaActionDto(
                        actionId,
                        normalizedType,
                        label,
                        summary,
                        targetEventId,
                        firstNonBlank(textOrNull(item, "eventType"), "activity"),
                        textOrNull(item, "title"),
                        textOrNull(item, "startTime"),
                        textOrNull(item, "endTime"),
                        textOrNull(item, "location"),
                        textOrNull(item, "courseName"),
                        targetTopicId,
                        textOrNull(item, "plannedDate")
                ));
                if (list.size() >= 3) {
                    break;
                }
            }
        } catch (Exception ignored) {
            return List.of();
        }
        return list;
    }

    private static List<QaActionDto> extractFallbackActions(
            String question,
            List<EventBrief> userEvents,
            ZonedDateTime now
    ) {
        List<QaActionDto> out = new ArrayList<>();

        // 意图 1：自动重排复习计划
        if ((question.contains("重排") || question.contains("自动安排") || question.contains("帮我安排"))
                && question.contains("复习")) {
            out.add(new QaActionDto(
                    "qa-act-schedule-review",
                    "SCHEDULE_REVIEW",
                    "重排考前复习计划",
                    "根据各科考试日期与每日负载分，自动避开冲突日并写回学期日历。",
                    null, null, "全科考前复习路径重排", null, null, null, null, null, null
            ));
            return out;
        }

        // 意图 2：新建/添加日程或提醒
        if (question.contains("新建") || question.contains("添加") || question.contains("创建")
                || question.contains("记一个") || question.contains("加一个")) {
            LocalDate targetDate = resolveMentionedDate(question, now.toLocalDate());
            LocalTime[] range = resolveTimeRange(question, LocalTime.of(15, 0), LocalTime.of(16, 30));
            ZonedDateTime start = targetDate.atTime(range[0]).atZone(SHANGHAI_ZONE);
            ZonedDateTime end = targetDate.atTime(range[1]).atZone(SHANGHAI_ZONE);
            if (!end.isAfter(start)) {
                end = start.plusHours(1);
            }
            String title = extractCreateTitle(question);
            String eventType = inferEventType(question);
            String startIso = start.format(ISO_FORMAT);
            String endIso = end.format(ISO_FORMAT);

            out.add(new QaActionDto(
                    "qa-act-create-1",
                    "CREATE_EVENT",
                    "新建日程",
                    String.format("将在 %02d-%02d %02d:%02d-%02d:%02d 新增「%s」",
                            targetDate.getMonthValue(), targetDate.getDayOfMonth(),
                            range[0].getHour(), range[0].getMinute(),
                            end.getHour(), end.getMinute(), title),
                    null,
                    eventType,
                    title,
                    startIso,
                    endIso,
                    question.contains("线上") ? "线上会议" : "待定",
                    "",
                    null,
                    null
            ));
            return out;
        }

        // 意图 3：延后/改期既有日程
        if ((question.contains("改期") || question.contains("延后") || question.contains("挪到") || question.contains("调整到"))
                && userEvents != null && !userEvents.isEmpty()) {
            EventBrief matched = findBestMatchingEvent(question, userEvents);
            if (matched != null) {
                LocalDate targetDate = resolveMentionedDate(question, now.toLocalDate().plusDays(1));
                LocalTime[] range = resolveTimeRange(question, LocalTime.of(9, 0), LocalTime.of(11, 0));
                ZonedDateTime start = targetDate.atTime(range[0]).atZone(SHANGHAI_ZONE);
                ZonedDateTime end = targetDate.atTime(range[1]).atZone(SHANGHAI_ZONE);
                if (!end.isAfter(start)) {
                    end = start.plusHours(2);
                }
                out.add(new QaActionDto(
                        "qa-act-reschedule-1",
                        "RESCHEDULE_EVENT",
                        "调整日程时间",
                        String.format("将「%s」调整至 %02d-%02d %02d:%02d-%02d:%02d",
                                matched.title(),
                                targetDate.getMonthValue(), targetDate.getDayOfMonth(),
                                start.getHour(), start.getMinute(),
                                end.getHour(), end.getMinute()),
                        matched.id(),
                        matched.type(),
                        matched.title(),
                        start.format(ISO_FORMAT),
                        end.format(ISO_FORMAT),
                        matched.location(),
                        matched.courseName(),
                        null,
                        null
                ));
            }
        }

        return out;
    }

    private static EventBrief findBestMatchingEvent(String question, List<EventBrief> events) {
        for (EventBrief ev : events) {
            if (ev.title() != null && !ev.title().isBlank() && question.contains(ev.title())) {
                return ev;
            }
        }
        String[] hints = {"社团", "acm", "沙龙", "实验", "组会", "讨论", "课程", "考试"};
        for (String h : hints) {
            if (question.toLowerCase().contains(h)) {
                for (EventBrief ev : events) {
                    if (ev.title() != null && ev.title().toLowerCase().contains(h)) {
                        return ev;
                    }
                }
            }
        }
        return events.stream()
                .filter(e -> "activity".equalsIgnoreCase(e.type()))
                .findFirst()
                .orElse(events.get(0));
    }

    private static LocalDate resolveMentionedDate(String text, LocalDate base) {
        if (text.contains("今天")) {
            return base;
        }
        if (text.contains("后天")) {
            return base.plusDays(2);
        }
        if (text.contains("明天")) {
            return base.plusDays(1);
        }
        DayOfWeek dow = parseWeekday(text);
        if (dow != null) {
            if (text.contains("下周")) {
                LocalDate nextMonday = base.with(TemporalAdjusters.next(DayOfWeek.MONDAY));
                return nextMonday.with(TemporalAdjusters.nextOrSame(dow));
            }
            LocalDate thisMonday = base.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            return thisMonday.with(TemporalAdjusters.nextOrSame(dow));
        }
        return base.plusDays(1);
    }

    private static DayOfWeek parseWeekday(String text) {
        if (text.contains("周一") || text.contains("星期一")) return DayOfWeek.MONDAY;
        if (text.contains("周二") || text.contains("星期二")) return DayOfWeek.TUESDAY;
        if (text.contains("周三") || text.contains("星期三")) return DayOfWeek.WEDNESDAY;
        if (text.contains("周四") || text.contains("星期四")) return DayOfWeek.THURSDAY;
        if (text.contains("周五") || text.contains("星期五")) return DayOfWeek.FRIDAY;
        if (text.contains("周六") || text.contains("星期六")) return DayOfWeek.SATURDAY;
        if (text.contains("周日") || text.contains("周天") || text.contains("星期日")) return DayOfWeek.SUNDAY;
        return null;
    }

    private static LocalTime[] resolveTimeRange(String text, LocalTime defaultStart, LocalTime defaultEnd) {
        Matcher m = TIME_RANGE_PATTERN.matcher(text);
        if (m.find()) {
            try {
                int sh = clampHour(Integer.parseInt(m.group(1)));
                int sm = clampMinute(Integer.parseInt(m.group(2)));
                int eh = clampHour(Integer.parseInt(m.group(3)));
                int em = clampMinute(Integer.parseInt(m.group(4)));
                return new LocalTime[]{LocalTime.of(sh, sm), LocalTime.of(eh, em)};
            } catch (NumberFormatException ignored) {
            }
        }
        if (text.contains("上午") || text.contains("早上")) {
            return new LocalTime[]{LocalTime.of(9, 0), LocalTime.of(10, 30)};
        }
        if (text.contains("晚上") || text.contains("晚间")) {
            return new LocalTime[]{LocalTime.of(19, 0), LocalTime.of(20, 30)};
        }
        return new LocalTime[]{defaultStart, defaultEnd};
    }

    private static String extractCreateTitle(String question) {
        Matcher quoted = QUOTED_TITLE_PATTERN.matcher(question);
        if (quoted.find()) {
            return quoted.group(1).trim();
        }
        String[] keywords = {"小组讨论", "组会提醒", "组会", "答辩准备", "实验报告", "答疑", "复习打卡", "研讨会", "讲座", "会议", "提醒"};
        for (String kw : keywords) {
            if (question.contains(kw)) {
                return question.contains("课程") && kw.equals("小组讨论") ? "课程小组讨论" : kw;
            }
        }
        return "新建学业日程";
    }

    private static String inferEventType(String question) {
        if (question.contains("考试") || question.contains("测验")) return "exam";
        if (question.contains("截止") || question.contains("作业") || question.contains("报告")) return "deadline";
        if (question.contains("课")) return "course";
        if (question.contains("提醒") || question.contains("通知")) return "notice";
        return "activity";
    }

    private static int clampHour(int h) {
        return Math.max(0, Math.min(23, h));
    }

    private static int clampMinute(int m) {
        return Math.max(0, Math.min(59, m));
    }

    private static String defaultLabel(String actionType) {
        return switch (actionType) {
            case "CREATE_EVENT" -> "新建日程";
            case "RESCHEDULE_EVENT" -> "调整日程时间";
            case "SCHEDULE_REVIEW" -> "重排复习计划";
            default -> "执行日程动作";
        };
    }

    private static String textOrNull(JsonNode node, String field) {
        if (node == null || !node.hasNonNull(field)) {
            return null;
        }
        String val = node.get(field).asText();
        return (val == null || val.isBlank()) ? null : val.trim();
    }

    private static String firstNonBlank(String a, String fallback) {
        return (a != null && !a.isBlank()) ? a : fallback;
    }
}
