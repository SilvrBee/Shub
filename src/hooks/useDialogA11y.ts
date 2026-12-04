import { RefObject, useEffect, useId, useRef } from 'react';

export const DIALOG_FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export interface OverlayStackEntry {
  id: symbol;
  isModal: boolean;
  container: HTMLElement | null;
  onEscape?: () => void;
  trapFocus?: boolean;
}

const overlayStack: OverlayStackEntry[] = [];

interface SavedInertState {
  hadInertAttr: boolean;
  prevInertProp: boolean;
  prevAriaHidden: string | null;
}

const modifiedInertElements = new Map<Element, SavedInertState>();

let activeScrollLocks = 0;
let savedBodyOverflow: string | null = null;
let savedDocElOverflow: string | null = null;

function restoreInertStateForElement(el: Element, saved: SavedInertState) {
  const htmlEl = el as HTMLElement & { inert?: boolean };
  if ('inert' in htmlEl) {
    htmlEl.inert = saved.prevInertProp;
  }
  if (!saved.hadInertAttr) {
    el.removeAttribute('inert');
  } else {
    el.setAttribute('inert', '');
  }
  if (saved.prevAriaHidden === null) {
    el.removeAttribute('aria-hidden');
  } else {
    el.setAttribute('aria-hidden', saved.prevAriaHidden);
  }
}

function getTopModalContainer(): HTMLElement | null {
  for (let i = overlayStack.length - 1; i >= 0; i--) {
    const entry = overlayStack[i];
    if (entry.isModal && entry.container) {
      return entry.container;
    }
  }
  return null;
}

export function syncBackgroundInert(
  explicitTopModal?: HTMLElement | null,
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): void {
  if (!doc) return;

  const topModal = explicitTopModal !== undefined ? explicitTopModal : getTopModalContainer();
  const desiredInert = new Set<Element>();

  if (topModal && topModal.isConnected) {
    let current: Element | null = topModal;
    while (current && current.parentElement) {
      const parent: Element = current.parentElement;
      const children = Array.from(parent.children);
      for (const sibling of children) {
        if (sibling === current) continue;
        const tag = sibling.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'NOSCRIPT') {
          continue;
        }
        if (sibling.hasAttribute('data-portal-popover')) {
          continue;
        }
        desiredInert.add(sibling);
      }
      if (parent === doc.body) break;
      current = parent;
    }
  }

  for (const [el, saved] of Array.from(modifiedInertElements.entries())) {
    if (!desiredInert.has(el) || !el.isConnected) {
      restoreInertStateForElement(el, saved);
      modifiedInertElements.delete(el);
    }
  }

  for (const el of desiredInert) {
    if (modifiedInertElements.has(el)) continue;
    const htmlEl = el as HTMLElement & { inert?: boolean };
    modifiedInertElements.set(el, {
      hadInertAttr: el.hasAttribute('inert'),
      prevInertProp: Boolean(htmlEl.inert),
      prevAriaHidden: el.getAttribute('aria-hidden'),
    });
    if ('inert' in htmlEl) {
      htmlEl.inert = true;
    }
    el.setAttribute('inert', '');
    el.setAttribute('aria-hidden', 'true');
  }
}

export function acquireScrollLock(
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): () => void {
  if (!doc || !doc.body) {
    return () => {};
  }
  if (activeScrollLocks === 0) {
    savedBodyOverflow = doc.body.style.overflow;
    savedDocElOverflow = doc.documentElement ? doc.documentElement.style.overflow : null;
    doc.body.style.overflow = 'hidden';
    if (doc.documentElement) {
      doc.documentElement.style.overflow = 'hidden';
    }
  }
  activeScrollLocks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeScrollLocks = Math.max(0, activeScrollLocks - 1);
    if (activeScrollLocks === 0 && doc.body) {
      doc.body.style.overflow = savedBodyOverflow ?? '';
      if (doc.documentElement && savedDocElOverflow !== null) {
        doc.documentElement.style.overflow = savedDocElOverflow;
      }
      savedBodyOverflow = null;
      savedDocElOverflow = null;
    }
  };
}

export function registerOverlayEntry(entry: OverlayStackEntry): () => void {
  const existingIdx = overlayStack.findIndex((item) => item.id === entry.id);
  if (existingIdx >= 0) {
    overlayStack.splice(existingIdx, 1);
  }
  overlayStack.push(entry);
  syncBackgroundInert();

  return () => {
    const idx = overlayStack.findIndex((item) => item.id === entry.id);
    if (idx >= 0) {
      overlayStack.splice(idx, 1);
    }
    syncBackgroundInert();
  };
}

export function updateOverlayEntry(entry: OverlayStackEntry): void {
  const idx = overlayStack.findIndex((item) => item.id === entry.id);
  if (idx >= 0) {
    overlayStack[idx] = entry;
    syncBackgroundInert();
  }
}

