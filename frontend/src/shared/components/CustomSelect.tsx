import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface CustomSelectOption {
  value: string | number;
  label: string;
  description?: string;
  badge?: string;
  disabled?: boolean;
}

export interface CustomSelectProps {
  value: string | number;
  options: CustomSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  size?: 'xs' | 'sm' | 'md';
  variant?: 'default' | 'ghost';
  className?: string;
  menuClassName?: string;
  ariaLabel?: string;
  id?: string;
}

interface MenuCoords {
  top: number;
  left: number;
  minWidth: number;
  maxHeight: number;
  openUpward: boolean;
}

const SIZE_CLASSES: Record<NonNullable<CustomSelectProps['size']>, string> = {
  xs: 'text-xs px-2.5 py-1.5 min-h-[28px] rounded-lg',
  sm: 'text-xs sm:text-sm px-3 py-1.5 min-h-[34px] rounded-xl',
  md: 'text-sm px-3.5 py-2 min-h-[40px] rounded-xl',
};

/**
 * 统一品牌化自定义下拉选择框：
 * 彻底替代操作系统默认丑陋白底菜单；支持 Top-Layer Popover 定位防裁切与向上自动翻转、
 * 完整键盘导航以及与原生 <dialog> 模态框的 Esc 优先关闭联动。
 */
