package com.oneterm.common;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 统一 SSE 事件发送工具（严格限定为 progress、delta、done、error 四类事件）。
 */
@Component
public class SseEventPublisher {

    private final ObjectMapper objectMapper;

    public SseEventPublisher(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public void sendProgress(SseEmitter emitter, String step, int current, int total, String message) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("step", step);
        payload.put("current", current);
        payload.put("total", total);
        payload.put("message", message);
        sendEvent(emitter, "progress", payload);
    }

    public void sendDelta(SseEmitter emitter, String content) {
        sendEvent(emitter, "delta", Map.of("content", content != null ? content : ""));
    }

    public void sendDone(SseEmitter emitter, Object result, int promptTokens, int completionTokens) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("result", result);
        payload.put("usage", Map.of(
                "promptTokens", promptTokens,
                "completionTokens", completionTokens
        ));
        synchronized (emitter) {
            sendEventLocked(emitter, "done", payload);
            safeCompleteLocked(emitter);
        }
    }

    public void sendError(SseEmitter emitter, ErrorCode code, String message) {
        Map<String, Object> payload = Map.of(
                "code", code.name(),
                "message", message != null ? message : code.getDefaultMessage()
        );
        synchronized (emitter) {
            sendEventLocked(emitter, "error", payload);
            safeCompleteLocked(emitter);
        }
    }

    private void sendEvent(SseEmitter emitter, String eventName, Object data) {
        synchronized (emitter) {
            sendEventLocked(emitter, eventName, data);
        }
    }

    private void sendEventLocked(SseEmitter emitter, String eventName, Object data) {
        try {
            String json = objectMapper.writeValueAsString(data);
            emitter.send(SseEmitter.event()
                    .name(eventName)
                    .data(json, MediaType.APPLICATION_JSON));
        } catch (IOException | IllegalStateException e) {
            // 客户端提前断开或响应已提交时静默终止，避免虚拟线程抛出未捕获异常
            safeCompleteWithErrorLocked(emitter, e);
        }
    }

    private void safeCompleteLocked(SseEmitter emitter) {
        try {
            emitter.complete();
        } catch (IllegalStateException ignored) {
            // 已完成或已超时，忽略重复关闭
        }
    }

    private void safeCompleteWithErrorLocked(SseEmitter emitter, Throwable error) {
        try {
            emitter.completeWithError(error);
        } catch (IllegalStateException ignored) {
            // 已完成或已超时，忽略重复关闭
        }
    }
}
