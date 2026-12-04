import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  acquireScrollLock,
  dispatchTopmostOverlayEscape,
  getFocusableDialogElements,
  getOverlayStackDepth,
  handleDialogTabKey,
  isTopmostOverlay,
  registerOverlayEntry,
  resetOverlayA11yStateForTests,
  resolveDialogInitialFocusTarget,
  resolveDialogRestoreFocusTarget,
  syncBackgroundInert,
} from '../../hooks/useDialogA11y';
import { TaskModal } from '../TaskModal';
import { QuickMultiAddModal } from '../QuickMultiAddModal';
import { CategoryManagerModal } from '../ui/CategoryManagerModal';
import { Sidebar } from '../Sidebar';
import { ReminderOverlay } from '../ReminderOverlay';
import { Header } from '../Header';
import { FocusView } from '../FocusView';
import { PWAInstallButton } from '../PWAInstallButton';
import {
  DEFAULT_CATEGORIES,
  DashboardView,
  ReminderRecord,
  TaskPriority,
} from '../../types/dashboard';

interface StubNodeOptions {
  id?: string;
  tagName?: string;
  attrs?: Record<string, string>;
  inert?: boolean;
  connected?: boolean;
  display?: string;
  visibility?: string;
}

class StubDomElement {
  id: string;
  tagName: string;
  parentElement: StubDomElement | null = null;
  children: StubDomElement[] = [];
  isConnected: boolean;
  inert: boolean;
  style: { display: string; visibility: string; overflow: string };
  private attrs = new Map<string, string>();
  focusCalls = 0;
  private onFocusCb?: (el: StubDomElement) => void;

  constructor(opts: StubNodeOptions = {}, onFocusCb?: (el: StubDomElement) => void) {
    this.id = opts.id ?? '';
    this.tagName = (opts.tagName ?? 'DIV').toUpperCase();
    this.isConnected = opts.connected ?? true;
    this.inert = opts.inert ?? false;
    if (this.inert) {
      this.attrs.set('inert', '');
    }
    this.style = {
      display: opts.display ?? '',
      visibility: opts.visibility ?? '',
      overflow: '',
    };
    if (opts.attrs) {
      for (const [k, v] of Object.entries(opts.attrs)) {
        this.attrs.set(k, v);
      }
    }
    this.onFocusCb = onFocusCb;
  }

  appendChild(child: StubDomElement): StubDomElement {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }

  getAttribute(name: string): string | null {
    return this.attrs.has(name) ? (this.attrs.get(name) ?? null) : null;
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
    if (name === 'inert') {
      this.inert = true;
    }
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name);
    if (name === 'inert') {
      this.inert = false;
    }
  }

  contains(other: unknown): boolean {
    if (!(other instanceof StubDomElement)) return false;
    let cur: StubDomElement | null = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  focus(): void {
    // Match real browser behavior: inert elements must reject focus
    let cur: StubDomElement | null = this;
    while (cur) {
      if (cur.inert || cur.hasAttribute('inert')) return;
      cur = cur.parentElement;
    }
    this.focusCalls += 1;
    this.onFocusCb?.(this);
  }

  querySelectorAll(): StubDomElement[] {
    const out: StubDomElement[] = [];
    const visit = (node: StubDomElement) => {
      for (const child of node.children) {
        const isNativeFocusable =
          (child.tagName === 'BUTTON' ||
            child.tagName === 'INPUT' ||
            child.tagName === 'SELECT' ||
            child.tagName === 'TEXTAREA' ||
            child.tagName === 'SUMMARY' ||
            (child.tagName === 'A' && child.hasAttribute('href')) ||
            (child.hasAttribute('tabindex') && child.getAttribute('tabindex') !== '-1')) &&
          !child.hasAttribute('disabled');
        if (isNativeFocusable) {
          out.push(child);
        }
        visit(child);
      }
    };
    visit(this);
    return out;
  }
}

function createStubDomHarness() {
  let activeElement: StubDomElement | null = null;
  const setActive = (el: StubDomElement) => {
    activeElement = el;
  };

  const docEl = new StubDomElement({ tagName: 'HTML' }, setActive);
  const body = docEl.appendChild(new StubDomElement({ tagName: 'BODY' }, setActive));

  const doc = {
    body,
    documentElement: docEl,
    getElementById: (id: string) => {
      const find = (node: StubDomElement): StubDomElement | null => {
        if (node.id === id) return node;
        for (const child of node.children) {
          const match = find(child);
          if (match) return match;
        }
        return null;
      };
      return find(body);
    },
  } as unknown as Document;

  const makeEl = (opts: StubNodeOptions = {}) => new StubDomElement(opts, setActive);

  return {
    doc,
    body,
    docEl,
    makeEl,
    getActive: () => activeElement,
    setActive,
  };
}

