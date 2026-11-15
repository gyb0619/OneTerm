package com.oneterm.calendar.dto;

import java.util.List;

/**
 * Smart reminder summary. hiddenCount = items dismissed or snoozed by the user.
 */
public record RemindersSummaryResponse(
        int totalCount,
        int urgentCount,
        String referenceDate,
        List<ReminderItemDto> todayEvents,
        List<ReminderItemDto> upcomingExams,
        List<ReminderItemDto> upcomingDeadlines,
        List<ReminderItemDto> conflictAlerts,
        List<ReminderItemDto> todayReviewTopics,
        int hiddenCount
) {
}
