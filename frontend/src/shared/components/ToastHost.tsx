import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Info,
  X,
  XCircle,
} from 'lucide-react';
import { useToastStore, type ToastItem, type ToastVariant } from '../store/useToastStore';

const VARIANT_META: Record<
  ToastVariant,
  { accent: string; iconWrap: string; icon: React.FC<{ className?: string }> }
> = {
  success: {
    accent: 'bg-teal-500',
    iconWrap: 'bg-teal-50 text-teal-600 border-teal-200/80',
    icon: CheckCircle2,
  },
  info: {
    accent: 'bg-sky-500',
    iconWrap: 'bg-sky-50 text-sky-600 border-sky-200/80',
    icon: Info,
  },
  warning: {
    accent: 'bg-amber-500',
    iconWrap: 'bg-amber-50 text-amber-600 border-amber-200/80',
    icon: AlertTriangle,
  },
  error: {
    accent: 'bg-rose-500',
    iconWrap: 'bg-rose-50 text-rose-600 border-rose-200/80',
    icon: XCircle,
  },
  token: {
    accent: 'bg-gradient-to-b from-teal-500 to-amber-500',
    iconWrap: 'bg-amber-50 text-amber-700 border-amber-200/80',
    icon: Coins,
  },
};

const ToastCard: React.FC<{
  item: ToastItem;
  onDismiss: (id: string) => void;
}> = ({ item, onDismiss }) => {
  const [paused, setPaused] = useState(false);
  const [exiting, setExiting] = useState(false);
  const remainingRef = useRef<number>(item.durationMs);
  const startedAtRef = useRef<number>(Date.now());
  const timerRef = useRef<number | null>(null);

  const meta = VARIANT_META[item.variant];
  const Icon = meta.icon;

  const triggerClose = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => {
      onDismiss(item.id);
    }, 180);
  };

  useEffect(() => {
    if (paused || exiting) return;
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      triggerClose();
    }, Math.max(400, remainingRef.current));

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(400, remainingRef.current - elapsed);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, exiting]);

  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto relative overflow-hidden rounded-xl border border-slate-200/90 bg-white/95 backdrop-blur-md shadow-lg shadow-slate-900/10 flex items-start gap-2.5 pl-3.5 pr-2.5 py-2.5 transition-all duration-200 ease-out motion-reduce:transition-none ${
        exiting
          ? 'opacity-0 translate-x-4 scale-95'
          : 'opacity-100 translate-x-0 scale-100 animate-toast-in'
      }`}
    >
      <span className={`absolute left-0 top-0 bottom-0 w-1 ${meta.accent}`} />

      <div
        className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${meta.iconWrap}`}
      >
        <Icon className="w-3.5 h-3.5" />
      </div>

      <div className="min-w-0 flex-1 pr-1">
        <p className="text-xs sm:text-[13px] font-semibold text-slate-900 leading-snug break-words">
          {item.message}
        </p>
        {item.detail && (
          <p className="mt-0.5 text-[11px] text-slate-500 leading-snug break-words">
            {item.detail}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={triggerClose}
        aria-label="关闭提醒"
        className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

/**
 * 全局右上角轻提醒容器：
 * 优先使用 popover="manual" 升入 Top Layer，避免被高层弹窗或裁剪容器遮挡；
 * 不支持 popover 的浏览器自动退回固定定位 Portal。
 */
export const ToastHost: React.FC = () => {
  const { toasts, dismissToast } = useToastStore();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const supportsPopover =
    typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;

  const latestToastId = toasts.length > 0 ? toasts[toasts.length - 1].id : null;

  useEffect(() => {
    const el = containerRef.current as (HTMLDivElement & {
      showPopover?: () => void;
      hidePopover?: () => void;
    }) | null;
    if (!el || !supportsPopover) return;

    if (toasts.length > 0) {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover?.();
        }
        el.showPopover?.();
      } catch {
        // 忽略重复展示异常
      }
    } else {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover?.();
        }
      } catch {
        // 忽略重复关闭异常
      }
    }
  }, [latestToastId, toasts.length, supportsPopover]);

  if (typeof document === 'undefined') return null;

  const latestAnnouncement =
    toasts.length > 0
      ? `${toasts[toasts.length - 1].message}${toasts[toasts.length - 1].detail ? ' ' + toasts[toasts.length - 1].detail : ''}`
      : '';

  return createPortal(
    <>
      {/* 兼容不支持 ariaNotify 的读屏软件 */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestAnnouncement}
      </div>

      <div
        ref={containerRef}
        role="region"
        aria-label="轻提醒通知"
        {...(supportsPopover ? ({ popover: 'manual' } as Record<string, string>) : {})}
        className="oneterm-toast-layer fixed top-20 right-4 sm:right-6 left-auto bottom-auto m-0 p-0 border-0 bg-transparent overflow-visible flex flex-col gap-2 w-[min(22rem,calc(100vw-2rem))] pointer-events-none z-[90]"
      >
        {toasts.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={dismissToast} />
        ))}
      </div>
    </>,
    document.body
  );
};

export default ToastHost;
