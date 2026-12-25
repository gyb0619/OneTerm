import React, { useEffect, useState } from 'react';
import { Coins, Sparkles, X } from 'lucide-react';
import { Modal } from './Modal';
import { useTokenConsentStore } from '../store/useTokenConsentStore';
import { useAppStore } from '../store/useAppStore';

/**
 * 全局 Token 消耗确认模态框：
 * 当用户触发任何需要调用大模型消耗 Token 的操作且未勾选「不再提醒」时弹出。
 */
export const TokenConfirmModal: React.FC = () => {
  const { pending, resolvePending } = useTokenConsentStore();
  const { currentUser } = useAppStore();
  const [dontRemind, setDontRemind] = useState(false);

  useEffect(() => {
    if (pending) {
      setDontRemind(false);
    }
  }, [pending]);

  if (!pending) return null;

  const remaining = currentUser
    ? Math.max(0, currentUser.dailyTokenLimit - currentUser.todayTokensUsed)
    : null;

  return (
    <Modal
      isOpen={Boolean(pending)}
      onClose={() => resolvePending(false)}
      maxWidthClass="max-w-md"
      ariaLabel="Token 消耗确认"
    >
      <div className="px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-amber-50/70 via-white to-teal-50/60 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 border border-amber-200/80 flex items-center justify-center shrink-0">
            <Coins className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Token 消耗提醒</h3>
            <p className="text-[11px] text-slate-500">该操作将调用大模型服务</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => resolvePending(false)}
          aria-label="关闭弹窗"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-4 text-xs sm:text-[13px]">
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
            <Sparkles className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            <span>{pending.actionLabel}</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">{pending.description}</p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl border border-amber-200/70 bg-amber-50/50 px-3 py-2">
            <div className="text-[11px] text-amber-700">预估本次消耗</div>
            <div className="font-mono font-bold text-amber-900 mt-0.5">
              {pending.estimatedHint || '按实际输出计费'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
            <div className="text-[11px] text-slate-500">今日剩余额度</div>
            <div className="font-mono font-bold text-slate-900 mt-0.5">
              {remaining !== null ? `${remaining.toLocaleString()} Tokens` : '--'}
            </div>
          </div>
        </div>

        <label className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/50 px-3 py-2.5 cursor-pointer hover:border-teal-300 transition-colors">
          <input
            type="checkbox"
            checked={dontRemind}
            onChange={(e) => setDontRemind(e.target.checked)}
            className="mt-0.5 rounded border-slate-300 accent-teal-600 w-4 h-4 shrink-0"
          />
          <span className="text-xs text-slate-600 leading-relaxed">
            不再提醒（后续消耗 Token 时直接执行，并在右上角轻提醒显示本次消耗量）
          </span>
        </label>
      </div>

      <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => resolvePending(false)}
          className="btn-secondary py-1.5 px-3.5 text-xs"
        >
          取消
        </button>
        <button
          type="button"
          onClick={() => resolvePending(true, dontRemind)}
          className="btn-primary bg-teal-600 hover:bg-teal-700 py-1.5 px-4 text-xs"
        >
          同意消耗并继续
        </button>
      </div>
    </Modal>
  );
};

export default TokenConfirmModal;
