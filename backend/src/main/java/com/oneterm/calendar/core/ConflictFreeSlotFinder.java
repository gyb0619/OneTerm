package com.oneterm.calendar.core;

import com.oneterm.calendar.dto.CalendarEventDto;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 无框架依赖的冲突避让与空闲时间槽查找纯算法核。
 * 优先级约定：考试(5) > 作业截止(4) > 课程/实验(3) > 通知(2) > 活动(1)。
 */
public final class ConflictFreeSlotFinder {

    private static final int[] CANDIDATE_START_HOURS = {8, 10, 14, 16, 19};
    private static final int DEFAULT_MAX_SLOTS = 3;

    private ConflictFreeSlotFinder() {
    }

    public record FreeSlot(
            String startTime,
            String endTime,
            String label
    ) {
    }

    public record MovableChoice(
            CalendarEventDto movableEvent,
            CalendarEventDto fixedEvent,
            int movablePriority,
            int fixedPriority
    ) {
    }

    public static int eventPriority(String type) {
        if (type == null) {
            return 1;
        }
        return switch (type.trim().toLowerCase(Locale.ROOT)) {
            case "exam" -> 5;
            case "deadline" -> 4;
            case "course" -> 3;
            case "notice" -> 2;
            case "activity" -> 1;
            default -> 1;
        };
    }

    public static String eventTypeLabel(String type) {
        if (type == null) {
            return "日程";
        }
        return switch (type.trim().toLowerCase(Locale.ROOT)) {
            case "exam" -> "考试";
            case "deadline" -> "作业截止";
            case "course" -> "课程/实验";
            case "notice" -> "教务通知";
            case "activity" -> "社团活动";
            default -> "日程";
        };
    }

    /**
     * 按不可挪动优先级判定建议挪动的事件与保持不动的事件。
     * 优先级相同时选择开始时间较晚者作为可挪动事件。
     */
    public static MovableChoice chooseMovableEvent(CalendarEventDto eventA, CalendarEventDto eventB) {
        int pA = eventPriority(eventA.type());
        int pB = eventPriority(eventB.type());
        if (pA < pB) {
            return new MovableChoice(eventA, eventB, pA, pB);
        }
        if (pB < pA) {
            return new MovableChoice(eventB, eventA, pB, pA);
        }
        try {
            ZonedDateTime startA = CalendarTimeUtils.parseShanghaiDateTime(eventA.startTime());
            ZonedDateTime startB = CalendarTimeUtils.parseShanghaiDateTime(eventB.startTime());
            if (startB.isAfter(startA)) {
                return new MovableChoice(eventB, eventA, pB, pA);
            }
        } catch (IllegalArgumentException ignored) {
        }
        return new MovableChoice(eventA, eventB, pA, pB);
    }

    /**
     * 在冲突所在周（周一至周日）内扫描最多 3 个与用户其余日程完全无重叠的空闲时段。
     */
    public static List<FreeSlot> findFreeSlots(
            CalendarEventDto movableEvent,
            List<CalendarEventDto> allEvents
    ) {
        return findFreeSlots(movableEvent, allEvents, DEFAULT_MAX_SLOTS);
    }

