import { create } from 'zustand';

export type ToastVariant = 'success' | 'info' | 'warning' | 'error' | 'token';

export interface ToastItem {
  id: string;
  message: string;
  detail?: string;
  variant: ToastVariant;
  durationMs: number;
}

export interface PushToastInput {
  message: string;
  detail?: string;
  variant?: ToastVariant;
  durationMs?: number;
}

interface ToastState {
  toasts: ToastItem[];
  pushToast: (input: PushToastInput | string) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

let toastSeq = 1;

function announceForScreenReader(text: string): void {
  if (typeof document === 'undefined') return;
  const docWithNotify = document as Document & {
    ariaNotify?: (announcement: string) => void;
  };
  if (typeof docWithNotify.ariaNotify === 'function') {
    try {
      docWithNotify.ariaNotify(text);
    } catch {
      // 忽略旧内核异常
    }
  }
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  pushToast: (input) => {
    const normalized: PushToastInput =
      typeof input === 'string' ? { message: input, variant: 'success' } : input;
    const variant = normalized.variant ?? 'success';
    const durationMs =
      normalized.durationMs ?? (variant === 'token' ? 4200 : variant === 'error' ? 4800 : 3400);
    const id = `toast-${Date.now()}-${toastSeq++}`;
    const item: ToastItem = {
      id,
      message: normalized.message,
      detail: normalized.detail,
      variant,
      durationMs,
    };

    announceForScreenReader(
      item.detail ? `${item.message}。${item.detail}` : item.message
    );

    set((state) => ({
      toasts: [...state.toasts.slice(-4), item],
    }));
    return id;
  },
  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
  clearToasts: () => set({ toasts: [] }),
}));
