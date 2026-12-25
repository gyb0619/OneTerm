import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BellRing,
  Calendar,
  Coins,
  Download,
  FileUp,
  Image as ImageIcon,
  ImageDown,
  MessageSquareText,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useCommandPaletteStore } from '../store/useCommandPaletteStore';
import { useToastStore } from '../store/useToastStore';
import { useTokenConsentStore } from '../store/useTokenConsentStore';
import { calendarApi } from '../../features/calendar/api';

interface ContextAction {
  id: string;
  label: string;
  hint?: string;
  icon: React.FC<{ className?: string }>;
  separatorBefore?: boolean;
  onSelect: () => void;
}

/**
 * 网页自定义右键快捷指令菜单：
 * 1. 智能放行输入框、文本选中区域与 Shift+右键（保留浏览器原生菜单）；
 * 2. 其余区域接管为清爽学院风快捷指令菜单，支持 popover Top-Layer、视口边界防溢出与方向键/Esc 导航。
 */
export const ContextCommandMenu: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser, setPendingCalendarAction, refreshCurrentUser } = useAppStore();
  const openPalette = useCommandPaletteStore((s) => s.open);
  const pushToast = useToastStore((s) => s.pushToast);
  const { skipConfirm, setSkipConfirm } = useTokenConsentStore();

  const [open, setOpen] = useState(false);
  const [point, setPoint] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [adjustedPos, setAdjustedPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const menuRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const supportsPopover =
    typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;

  const closeMenu = useCallback(() => {
    setOpen(false);
    const el = menuRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (supportsPopover && el) {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover?.();
        }
      } catch {
        // 忽略异常
      }
    }
    previousFocusRef.current?.focus?.({ preventScroll: true });
    previousFocusRef.current = null;
  }, [supportsPopover]);

  const actions = useMemo<ContextAction[]>(() => {
    const list: ContextAction[] = [
      {
        id: 'ctx-palette',
        label: '全局搜索与快捷指令',
        hint: 'Ctrl+K',
        icon: Search,
        onSelect: () => openPalette(),
      },
      {
        id: 'ctx-cal',
        label: '学期日历',
        icon: Calendar,
        separatorBefore: true,
        onSelect: () => navigate('/calendar'),
      },
      {
        id: 'ctx-ext',
        label: '课表与日程导入',
        icon: FileUp,
        onSelect: () => navigate('/extract'),
      },
      {
        id: 'ctx-qa',
        label: '教务智能问答',
        icon: MessageSquareText,
        onSelect: () => navigate('/qa'),
      },
      {
        id: 'ctx-viz',
        label: '知识点可视化工坊',
        icon: Sparkles,
        onSelect: () => navigate('/visualize'),
      },
    ];

    if (currentUser?.role === 'ADMIN') {
      list.push({
        id: 'ctx-admin',
        label: '管理后台',
        icon: ShieldCheck,
        onSelect: () => navigate('/admin'),
      });
    }

    list.push(
      {
        id: 'ctx-poster',
        label: '导出学期全景图 (PNG)',
        icon: ImageDown,
        separatorBefore: true,
        onSelect: () => {
          setPendingCalendarAction('export-poster');
          navigate('/calendar');
        },
      },
      {
        id: 'ctx-ics',
        label: '导出手机日历 (.ics)',
        icon: Download,
        onSelect: () => {
          void calendarApi
            .downloadIcsFile()
            .then(() =>
              pushToast({ variant: 'success', message: '已导出日历文件 oneterm-calendar.ics' })
            )
            .catch((err) =>
              pushToast({ variant: 'error', message: (err as Error).message || '导出失败' })
            );
        },
      },
      {
        id: 'ctx-vision',
        label: 'DeepSeek 图片识图',
        icon: ImageIcon,
        onSelect: () => navigate('/extract?mode=ai'),
      },
      {
        id: 'ctx-conflicts',
        label: '查看冲突智能调解',
        icon: AlertTriangle,
        onSelect: () => {
          setPendingCalendarAction('open-conflicts');
          navigate('/calendar');
        },
      },
      {
        id: 'ctx-test',
        label: '快速测试提醒',
        icon: BellRing,
        onSelect: () => {
          setPendingCalendarAction('quick-test');
          navigate('/calendar');
        },
      },
      {
        id: 'ctx-token',
        label: skipConfirm ? '恢复 Token 确认提醒' : '开启 Token 免确认模式',
        icon: Coins,
        separatorBefore: true,
        onSelect: () => {
          const next = !skipConfirm;
          setSkipConfirm(next);
          pushToast({
            variant: 'info',
            message: next ? '已开启免确认模式' : '已恢复 Token 消耗确认提醒',
          });
        },
      },
      {
        id: 'ctx-refresh',
        label: '刷新当前额度',
        icon: RefreshCw,
        onSelect: () => {
          void refreshCurrentUser().then(() =>
            pushToast({ variant: 'success', message: '已刷新当前账号额度' })
          );
        },
      }
    );

    return list;
  }, [
    currentUser?.role,
    navigate,
    openPalette,
    pushToast,
    refreshCurrentUser,
    setPendingCalendarAction,
    setSkipConfirm,
    skipConfirm,
  ]);

  // 退出登录或会话失效时立即关闭菜单
  useEffect(() => {
    if (!currentUser && open) {
      closeMenu();
    }
  }, [currentUser, open, closeMenu]);

  // 监听全局右键事件
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      // Shift+右键保留系统原生菜单
      if (e.shiftKey) return;
      // 未登录时不接管右键，避免干扰登录输入
      if (!currentUser) return;
      // 若有原生模态框开启，保留系统菜单避免顶层冲突
      if (document.body.classList.contains('oneterm-modal-open')) return;

      const target = e.target as Element | null;
      if (
        target?.closest('input, textarea, select, [contenteditable="true"], iframe')
      ) {
        return;
      }
      // 存在用户选中的文本时保留原生复制菜单
      const selectedText = window.getSelection?.()?.toString().trim();
      if (selectedText) return;

      e.preventDefault();
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setPoint({ x: e.clientX, y: e.clientY });
      setOpen(true);
    };

    document.addEventListener('contextmenu', handleContextMenu);
    return () => document.removeEventListener('contextmenu', handleContextMenu);
  }, [currentUser]);

  // 打开后计算视口防溢出坐标并提升至 Top Layer
  useLayoutEffect(() => {
    if (!open) return;
    const el = menuRef.current as (HTMLDivElement & { showPopover?: () => void }) | null;
    if (!el) return;

    if (supportsPopover) {
      try {
        if (!el.matches(':popover-open')) {
          el.showPopover?.();
        }
      } catch {
        // 忽略异常
      }
    }

    const rect = el.getBoundingClientRect();
    const menuW = rect.width || 248;
    const menuH = rect.height || 360;
    const margin = 10;
    const left = Math.max(margin, Math.min(point.x, window.innerWidth - menuW - margin));
    const top = Math.max(margin, Math.min(point.y, window.innerHeight - menuH - margin));
    setAdjustedPos({ left, top });

    const firstBtn = el.querySelector<HTMLButtonElement>('button[role="menuitem"]');
    firstBtn?.focus({ preventScroll: true });
  }, [open, point, supportsPopover]);

  // 监听点击外部、滚动、缩放与 Esc 关闭
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      closeMenu();
    };
    const handleWindowChange = () => closeMenu();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const buttons = Array.from(
        menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]') ?? []
      );
      if (buttons.length === 0) return;
      e.preventDefault();
      const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
      let nextIdx = 0;
      if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = buttons.length - 1;
      else if (e.key === 'ArrowDown') nextIdx = idx < 0 ? 0 : (idx + 1) % buttons.length;
      else if (e.key === 'ArrowUp') nextIdx = idx < 0 ? buttons.length - 1 : (idx - 1 + buttons.length) % buttons.length;
      buttons[nextIdx]?.focus({ preventScroll: true });
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('scroll', handleWindowChange, true);
    window.addEventListener('resize', handleWindowChange);
    document.addEventListener('keydown', handleKey, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('scroll', handleWindowChange, true);
      window.removeEventListener('resize', handleWindowChange);
      document.removeEventListener('keydown', handleKey, true);
    };
  }, [open, closeMenu]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="快捷指令菜单"
      data-context-command-menu="true"
      {...(supportsPopover ? ({ popover: 'manual' } as Record<string, string>) : {})}
      style={{
        position: 'fixed',
        left: `${adjustedPos.left}px`,
        top: `${adjustedPos.top}px`,
        margin: 0,
      }}
      className="oneterm-context-menu w-64 rounded-2xl border border-slate-200/90 bg-white/95 backdrop-blur-md shadow-2xl shadow-slate-900/15 p-1.5 z-[96] animate-scale-in"
    >
      <div className="px-2.5 py-1 text-[10px] font-semibold text-slate-400 flex items-center justify-between">
        <span>快捷指令</span>
        <span className="font-normal">Shift+右键显示系统菜单</span>
      </div>
      {actions.map((act) => {
        const Icon = act.icon;
        return (
          <React.Fragment key={act.id}>
            {act.separatorBefore && (
              <hr aria-hidden="true" className="my-1 border-slate-100" />
            )}
            <button
              type="button"
              role="menuitem"
              onMouseEnter={(e) => e.currentTarget.focus({ preventScroll: true })}
              onClick={() => {
                closeMenu();
                act.onSelect();
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-800 focus:bg-teal-50 focus:text-teal-800 focus:outline-none flex items-center justify-between gap-2 transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Icon className="w-3.5 h-3.5 shrink-0 opacity-80" />
                <span className="truncate">{act.label}</span>
              </span>
              {act.hint && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200/80 shrink-0">
                  {act.hint}
                </span>
              )}
            </button>
          </React.Fragment>
        );
      })}
    </div>,
    document.body
  );
};

export default ContextCommandMenu;