describe('useDialogA11y focus, Tab trap, Escape stack, inert background, and restore guarantees', () => {
  afterEach(() => {
    resetOverlayA11yStateForTests();
    vi.unstubAllGlobals();
  });

  it('moves initial focus into named initialFocusRef or first visible focusable child', () => {
    const { makeEl } = createStubDomHarness();
    const dialog = makeEl({ tagName: 'DIV' });
    const hiddenBtn = dialog.appendChild(makeEl({ tagName: 'BUTTON', display: 'none' }));
    const disabledBtn = dialog.appendChild(makeEl({ tagName: 'BUTTON', attrs: { disabled: '' } }));
    const firstBtn = dialog.appendChild(makeEl({ tagName: 'BUTTON', id: 'first-btn' }));
    const namedInput = dialog.appendChild(makeEl({ tagName: 'INPUT', id: 'named-input' }));

    const focusables = getFocusableDialogElements(dialog as unknown as HTMLElement);
    expect(focusables).toEqual([firstBtn, namedInput]);
    expect(focusables).not.toContain(hiddenBtn);
    expect(focusables).not.toContain(disabledBtn);

    expect(resolveDialogInitialFocusTarget(dialog as unknown as HTMLElement)).toBe(firstBtn);
    expect(
      resolveDialogInitialFocusTarget(dialog as unknown as HTMLElement, {
        current: namedInput as unknown as HTMLElement,
      })
    ).toBe(namedInput);

    // Fallback to dialog container if no child is focusable
    const emptyDialog = makeEl({ tagName: 'DIV' });
    expect(resolveDialogInitialFocusTarget(emptyDialog as unknown as HTMLElement)).toBe(emptyDialog);
  });

  it('traps Tab and Shift+Tab inside the dialog boundaries', () => {
    const { makeEl, getActive, setActive } = createStubDomHarness();
    const dialog = makeEl({ tagName: 'DIV' });
    const first = dialog.appendChild(makeEl({ tagName: 'BUTTON', id: 'first' }));
    const middle = dialog.appendChild(makeEl({ tagName: 'INPUT', id: 'middle' }));
    const last = dialog.appendChild(makeEl({ tagName: 'BUTTON', id: 'last' }));
    const outside = makeEl({ tagName: 'BUTTON', id: 'outside' });

    // Forward Tab on last element wraps to first
    setActive(last);
    const prevent1 = vi.fn();
    expect(
      handleDialogTabKey(
        dialog as unknown as HTMLElement,
        { key: 'Tab', shiftKey: false, preventDefault: prevent1 },
        last as unknown as Element
      )
    ).toBe(true);
    expect(prevent1).toHaveBeenCalledTimes(1);
    expect(getActive()).toBe(first);

    // Backward Shift+Tab on first element wraps to last
    setActive(first);
    const prevent2 = vi.fn();
    expect(
      handleDialogTabKey(
        dialog as unknown as HTMLElement,
        { key: 'Tab', shiftKey: true, preventDefault: prevent2 },
        first as unknown as Element
      )
    ).toBe(true);
    expect(prevent2).toHaveBeenCalledTimes(1);
    expect(getActive()).toBe(last);

    // Middle element moves naturally
    const prevent3 = vi.fn();
    expect(
      handleDialogTabKey(
        dialog as unknown as HTMLElement,
        { key: 'Tab', shiftKey: false, preventDefault: prevent3 },
        middle as unknown as Element
      )
    ).toBe(false);
    expect(prevent3).not.toHaveBeenCalled();

    // If focus somehow escaped outside the dialog, Tab pulls it back in
    setActive(outside);
    const prevent4 = vi.fn();
    expect(
      handleDialogTabKey(
        dialog as unknown as HTMLElement,
        { key: 'Tab', shiftKey: false, preventDefault: prevent4 },
        outside as unknown as Element
      )
    ).toBe(true);
    expect(getActive()).toBe(first);
  });

  it('marks background inert and aria-hidden while modal is open and restores before returning focus', () => {
    const { doc, body, makeEl, getActive } = createStubDomHarness();

    const root = body.appendChild(makeEl({ tagName: 'DIV', id: 'root' }));
    const header = root.appendChild(makeEl({ tagName: 'HEADER' }));
    const openerBtn = header.appendChild(makeEl({ tagName: 'BUTTON', id: 'opener' }));
    const mainEl = root.appendChild(makeEl({ tagName: 'MAIN', id: 'main-content' }));
    const modalEl = root.appendChild(makeEl({ tagName: 'DIV', id: 'task-modal' }));
    const scriptEl = body.appendChild(makeEl({ tagName: 'SCRIPT' }));
    const popoverEl = body.appendChild(
      makeEl({ tagName: 'DIV', attrs: { 'data-portal-popover': 'true' } })
    );
    const alreadyHidden = body.appendChild(
      makeEl({ tagName: 'DIV', attrs: { 'aria-hidden': 'true' } })
    );

    syncBackgroundInert(modalEl as unknown as HTMLElement, doc);

    // Siblings of modal and root ancestors are inert + aria-hidden
    expect(header.inert).toBe(true);
    expect(header.getAttribute('aria-hidden')).toBe('true');
    expect(mainEl.inert).toBe(true);
    expect(mainEl.getAttribute('aria-hidden')).toBe('true');

    // Modal itself, root ancestor, script, and portal popovers stay interactive
    expect(modalEl.inert).toBe(false);
    expect(root.inert).toBe(false);
    expect(scriptEl.inert).toBe(false);
    expect(popoverEl.inert).toBe(false);

    // Attempting to focus opener while still inert is blocked by inert
    openerBtn.focus();
    expect(getActive()).toBeNull();

    // Restoring inertness unlocks the opener and preserves pre-existing aria-hidden
    syncBackgroundInert(null, doc);
    expect(header.inert).toBe(false);
    expect(header.getAttribute('aria-hidden')).toBeNull();
    expect(mainEl.inert).toBe(false);
    expect(alreadyHidden.getAttribute('aria-hidden')).toBe('true');

    // Focus restoration now succeeds
    const target = resolveDialogRestoreFocusTarget(
      openerBtn as unknown as HTMLElement,
      undefined,
      undefined,
      doc
    );
    expect(target).toBe(openerBtn);
    target?.focus();
    expect(getActive()).toBe(openerBtn);
  });

  it('closes nested overlays one at a time on Escape in LIFO order', () => {
    const { body, makeEl } = createStubDomHarness();
    const taskModal = body.appendChild(makeEl({ tagName: 'DIV', id: 'task-modal' }));
    const catModal = body.appendChild(makeEl({ tagName: 'DIV', id: 'cat-modal' }));
    const iconPopover = body.appendChild(
      makeEl({ tagName: 'DIV', attrs: { 'data-portal-popover': 'true' } })
    );

    const closedOrder: string[] = [];
    let unregTask: (() => void) | null = null;
    let unregCat: (() => void) | null = null;
    let unregPopover: (() => void) | null = null;

    const idTask = Symbol('task');
    const idCat = Symbol('cat');
    const idPopover = Symbol('popover');

    unregTask = registerOverlayEntry({
      id: idTask,
      isModal: true,
      container: taskModal as unknown as HTMLElement,
      onEscape: () => {
        closedOrder.push('task');
        unregTask?.();
      },
    });
    unregCat = registerOverlayEntry({
      id: idCat,
      isModal: true,
      container: catModal as unknown as HTMLElement,
      onEscape: () => {
        closedOrder.push('category');
        unregCat?.();
      },
    });
    unregPopover = registerOverlayEntry({
      id: idPopover,
      isModal: false,
      container: iconPopover as unknown as HTMLElement,
      onEscape: () => {
        closedOrder.push('icon-popover');
        unregPopover?.();
      },
    });

    expect(getOverlayStackDepth()).toBe(3);
    expect(isTopmostOverlay(idPopover)).toBe(true);
    expect(isTopmostOverlay(idCat)).toBe(false);
    expect(isTopmostOverlay(idTask)).toBe(false);

    // 1st Escape -> closes ONLY icon popover
    expect(dispatchTopmostOverlayEscape({ preventDefault: vi.fn(), stopPropagation: vi.fn() })).toBe(true);
    expect(closedOrder).toEqual(['icon-popover']);
    expect(getOverlayStackDepth()).toBe(2);
    expect(isTopmostOverlay(idCat)).toBe(true);

    // 2nd Escape -> closes ONLY category modal
    expect(dispatchTopmostOverlayEscape({ preventDefault: vi.fn(), stopPropagation: vi.fn() })).toBe(true);
    expect(closedOrder).toEqual(['icon-popover', 'category']);
    expect(getOverlayStackDepth()).toBe(1);
    expect(isTopmostOverlay(idTask)).toBe(true);

    // 3rd Escape -> closes task modal
    expect(dispatchTopmostOverlayEscape({ preventDefault: vi.fn(), stopPropagation: vi.fn() })).toBe(true);
    expect(closedOrder).toEqual(['icon-popover', 'category', 'task']);
    expect(getOverlayStackDepth()).toBe(0);
  });

  it('ref-counts background scroll lock across nested modals', () => {
    const { doc, body, docEl } = createStubDomHarness();
    body.style.overflow = 'auto';

    const releaseOuter = acquireScrollLock(doc);
    expect(body.style.overflow).toBe('hidden');
    expect(docEl.style.overflow).toBe('hidden');

    const releaseInner = acquireScrollLock(doc);
    expect(body.style.overflow).toBe('hidden');

    // Closing inner keeps scroll locked while outer remains open
    releaseInner();
    expect(body.style.overflow).toBe('hidden');

    // Closing outer restores original overflow
    releaseOuter();
    expect(body.style.overflow).toBe('auto');
  });

  it('restores focus to opener, restoreFocusToRef on remount, or #main-content when opener was removed', () => {
    const { doc, body, makeEl } = createStubDomHarness();
    const opener = body.appendChild(makeEl({ tagName: 'BUTTON', id: 'edit-btn' }));
    const remountedTrigger = body.appendChild(makeEl({ tagName: 'BUTTON', id: 'zen-btn' }));
    const mainContent = body.appendChild(
      makeEl({ tagName: 'MAIN', id: 'main-content', attrs: { tabindex: '-1' } })
    );

    // Connected opener wins
    expect(
      resolveDialogRestoreFocusTarget(
        opener as unknown as HTMLElement,
        { current: remountedTrigger as unknown as HTMLElement },
        undefined,
        doc
      )
    ).toBe(opener);

    // When original opener was detached (e.g., deleted block or unmounted view), uses restoreFocusToRef
    opener.isConnected = false;
    expect(
      resolveDialogRestoreFocusTarget(
        opener as unknown as HTMLElement,
        { current: remountedTrigger as unknown as HTMLElement },
        undefined,
        doc
      )
    ).toBe(remountedTrigger);

    // When neither opener nor restoreFocusToRef is connected, falls back cleanly to #main-content
    remountedTrigger.isConnected = false;
    expect(
      resolveDialogRestoreFocusTarget(
        opener as unknown as HTMLElement,
        { current: remountedTrigger as unknown as HTMLElement },
        undefined,
        doc
      )
    ).toBe(mainContent);
  });
});