    public static List<FreeSlot> findFreeSlots(
            CalendarEventDto movableEvent,
            List<CalendarEventDto> allEvents,
            int maxSlots
    ) {
        ZonedDateTime origStart = CalendarTimeUtils.parseShanghaiDateTime(movableEvent.startTime());
        ZonedDateTime origEnd = CalendarTimeUtils.parseShanghaiDateTime(movableEvent.endTime());
        Duration duration = Duration.between(origStart, origEnd);
        if (duration.isZero() || duration.isNegative()) {
            duration = Duration.ofHours(2);
        }
        // 避免跨天长事件导致候选时段异常膨胀，单槽位时长上限为 6 小时
        if (duration.compareTo(Duration.ofHours(6)) > 0) {
            duration = Duration.ofHours(2);
        }

        LocalDate anchorDate = origStart.toLocalDate();
        LocalDate weekMonday = anchorDate.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));

        List<TimeInterval> occupied = new ArrayList<>();
        if (allEvents != null) {
            for (CalendarEventDto ev : allEvents) {
                if (ev.id() == movableEvent.id()) {
                    continue;
                }
                try {
                    ZonedDateTime s = CalendarTimeUtils.parseShanghaiDateTime(ev.startTime());
                    ZonedDateTime e = CalendarTimeUtils.parseShanghaiDateTime(ev.endTime());
                    if (s.isBefore(e)) {
                        occupied.add(new TimeInterval(s, e));
                    }
                } catch (IllegalArgumentException ignored) {
                }
            }
        }

        List<FreeSlot> result = new ArrayList<>();
        // 优先查找冲突日期当天及之后的日期，再回看本周更早日期
        List<LocalDate> scanDates = new ArrayList<>(7);
        for (int offset = 0; offset < 7; offset++) {
            LocalDate d = weekMonday.plusDays(offset);
            if (!d.isBefore(anchorDate)) {
                scanDates.add(d);
            }
        }
        for (int offset = 0; offset < 7; offset++) {
            LocalDate d = weekMonday.plusDays(offset);
            if (d.isBefore(anchorDate)) {
                scanDates.add(d);
            }
        }

        for (LocalDate date : scanDates) {
            for (int hour : CANDIDATE_START_HOURS) {
                ZonedDateTime candStart = date.atTime(LocalTime.of(hour, 0))
                        .atZone(CalendarTimeUtils.SHANGHAI_ZONE);
                ZonedDateTime candEnd = candStart.plus(duration);
                // 跳过原时间段自身
                if (candStart.isEqual(origStart) && candEnd.isEqual(origEnd)) {
                    continue;
                }
                if (candEnd.toLocalDate().isAfter(date) && !candEnd.toLocalTime().equals(LocalTime.MIDNIGHT)) {
                    continue;
                }
                if (!hasOverlap(candStart, candEnd, occupied)) {
                    String startIso = CalendarTimeUtils.formatShanghaiDateTime(candStart);
                    String endIso = CalendarTimeUtils.formatShanghaiDateTime(candEnd);
                    String weekdayLabel = formatWeekday(date.getDayOfWeek());
                    String label = String.format(
                            "%02d-%02d（%s）%02d:%02d-%02d:%02d",
                            date.getMonthValue(),
                            date.getDayOfMonth(),
                            weekdayLabel,
                            candStart.getHour(),
                            candStart.getMinute(),
                            candEnd.getHour(),
                            candEnd.getMinute()
                    );
                    result.add(new FreeSlot(startIso, endIso, label));
                    if (result.size() >= maxSlots) {
                        return result;
                    }
                }
            }
        }

        return result;
    }

    private static boolean hasOverlap(
            ZonedDateTime start,
            ZonedDateTime end,
            List<TimeInterval> occupied
    ) {
        for (TimeInterval iv : occupied) {
            // 严格左闭右开区间 [start, end)：首尾相接不算冲突
            ZonedDateTime maxStart = start.isAfter(iv.start) ? start : iv.start;
            ZonedDateTime minEnd = end.isBefore(iv.end) ? end : iv.end;
            if (maxStart.isBefore(minEnd)) {
                return true;
            }
        }
        return false;
    }

    private static String formatWeekday(DayOfWeek dayOfWeek) {
        return switch (dayOfWeek) {
            case MONDAY -> "周一";
            case TUESDAY -> "周二";
            case WEDNESDAY -> "周三";
            case THURSDAY -> "周四";
            case FRIDAY -> "周五";
            case SATURDAY -> "周六";
            case SUNDAY -> "周日";
        };
    }

    private record TimeInterval(ZonedDateTime start, ZonedDateTime end) {
    }
}
