package com.oneterm.calendar.dto;

public record ResolveConflictRequest(
        Long eventAId,
        Long eventBId
) {
}
