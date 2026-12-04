import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  isTopmostOverlay,
  resolveDialogRestoreFocusTarget,
  useOverlayStackEntry,
} from '../../hooks/useDialogA11y';

interface PortalPopoverProps {
  open: boolean;
  onClose: () => void;
  anchorEl: HTMLElement | null;
  align?: 'start' | 'end';
  matchAnchorWidth?: boolean;
  minWidth?: number;
  maxWidth?: number;
  maxHeight?: number;
  offset?: number;
  role?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  className?: string;
  trapFocus?: boolean;
  autoFocus?: boolean | 'first' | (() => HTMLElement | null);
  restoreFocusOnClose?: boolean;
  children: React.ReactNode;
}

interface PopoverCoords {
  top: number;
  left: number;
  width?: number;
  minWidth?: number;
  maxWidth: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
  ready: boolean;
}

const VIEWPORT_PADDING = 8;

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function getFocusablePopoverElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute('disabled')) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  });
}

export function resolveNextTabTarget(
  container: HTMLElement | null,
  activeElement: Element | null,
  shiftKey: boolean
): HTMLElement | null {
  const focusables = getFocusablePopoverElements(container);
  if (focusables.length === 0) return null;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (shiftKey) {
    if (!activeElement || activeElement === first || !container?.contains(activeElement)) {
      return last;
    }
    return null;
  }
  if (!activeElement || activeElement === last || !container?.contains(activeElement)) {
    return first;
  }
  return null;
}

