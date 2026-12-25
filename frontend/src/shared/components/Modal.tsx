import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

let openModalCount = 0;

function lockBackgroundInteraction(): void {
  if (typeof document === 'undefined') return;
  openModalCount += 1;
  if (openModalCount === 1) {
    // 清空底层页面可能残留的文本选区
    window.getSelection?.()?.removeAllRanges();
    document.body.classList.add('oneterm-modal-open');
  }
}

function unlockBackgroundInteraction(): void {
  if (typeof document === 'undefined') return;
  openModalCount = Math.max(0, openModalCount - 1);
  if (openModalCount === 0) {
    document.body.classList.remove('oneterm-modal-open');
  }
}

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  variant?: 'center' | 'drawer-right';
  maxWidthClass?: string;
  panelClassName?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  closeOnBackdrop?: boolean;
}

/**
 * 统一模态框组件：
 * 1. 基于原生 <dialog>.showModal()，将下层内容自动置于 inert 状态，彻底阻止下层点击、聚焦与选中；
 * 2. 开启 closedby="any" 支持点击空白外部关闭与 Esc 关闭，并为不支持 closedBy 的浏览器提供点击外部回退；
 * 3. 若内部 CustomSelect 处于展开态，按 Esc 优先关闭下拉菜单而非关闭模态框。
 */
export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  children,
  variant = 'center',
  maxWidthClass = 'max-w-lg',
  panelClassName = '',
  ariaLabel,
  ariaLabelledBy,
  closeOnBackdrop = true,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const pointerDownOutsideRef = useRef<boolean>(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    lockBackgroundInteraction();
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // 兼容异常状态重复调用
      }
    }

    return () => {
      if (dialog.open) {
        try {
          dialog.close();
        } catch {
          // 忽略卸载时关闭异常
        }
      }
      unlockBackgroundInteraction();
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement, Event>) => {
    // 弹窗内部下拉菜单打开时，让 Esc 先关闭下拉菜单
    if (dialogRef.current?.querySelector('[data-custom-select-open="true"]')) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    if (closeOnBackdrop) {
      onCloseRef.current();
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDialogElement>) => {
    const panel = panelRef.current;
    if (!panel) {
      pointerDownOutsideRef.current = false;
      return;
    }
    // 兼容降级 Portal 模式的下拉菜单，点击选项时不标记为模态框外部按下
    if (
      e.target instanceof Element &&
      e.target.closest('[data-custom-select-menu="true"]')
    ) {
      pointerDownOutsideRef.current = false;
      return;
    }
    pointerDownOutsideRef.current = !panel.contains(e.target as Node);
  };

  const handleClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (!closeOnBackdrop) return;
    const panel = panelRef.current;
    if (!panel) return;
    // 仅当按下与松开均在内容面板外部时才触发关闭，避免拖选框内文本松手误关
    if (!pointerDownOutsideRef.current) return;
    pointerDownOutsideRef.current = false;

    const target = e.target as Node;
    if (panel.contains(target)) return;

    // 额外校验点击坐标不在内容卡片边界内
    const rect = panel.getBoundingClientRect();
    const insideRect =
      rect.top <= e.clientY &&
      e.clientY <= rect.top + rect.height &&
      rect.left <= e.clientX &&
      e.clientX <= rect.left + rect.width;
    if (insideRect) return;

    // 忽略点击在下拉菜单弹层上的情况
    if (
      target instanceof Element &&
      target.closest('[data-custom-select-menu="true"]')
    ) {
      return;
    }
    onCloseRef.current();
  };

  const wrapperLayoutClass =
    variant === 'drawer-right'
      ? 'w-screen h-[100dvh] flex justify-end'
      : 'w-screen h-[100dvh] flex items-center justify-center p-4 sm:p-6 overflow-y-auto';

  const panelBaseClass =
    variant === 'drawer-right'
      ? `pointer-events-auto relative w-full ${maxWidthClass} h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col animate-slide-in-right`
      : `pointer-events-auto relative w-full ${maxWidthClass} my-auto bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88dvh] animate-scale-in`;

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      {...(closeOnBackdrop ? ({ closedby: 'any' } as Record<string, string>) : ({ closedby: 'none' } as Record<string, string>))}
      onCancel={handleCancel}
      onClose={() => {
        // 原生 closedby 点击外部触发 dialog.close() 时同步回写 React 状态
        if (isOpen) {
          onCloseRef.current();
        }
      }}
      onMouseDown={handleMouseDown}
      onClick={handleClick}
      className="oneterm-modal fixed inset-0 w-screen h-[100dvh] max-w-none max-h-none m-0 p-0 border-0 bg-transparent overflow-hidden"
    >
      <div className={wrapperLayoutClass}>
        <div
          ref={panelRef}
          className={`${panelBaseClass} ${panelClassName}`}
        >
          {children}
        </div>
      </div>
    </dialog>,
    document.body
  );
};

export default Modal;
