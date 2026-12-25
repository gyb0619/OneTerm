import { create } from 'zustand';
import { useAppStore } from './useAppStore';
import { useToastStore } from './useToastStore';

const STORAGE_KEY = 'oneterm.skipTokenConfirm';

function loadInitialSkipFlag(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export interface TokenConsentOptions {
  actionLabel: string;
  description: string;
  estimatedHint?: string;
}

export interface TokenUsageLike {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

interface PendingConsent extends TokenConsentOptions {
  resolve: (approved: boolean) => void;
}

interface TokenConsentState {
  skipConfirm: boolean;
  pending: PendingConsent | null;
  setSkipConfirm: (value: boolean) => void;
  requestConsent: (options: TokenConsentOptions) => Promise<boolean>;
  resolvePending: (approved: boolean, dontRemindAgain?: boolean) => void;
}

export const useTokenConsentStore = create<TokenConsentState>((set, get) => ({
  skipConfirm: loadInitialSkipFlag(),
  pending: null,

  setSkipConfirm: (value) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, value ? 'true' : 'false');
    } catch {
      // 忽略本地存储写入异常
    }
    set({ skipConfirm: value });
  },

  requestConsent: (options) => {
    if (get().skipConfirm) {
      return Promise.resolve(true);
    }
    // 若已有未决确认框，先安全取消旧请求避免挂起
    const prev = get().pending;
    if (prev) {
      prev.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      set({
        pending: {
          ...options,
          resolve,
        },
      });
    });
  },

  resolvePending: (approved, dontRemindAgain) => {
    const current = get().pending;
    if (approved && dontRemindAgain) {
      get().setSkipConfirm(true);
    }
    set({ pending: null });
    if (current) {
      current.resolve(approved);
    }
  },
}));

/**
 * 在任意消耗 Token 的操作前调用：
 * 若未勾选「不再提醒」，则弹出全局确认框等待用户同意；
 * 若已勾选「不再提醒」，则直接放行。
 */
export function requestTokenConsent(options: TokenConsentOptions): Promise<boolean> {
  return useTokenConsentStore.getState().requestConsent(options);
}

/**
 * 在任意消耗 Token 的接口完成后调用：
 * 刷新当前用户今日额度，并在已开启「不再提醒」模式时于右上角弹出本次 Token 消耗轻提醒。
 */
export function reportTokenUsage(
  actionLabel: string,
  usage?: TokenUsageLike | null
): void {
  void useAppStore.getState().refreshCurrentUser();
  if (!usage) return;

  const prompt = Math.max(0, usage.promptTokens ?? 0);
  const completion = Math.max(0, usage.completionTokens ?? 0);
  const total =
    usage.totalTokens !== undefined ? Math.max(0, usage.totalTokens) : prompt + completion;

  if (total <= 0) return;

  const { skipConfirm } = useTokenConsentStore.getState();
  if (!skipConfirm) return;

  const detail =
    prompt > 0 || completion > 0
      ? `输入 ${prompt.toLocaleString()} / 输出 ${completion.toLocaleString()} Tokens`
      : undefined;

  useToastStore.getState().pushToast({
    variant: 'token',
    message: `本次「${actionLabel}」消耗 ${total.toLocaleString()} Tokens`,
    detail,
    durationMs: 4400,
  });
}