export function getTopmostOverlayId(): symbol | null {
  if (overlayStack.length === 0) return null;
  return overlayStack[overlayStack.length - 1].id;
}

export function isTopmostOverlay(id: symbol): boolean {
  return getTopmostOverlayId() === id;
}

export function getOverlayStackDepth(): number {
  return overlayStack.length;
}

export function dispatchTopmostOverlayEscape(
  event?: Pick<KeyboardEvent, 'preventDefault' | 'stopPropagation'>
): boolean {
  if (overlayStack.length === 0) return false;
  const top = overlayStack[overlayStack.length - 1];
  if (!top.onEscape) return false;
  event?.preventDefault();
  event?.stopPropagation();
  top.onEscape();
  return true;
}

export function resetOverlayA11yStateForTests(): void {
  overlayStack.length = 0;
  for (const [el, saved] of Array.from(modifiedInertElements.entries())) {
    restoreInertStateForElement(el, saved);
    modifiedInertElements.delete(el);
  }
  activeScrollLocks = 0;
  if (typeof document !== 'undefined' && document.body) {
    if (savedBodyOverflow !== null) {
      document.body.style.overflow = savedBodyOverflow;
    }
    if (document.documentElement && savedDocElOverflow !== null) {
      document.documentElement.style.overflow = savedDocElOverflow;
    }
  }
  savedBodyOverflow = null;
  savedDocElOverflow = null;
}

function isElementVisibleForFocus(el: HTMLElement, root: HTMLElement): boolean {
  if (el.hasAttribute('disabled')) return false;
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (el.hasAttribute('hidden') || el.hasAttribute('inert')) return false;

  let cur: HTMLElement | null = el;
  while (cur) {
    if (cur.hasAttribute('hidden') || cur.hasAttribute('inert') || cur.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const style = window.getComputedStyle(cur);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
    } else if (cur.style && (cur.style.display === 'none' || cur.style.visibility === 'hidden')) {
      return false;
    }
    if (cur === root) break;
    cur = cur.parentElement;
  }
  return true;
}

export function getFocusableDialogElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE_SELECTOR)).filter(
    (el) => isElementVisibleForFocus(el, container)
  );
}

export function resolveDialogInitialFocusTarget(
  container: HTMLElement | null,
  initialFocusRef?: RefObject<HTMLElement | null>
): HTMLElement | null {
  if (
    initialFocusRef?.current &&
    initialFocusRef.current.isConnected &&
    isElementVisibleForFocus(initialFocusRef.current, container ?? initialFocusRef.current)
  ) {
    return initialFocusRef.current;
  }
  const focusables = getFocusableDialogElements(container);
  if (focusables.length > 0) {
    return focusables[0];
  }
  return container;
}

export function resolveDialogRestoreFocusTarget(
  savedOpener: HTMLElement | null,
  restoreFocusToRef?: RefObject<HTMLElement | null>,
  fallbackFocusRef?: RefObject<HTMLElement | null>,
  doc: Pick<Document, 'getElementById'> | undefined =
    typeof document !== 'undefined' ? document : undefined
): HTMLElement | null {
  if (savedOpener && savedOpener.isConnected && typeof savedOpener.focus === 'function') {
    return savedOpener;
  }
  if (
    restoreFocusToRef?.current &&
    restoreFocusToRef.current.isConnected &&
    typeof restoreFocusToRef.current.focus === 'function'
  ) {
    return restoreFocusToRef.current;
  }
  if (
    fallbackFocusRef?.current &&
    fallbackFocusRef.current.isConnected &&
    typeof fallbackFocusRef.current.focus === 'function'
  ) {
    return fallbackFocusRef.current;
  }
  const mainEl = doc?.getElementById('main-content');
  if (mainEl && mainEl.isConnected && typeof mainEl.focus === 'function') {
    return mainEl;
  }
  return null;
}

