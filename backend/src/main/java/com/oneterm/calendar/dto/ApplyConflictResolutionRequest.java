package com.oneterm.calendar.dto;

public record ApplyConflictResolutionRequest(
        Long targetEventId,
        String newStartTime,
        String newEndTime
) {
}
