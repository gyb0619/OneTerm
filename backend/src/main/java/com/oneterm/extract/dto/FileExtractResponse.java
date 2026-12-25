package com.oneterm.extract.dto;

import com.oneterm.llm.TokenUsage;

/**
 * 文件上传解析结果 DTO（对齐 OpenAPI POST /api/extract/file 响应，可选附带 Token 用量）。
 */
public record FileExtractResponse(
        String fileName,
        String sourceType,
        String extractedText,
        TokenUsage usage
) {
    /**
     * 兼容纯本地解析（零 Token 消耗）的三参构造。
     */
    public FileExtractResponse(String fileName, String sourceType, String extractedText) {
        this(fileName, sourceType, extractedText, null);
    }
}