describe('Overlay components semantics and accessibility attributes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('TaskModal renders dialog semantics, aria-modal, and aria-labelledby pointing at visible heading', () => {
    const html = renderToStaticMarkup(
      <TaskModal
        isOpen={true}
        categories={DEFAULT_CATEGORIES}
        onOpenCategoryManager={() => {}}
        onClose={() => {}}
        onSave={() => {}}
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="task-modal-title"');
    expect(html).toContain('id="task-modal-title"');
    expect(html).toContain('New Task');
  });

  it('QuickMultiAddModal renders dialog semantics with aria-labelledby and aria-describedby', () => {
    const html = renderToStaticMarkup(
      <QuickMultiAddModal
        isOpen={true}
        categories={DEFAULT_CATEGORIES}
        defaultPriority={TaskPriority.Medium}
        existingTasks={[]}
        onClose={() => {}}
        onSaveBatch={() => {}}
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="quick-multi-add-title"');
    expect(html).toContain('aria-describedby="quick-multi-add-desc"');
    expect(html).toContain('id="quick-multi-add-title"');
    expect(html).toContain('id="quick-multi-add-desc"');
  });

  it('CategoryManagerModal renders dialog semantics with aria-labelledby and aria-describedby', () => {
    const html = renderToStaticMarkup(
      <CategoryManagerModal
        isOpen={true}
        onClose={() => {}}
        categories={DEFAULT_CATEGORIES}
        tasks={[]}
        onAddCategory={() => {}}
        onUpdateCategory={() => {}}
        onReorderCategories={() => {}}
        onDeleteCategory={() => {}}
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="category-manager-modal-title"');
    expect(html).toContain('aria-describedby="category-manager-modal-desc"');
    expect(html).toContain('id="category-manager-modal-title"');
    expect(html).toContain('id="category-manager-modal-desc"');
  });

  it('Sidebar mobile drawer renders role="dialog", aria-modal="true", and accessible label when open', () => {
    const html = renderToStaticMarkup(
      <Sidebar
        activeView={DashboardView.Home}
        onSelectView={() => {}}
        isDark={false}
        onToggleTheme={() => {}}
        pendingCount={3}
        mobileOpen={true}
        onCloseMobile={() => {}}
        collapsed={false}
        onToggleCollapse={() => {}}
        user={null}
        isSigningIn={false}
        onSignIn={() => {}}
        onSignOut={() => {}}
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-label="Navigation menu"');
  });

  it('ReminderOverlay keeps live region mounted and announces non-modal toasts without stealing focus', () => {
    const emptyHtml = renderToStaticMarkup(
      <ReminderOverlay toasts={[]} onOpenTask={() => {}} onDismissToast={() => {}} />
    );
    expect(emptyHtml).toContain('role="region"');
    expect(emptyHtml).toContain('aria-live="polite"');
    expect(emptyHtml).toContain('aria-atomic="false"');
    expect(emptyHtml).not.toContain('role="dialog"');
    expect(emptyHtml).not.toContain('aria-modal="true"');

    const sampleToasts: ReminderRecord[] = [
      {
        triggerKey: 'rem-1',
        taskId: 't-1',
        taskTitle: 'Submit quarterly taxes',
        priority: TaskPriority.High,
        kind: 'deadline-heads-up',
        subtitle: 'Due in 15m',
        targetDate: '2026-12-03',
        triggerAtMs: Date.now(),
        firedAtMs: Date.now(),
        read: false,
        status: 'live',
      },
      {
        triggerKey: 'rem-2',
        taskId: 't-2',
        taskTitle: 'Water indoor plants',
        priority: TaskPriority.Low,
        kind: 'due',
        subtitle: 'Reminder at 4:00 PM',
        targetDate: '2026-12-03',
        triggerAtMs: Date.now(),
        firedAtMs: Date.now(),
        read: false,
        status: 'live',
      },
    ];

    const populatedHtml = renderToStaticMarkup(
      <ReminderOverlay toasts={sampleToasts} onOpenTask={() => {}} onDismissToast={() => {}} />
    );
    expect(populatedHtml).toContain('role="alert"');
    expect(populatedHtml).toContain('aria-live="assertive"');
    expect(populatedHtml).toContain('role="status"');
    expect(populatedHtml).toContain('aria-live="polite"');
    expect(populatedHtml).not.toContain('role="dialog"');
    expect(populatedHtml).not.toContain('aria-modal="true"');
    expect(populatedHtml.toLowerCase()).not.toContain('autofocus');
  });

  it('Header Reminders button and FocusView triggers expose popup/dialog attributes cleanly', () => {
    const headerHtml = renderToStaticMarkup(
      <Header
        activeView={DashboardView.Tasks}
        onOpenMobileNav={() => {}}
        reminders={[]}
        unreadCount={0}
        timeFormat="12h"
        onOpenReminderTask={() => {}}
        onMarkAllRemindersRead={() => {}}
        onDismissReminder={() => {}}
        onClearAllReminders={() => {}}
      />
    );
    expect(headerHtml).toContain('aria-haspopup="dialog"');
    expect(headerHtml).toContain('aria-expanded="false"');

    const focusHtml = renderToStaticMarkup(<FocusView focusSessions={[]} />);
    expect(focusHtml).toContain('Zen View');
    expect(focusHtml).toContain('aria-pressed="false"');
    expect(focusHtml).toContain('aria-haspopup="dialog"');
  });

  it('PWAInstallButton renders iOS install trigger cleanly and uses h2 + aria-describedby for the iOS modal', async () => {
    const nav = {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
      standalone: false,
    };
    vi.stubGlobal('navigator', nav);
    vi.stubGlobal('window', {
      navigator: nav,
      matchMedia: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    const html = renderToStaticMarkup(<PWAInstallButton variant="settings" />);
    expect(html).toContain('Install on iOS');

    // Verify the iOS dialog uses an <h2> heading (matching parent card hierarchy) and aria-describedby
    const fs = await import('node:fs');
    const path = await import('node:path');
    const pwaSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/PWAInstallButton.tsx'),
      'utf8'
    );
    expect(pwaSource).toContain('aria-labelledby="ios-install-guide-title"');
    expect(pwaSource).toContain('aria-describedby="ios-install-guide-desc"');
    expect(pwaSource).toContain('<h2');
    expect(pwaSource).not.toContain('<h3');

    const plannerSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/PlannerView.tsx'),
      'utf8'
    );
    expect(plannerSource).toContain('aria-labelledby={blockModalTitleId}');
    expect(plannerSource).toContain('aria-labelledby={templatesModalTitleId}');
    expect(plannerSource).toContain('aria-describedby={templatesModalDescId}');
    expect(plannerSource).toContain('aria-labelledby={copyYesterdayTitleId}');
    expect(plannerSource).toContain('aria-describedby={copyYesterdayDescId}');
    expect(plannerSource).toContain('aria-labelledby={copyDaysTitleId}');
  });
});