export function handleDialogTabKey(
  container: HTMLElement | null,
  event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault'>,
  activeElement: Element | null =
    typeof document !== 'undefined' ? document.activeElement : null
): boolean {
  if (event.key !== 'Tab' || !container) return false;
  const focusables = getFocusableDialogElements(container);
  if (focusables.length === 0) {
    event.preventDefault();
    return true;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const insideContainer = Boolean(activeElement && container.contains(activeElement));

  if (event.shiftKey) {
    if (!insideContainer || activeElement === first) {
      event.preventDefault();
      last.focus();
      return true;
    }
  } else if (!insideContainer || activeElement === last) {
    event.preventDefault();
    first.focus();
    return true;
  }

  return false;
}

export function useOverlayStackEntry(
  active: boolean,
  options: {
    isModal?: boolean;
    containerRef?: RefObject<HTMLElement | null>;
    onEscape?: () => void;
    trapFocus?: boolean;
  }
): symbol {
  const uniqueHint = useId();
  const idRef = useRef<symbol | null>(null);
  if (idRef.current === null) {
    idRef.current = Symbol(`overlay:${uniqueHint}`);
  }
  const onEscapeRef = useRef(options.onEscape);
  onEscapeRef.current = options.onEscape;

  const isModal = options.isModal ?? false;
  const trapFocus = options.trapFocus ?? true;

  useEffect(() => {
    if (!active) return;
    const entryId = idRef.current!;
    const unregister = registerOverlayEntry({
      id: entryId,
      isModal,
      container: options.containerRef?.current ?? null,
      onEscape: () => onEscapeRef.current?.(),
      trapFocus,
    });
    return unregister;
  }, [active, isModal, trapFocus, options.containerRef]);

  useEffect(() => {
    if (!active) return;
    const entryId = idRef.current!;
    updateOverlayEntry({
      id: entryId,
      isModal,
      container: options.containerRef?.current ?? null,
      onEscape: () => onEscapeRef.current?.(),
      trapFocus,
    });
  });

  return idRef.current;
}

export interface UseDialogA11yOptions {
  isOpen: boolean;
  containerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  restoreFocusToRef?: RefObject<HTMLElement | null>;
  fallbackFocusRef?: RefObject<HTMLElement | null>;
  canClose?: boolean;
  isModal?: boolean;
  trapFocus?: boolean;
  lockScroll?: boolean;
  inertBackground?: boolean;
  restoreFocusOnClose?: boolean;
}

export function useDialogA11y({
  isOpen,
  containerRef,
  onClose,
  initialFocusRef,
  restoreFocusToRef,
  fallbackFocusRef,
  canClose = true,
  isModal = true,
  trapFocus = true,
  lockScroll = true,
  inertBackground = true,
  restoreFocusOnClose = true,
}: UseDialogA11yOptions): void {
  const uniqueHint = useId();
  const overlayIdRef = useRef<symbol | null>(null);
  if (overlayIdRef.current === null) {
    overlayIdRef.current = Symbol(`dialog:${uniqueHint}`);
  }

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const canCloseRef = useRef(canClose);
  canCloseRef.current = canClose;

  const initialFocusRefHolder = useRef(initialFocusRef);
  initialFocusRefHolder.current = initialFocusRef;

  const restoreFocusToRefHolder = useRef(restoreFocusToRef);
  restoreFocusToRefHolder.current = restoreFocusToRef;

  const fallbackFocusRefHolder = useRef(fallbackFocusRef);
  fallbackFocusRefHolder.current = fallbackFocusRef;

  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined' || typeof window === 'undefined') {
      return undefined;
    }

    const entryId = overlayIdRef.current!;
    const activeAtOpen =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    previousFocusRef.current = activeAtOpen;

    const unregisterOverlay = registerOverlayEntry({
      id: entryId,
      isModal: isModal && inertBackground,
      container: containerRef.current,
      trapFocus,
      onEscape: () => {
        if (canCloseRef.current) {
          onCloseRef.current();
        }
      },
    });

    const releaseScrollLock = lockScroll ? acquireScrollLock(document) : () => {};

    // Ensure container is programmatically focusable as fallback if no child is focusable
    const containerEl = containerRef.current;
    const addedFallbackTabIndex =
      containerEl && !containerEl.hasAttribute('tabindex') ? true : false;
    if (addedFallbackTabIndex && containerEl) {
      containerEl.setAttribute('tabindex', '-1');
    }

    const focusInitial = () => {
      if (!isTopmostOverlay(entryId)) return;
      const el = containerRef.current;
      if (!el) return;
      if (el.contains(document.activeElement)) return;
      const target = resolveDialogInitialFocusTarget(el, initialFocusRefHolder.current);
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    };

    focusInitial();
    const timerId = window.setTimeout(focusInitial, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !isTopmostOverlay(entryId)) return;

      if (e.key === 'Escape') {
        if (canCloseRef.current) {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      if (trapFocus) {
        handleDialogTabKey(containerRef.current, e, document.activeElement);
      }
    };

    window.addEventListener('keydown', handleKeyDown, false);

    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener('keydown', handleKeyDown, false);
      releaseScrollLock();
      // Remove from overlay stack and restore inertness BEFORE attempting focus restoration
      unregisterOverlay();

      if (addedFallbackTabIndex && containerEl && containerEl.isConnected) {
        containerEl.removeAttribute('tabindex');
      }

      const savedOpener = previousFocusRef.current;
      previousFocusRef.current = null;

      if (restoreFocusOnClose) {
        const restoreTarget = resolveDialogRestoreFocusTarget(
          savedOpener,
          restoreFocusToRefHolder.current,
          fallbackFocusRefHolder.current,
          document
        );
        if (restoreTarget) {
          restoreTarget.focus();
        }
      }
    };
  }, [
    isOpen,
    containerRef,
    isModal,
    trapFocus,
    lockScroll,
    inertBackground,
    restoreFocusOnClose,
  ]);
}