export const PortalPopover: React.FC<PortalPopoverProps> = ({
  open,
  onClose,
  anchorEl,
  align = 'start',
  matchAnchorWidth = false,
  minWidth = 180,
  maxWidth = 360,
  maxHeight = 320,
  offset = 6,
  role,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  className = '',
  trapFocus: trapFocusProp,
  autoFocus = true,
  restoreFocusOnClose = true,
  children,
}) => {
  const trapFocus = trapFocusProp ?? role === 'dialog';
  const popoverRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const hasAutoFocusedRef = useRef(false);
  const openedAnchorRef = useRef<HTMLElement | null>(null);
  const overlayId = useOverlayStackEntry(open && Boolean(anchorEl), {
    isModal: false,
    containerRef: popoverRef,
    onEscape: onClose,
    trapFocus,
  });
  const [coords, setCoords] = useState<PopoverCoords>({
    top: -9999,
    left: -9999,
    maxWidth,
    maxHeight,
    placement: 'bottom',
    ready: false,
  });

  useLayoutEffect(() => {
    if (!open || !anchorEl) {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    let rafId = 0;

    const updatePosition = () => {
      if (!anchorEl.isConnected) {
        onClose();
        return;
      }

      const vwW = window.innerWidth;
      const vwH = window.innerHeight;
      const anchorRect = anchorEl.getBoundingClientRect();
      const popEl = popoverRef.current;

      const availableMaxW = Math.max(160, vwW - VIEWPORT_PADDING * 2);
      const effectiveMaxW = Math.min(maxWidth, availableMaxW);
      const effectiveMinW = Math.min(minWidth, availableMaxW);

      const spaceBelow = Math.max(80, vwH - anchorRect.bottom - offset - VIEWPORT_PADDING);
      const spaceAbove = Math.max(80, anchorRect.top - offset - VIEWPORT_PADDING);

      const measuredHeight = popEl ? popEl.scrollHeight : maxHeight;
      const desiredHeight = Math.min(maxHeight, measuredHeight || maxHeight);

      let placement: 'bottom' | 'top' = 'bottom';
      if (spaceBelow < Math.min(desiredHeight, 210) && spaceAbove > spaceBelow) {
        placement = 'top';
      }

      const availableSpace = placement === 'bottom' ? spaceBelow : spaceAbove;
      const clampedMaxHeight = Math.max(120, Math.min(maxHeight, availableSpace));
      const renderedHeight = popEl
        ? Math.min(popEl.offsetHeight || desiredHeight, clampedMaxHeight)
        : Math.min(desiredHeight, clampedMaxHeight);

      let top =
        placement === 'bottom'
          ? anchorRect.bottom + offset
          : anchorRect.top - offset - renderedHeight;

      top = Math.max(
        VIEWPORT_PADDING,
        Math.min(top, Math.max(VIEWPORT_PADDING, vwH - renderedHeight - VIEWPORT_PADDING))
      );

      const targetWidth = matchAnchorWidth
        ? Math.min(effectiveMaxW, Math.max(anchorRect.width, effectiveMinW))
        : undefined;

      const measuredWidth = popEl ? popEl.offsetWidth : targetWidth ?? effectiveMinW;
      const effectiveWidth = Math.min(effectiveMaxW, Math.max(measuredWidth, targetWidth ?? 0));

      let left =
        align === 'end' ? anchorRect.right - effectiveWidth : anchorRect.left;

      left = Math.max(
        VIEWPORT_PADDING,
        Math.min(left, Math.max(VIEWPORT_PADDING, vwW - effectiveWidth - VIEWPORT_PADDING))
      );

      setCoords({
        top: Math.round(top),
        left: Math.round(left),
        width: targetWidth ? Math.round(targetWidth) : undefined,
        minWidth: matchAnchorWidth ? undefined : Math.round(effectiveMinW),
        maxWidth: Math.round(effectiveMaxW),
        maxHeight: Math.round(clampedMaxHeight),
        placement,
        ready: true,
      });
    };

    updatePosition();
    rafId = window.requestAnimationFrame(updatePosition);

    const handleScrollOrResize = () => updatePosition();
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && popoverRef.current) {
      ro = new ResizeObserver(updatePosition);
      ro.observe(popoverRef.current);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      ro?.disconnect();
    };
  }, [open, anchorEl, align, matchAnchorWidth, minWidth, maxWidth, maxHeight, offset, onClose]);

  useEffect(() => {
    if (open && anchorEl) {
      openedAnchorRef.current = anchorEl;
      wasOpenRef.current = true;
      return;
    }

    hasAutoFocusedRef.current = false;
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const target = openedAnchorRef.current ?? anchorEl;
      openedAnchorRef.current = null;
      if (restoreFocusOnClose) {
        const restoreTarget = resolveDialogRestoreFocusTarget(target);
        if (restoreTarget && typeof restoreTarget.focus === 'function') {
          restoreTarget.focus();
        }
      }
    }
  }, [open, anchorEl, restoreFocusOnClose]);

  useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const target = openedAnchorRef.current ?? anchorEl;
        openedAnchorRef.current = null;
        if (restoreFocusOnClose) {
          const restoreTarget = resolveDialogRestoreFocusTarget(target);
          if (restoreTarget && typeof restoreTarget.focus === 'function') {
            restoreTarget.focus();
          }
        }
      }
    };
  }, [anchorEl, restoreFocusOnClose]);

  useEffect(() => {
    if (!open || !coords.ready || hasAutoFocusedRef.current || !autoFocus) return;
    hasAutoFocusedRef.current = true;

    let target: HTMLElement | null = null;
    if (typeof autoFocus === 'function') {
      target = autoFocus();
    }
    if (!target) {
      const focusables = getFocusablePopoverElements(popoverRef.current);
      target = focusables[0] ?? popoverRef.current;
    }

    if (target && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }, [open, coords.ready, autoFocus]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      // Allow clicks inside other portal popovers opened above this one
      const el = target instanceof Element ? target : target.parentElement;
      if (el?.closest('[data-portal-popover="true"]')) return;
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isTopmostOverlay(overlayId)) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        anchorEl?.focus();
        return;
      }

      if (trapFocus && event.key === 'Tab' && popoverRef.current) {
        const focusables = getFocusablePopoverElements(popoverRef.current);
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const nextTarget = resolveNextTabTarget(
          popoverRef.current,
          typeof document !== 'undefined' ? document.activeElement : null,
          event.shiftKey
        );
        if (nextTarget) {
          event.preventDefault();
          nextTarget.focus();
        }
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, anchorEl, onClose, trapFocus, overlayId]);

  if (!open || !anchorEl || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      ref={popoverRef}
      data-portal-popover="true"
      data-placement={coords.placement}
      role={role}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      tabIndex={trapFocus || Boolean(autoFocus) ? -1 : undefined}
      style={{
        position: 'fixed',
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        width: coords.width !== undefined ? `${coords.width}px` : undefined,
        minWidth: coords.minWidth !== undefined ? `${coords.minWidth}px` : undefined,
        maxWidth: `${coords.maxWidth}px`,
        maxHeight: `${coords.maxHeight}px`,
        zIndex: 9999,
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      className={`cadence-popover cadence-popover-enter overflow-hidden flex flex-col ${className}`}
    >
      {children}
    </div>,
    document.body
  );
};
