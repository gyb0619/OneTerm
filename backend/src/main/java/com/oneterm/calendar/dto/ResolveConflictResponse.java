package com.oneterm.calendar.dto;

import com.oneterm.llm.TokenUsage;
import java.util.List;

public record ResolveConflictResponse(
        long eventAId,
        long eventBId,
        String analysisSummary,
        List<ConflictResolutionOptionDto> options,
        TokenUsage usage
) {
    /**
     * 兼容不含 Token 用量信息的历史构造。
     */
    public ResolveConflictResponse(
            long eventAId,
            long eventBId,
            String analysisSummary,
            List<ConflictResolutionOptionDto> options
    ) {
        this(eventAId, eventBId, analysisSummary, options, null);
    }
}
