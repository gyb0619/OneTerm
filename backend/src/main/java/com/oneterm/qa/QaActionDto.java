package com.oneterm.qa;

/**
 * RAG 对话产出的可执行日程动作卡片 DTO。
 * actionType 支持：CREATE_EVENT / RESCHEDULE_EVENT / SCHEDULE_REVIEW。
 */
public record QaActionDto(
        String actionId,
        String actionType,
        String label,
        String summary,
        Long targetEventId,
        String eventType,
        String title,
        String startTime,
        String endTime,
        String location,
        String courseName,
        Long targetTopicId,
        String plannedDate
) {
}
