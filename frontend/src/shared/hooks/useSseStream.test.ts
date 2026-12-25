import { describe, expect, it } from 'vitest';
import { parseSseErrorPayload } from './useSseStream';

describe('parseSseErrorPayload', () => {
  it('解析标准 JSON 错误体', () => {
    const raw = JSON.stringify({ code: 'BAD_REQUEST', message: '知识点名称不能为空' });
    expect(parseSseErrorPayload(raw, 400)).toEqual({
      code: 'BAD_REQUEST',
      message: '知识点名称不能为空',
    });
  });

  it('解析 GlobalExceptionHandler 返回的 SSE event: error 错误体', () => {
    const raw =
      'event: error\ndata: {"code":"BAD_REQUEST","message":"检测到疑似提示词注入或越权指令"}\n\n';
    expect(parseSseErrorPayload(raw, 400)).toEqual({
      code: 'BAD_REQUEST',
      message: '检测到疑似提示词注入或越权指令',
    });
  });

  it('损坏或空响应体时回退默认状态文案', () => {
    expect(parseSseErrorPayload('', 502)).toEqual({
      code: 'HTTP_502',
      message: '流式请求失败 (502)',
    });
    expect(parseSseErrorPayload('event: error\ndata: not-json\n\n', 400)).toEqual({
      code: 'HTTP_400',
      message: '流式请求失败 (400)',
    });
  });
});
