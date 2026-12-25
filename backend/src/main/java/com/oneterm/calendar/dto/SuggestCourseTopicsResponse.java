package com.oneterm.calendar.dto;

import com.oneterm.llm.TokenUsage;
import java.util.List;

/**
 * 智能提炼单科考点大纲响应 DTO。
 */
public record SuggestCourseTopicsResponse(
        Long eventId,
        String courseName,
        List<String> topics,
        TokenUsage usage
) {
    /**
     * 兼容不含 Token 用量信息的历史构造。
     */
    public SuggestCourseTopicsResponse(Long eventId, String courseName, List<String> topics) {
        this(eventId, courseName, topics, null);
    }
}