export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  options,
  onChange,
  placeholder = '请选择',
  disabled = false,
  size = 'sm',
  variant = 'default',
  className = '',
  menuClassName = '',
  ariaLabel,
  id,
}) => {
  const autoId = useId();
  const listboxId = `${autoId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [coords, setCoords] = useState<MenuCoords>({
    top: 0,
    left: 0,
    minWidth: 140,
    maxHeight: 260,
    openUpward: false,
  });

  const supportsPopover =
    typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;

  const selectedValueStr = value === null || value === undefined ? '' : String(value);
  const selectedIndex = useMemo(
    () => options.findIndex((o) => String(o.value) === selectedValueStr),
    [options, selectedValueStr]
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;

  const updateCoords = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const spaceBelow = viewportH - rect.bottom - gap - 12;
    const spaceAbove = rect.top - gap - 12;
    const preferredMaxH = Math.min(280, Math.max(120, options.length * 40 + 16));
    const openUpward = spaceBelow < Math.min(preferredMaxH, 180) && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(280, openUpward ? spaceAbove : spaceBelow));
    const minWidth = Math.max(rect.width, 132);
    const left = Math.max(8, Math.min(rect.left, viewportW - minWidth - 8));
    const top = openUpward ? rect.top - gap : rect.bottom + gap;

    setCoords({
      top,
      left,
      minWidth,
      maxHeight,
      openUpward,
    });
  }, [options.length]);

  // 控制 Popover Top-Layer 显示与隐藏
  useLayoutEffect(() => {
    if (!open) return;
    updateCoords();
  }, [open, updateCoords]);

  useEffect(() => {
    const menuEl = menuRef.current as (HTMLDivElement & {
      showPopover?: () => void;
      hidePopover?: () => void;
    }) | null;

    if (supportsPopover && menuEl) {
      if (open) {
        try {
          if (!menuEl.matches(':popover-open')) {
            menuEl.showPopover?.();
          }
        } catch {
          // 忽略异常
        }
      } else {
        try {
          if (menuEl.matches(':popover-open')) {
            menuEl.hidePopover?.();
          }
        } catch {
          // 忽略异常
        }
      }
    }
  }, [open, supportsPopover]);

  // 打开时滚动到选中项并监听外部点击、窗口滚动/缩放
  useEffect(() => {
    if (!open) return;
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);

    const rafId = window.requestAnimationFrame(() => {
      const target = menuRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      target?.scrollIntoView({ block: 'nearest' });
    });

    const handleDocMouseDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) {
        return;
      }
      setOpen(false);
    };

    const handleScrollOrResize = (e: Event) => {
      // 允许下拉菜单自身内部滚动
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updateCoords();
    };

    document.addEventListener('mousedown', handleDocMouseDown, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('mousedown', handleDocMouseDown, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, selectedIndex, updateCoords]);

  const handleSelectOption = (opt: CustomSelectOption) => {
    if (opt.disabled) return;
    onChange(String(opt.value));
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (activeIndex >= 0 && options[activeIndex]) {
        handleSelectOption(options[activeIndex]);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActiveIndex((prev) => {
        let next = prev + 1;
        while (next < options.length && options[next]?.disabled) next += 1;
        return next < options.length ? next : prev;
      });
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActiveIndex((prev) => {
        let next = prev - 1;
        while (next >= 0 && options[next]?.disabled) next -= 1;
        return next >= 0 ? next : prev;
      });
      return;
    }
    if (e.key === 'Home' && open) {
      e.preventDefault();
      const first = options.findIndex((o) => !o.disabled);
      if (first >= 0) setActiveIndex(first);
      return;
    }
    if (e.key === 'End' && open) {
      e.preventDefault();
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i].disabled) {
          setActiveIndex(i);
          break;
        }
      }
    }
  };

  const variantClasses =
    variant === 'ghost'
      ? 'bg-transparent border-transparent hover:bg-white/80 text-slate-800 font-bold'
      : 'bg-white border-slate-200/90 hover:border-teal-400 text-slate-800 shadow-2xs';

  const menuStyle: React.CSSProperties = {
    position: 'fixed',
    top: `${coords.top}px`,
    left: `${coords.left}px`,
    minWidth: `${coords.minWidth}px`,
    maxWidth: 'min(26rem, calc(100vw - 16px))',
    transform: coords.openUpward ? 'translateY(-100%)' : 'none',
    margin: 0,
  };

  const menuElement = (
    <div
      ref={menuRef}
      id={listboxId}
      role="listbox"
      data-custom-select-menu="true"
      data-custom-select-open={open ? 'true' : 'false'}
      {...(supportsPopover ? ({ popover: 'manual' } as Record<string, string>) : {})}
      style={menuStyle}
      className={`oneterm-select-menu rounded-xl border border-slate-200/90 bg-white/98 backdrop-blur-md shadow-xl shadow-slate-900/12 p-1.5 z-[95] transition-all duration-150 ease-out origin-top ${
        open
          ? 'opacity-100 scale-100 pointer-events-auto'
          : 'opacity-0 scale-95 pointer-events-none hidden'
      } ${menuClassName}`}
    >
      <div
        className="overflow-y-auto space-y-0.5 pr-0.5"
        style={{ maxHeight: `${coords.maxHeight}px` }}
      >
        {options.length === 0 ? (
          <div className="px-3 py-2 text-xs text-slate-400 text-center">暂无可选项</div>
        ) : (
          options.map((opt, idx) => {
            const isSelected = String(opt.value) === selectedValueStr;
            const isActive = idx === activeIndex;
            return (
              <button
                key={`${opt.value}-${idx}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={opt.disabled}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => handleSelectOption(opt)}
                className={`w-full text-left px-2.5 py-2 rounded-lg text-xs sm:text-[13px] flex items-center justify-between gap-2.5 transition-colors duration-100 ${
                  opt.disabled
                    ? 'opacity-40 cursor-not-allowed'
                    : isSelected
                    ? 'bg-teal-50 text-teal-800 font-semibold'
                    : isActive
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate">{opt.label}</span>
                    {opt.badge && (
                      <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-md bg-teal-100/80 text-teal-700 font-medium">
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  {opt.description && (
                    <div className="text-[11px] text-slate-400 truncate mt-0.5 font-normal">
                      {opt.description}
                    </div>
                  )}
                </div>
                {isSelected && <Check className="w-3.5 h-3.5 text-teal-600 shrink-0" />}
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  // 原生 Popover 模式留在父元素内部以保持与 <dialog> / ReminderCenter 的包含关系；回退模式挂载到所属 dialog 或 body
  const fallbackContainer =
    typeof document !== 'undefined'
      ? triggerRef.current?.closest('dialog') ?? document.body
      : null;

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`w-full inline-flex items-center justify-between gap-2 border transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-500 disabled:opacity-50 disabled:cursor-not-allowed ${SIZE_CLASSES[size]} ${variantClasses} ${
          open ? 'ring-2 ring-teal-500/20 border-teal-500' : ''
        }`}
      >
        <span className={`truncate ${selectedOption ? '' : 'text-slate-400 font-normal'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-teal-600' : ''
          }`}
        />
      </button>

      {supportsPopover ? menuElement : fallbackContainer && open ? createPortal(menuElement, fallbackContainer) : null}
    </div>
  );
};

export default CustomSelect;
