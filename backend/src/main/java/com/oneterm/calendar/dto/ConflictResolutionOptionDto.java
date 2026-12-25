package com.oneterm.calendar.dto;

/**
 * 冲突智能调解方案 DTO。
 * strategyType 枚举：RESCHEDULE（一键改期）或 LEAVE_REQUEST（请假/协调说明）。
 */
public record ConflictResolutionOptionDto(
        String id,
        String title,
        String strategyType,
        String description,
        Long targetEventId,
        String targetEventTitle,
        String proposedStartTime,
        String proposedEndTime,
        String leaveMessage,
        boolean recommended
) {
}
