import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TOAST_DURATION_MS,
  MAX_VISIBLE_TOASTS,
  ToastCard,
  ToastData,
  ToastViewport,
} from '../ui/Toast';

describe('Toast components', () => {
  it('uses role="alert" and aria-live="assertive" for error toasts', () => {
    const html = renderToStaticMarkup(
      <ToastCard
        toast={{
          id: 't-err',
          message: "Couldn't save that task change. It may not be synced.",
          variant: 'error',
        }}
        onDismiss={vi.fn()}
      />
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-live="assertive"');
    expect(html).toContain('data-variant="error"');
    expect(html).toContain("Couldn&#x27;t save that task change. It may not be synced.");
    expect(html).toContain('aria-label="Dismiss notification:');
  });

  it('uses role="status" and aria-live="polite" for default and success toasts', () => {
    const defaultHtml = renderToStaticMarkup(
      <ToastCard
        toast={{
          id: 't-def',
          message: 'Task archived.',
          variant: 'default',
        }}
        onDismiss={vi.fn()}
      />
    );
    const successHtml = renderToStaticMarkup(
      <ToastCard
        toast={{
          id: 't-ok',
          message: 'Workspace exported.',
          variant: 'success',
        }}
        onDismiss={vi.fn()}
      />
    );

    expect(defaultHtml).toContain('role="status"');
    expect(defaultHtml).toContain('aria-live="polite"');
    expect(successHtml).toContain('role="status"');
    expect(successHtml).toContain('aria-live="polite"');
  });

  it('renders an optional action button (for Undo flows) and respects reducedMotion', () => {
    const withMotionHtml = renderToStaticMarkup(
      <ToastCard
        toast={{
          id: 't-undo',
          message: 'Task deleted.',
          action: { label: 'Undo', onClick: vi.fn() },
        }}
        reducedMotion={false}
        onDismiss={vi.fn()}
      />
    );
    const reducedHtml = renderToStaticMarkup(
      <ToastCard
        toast={{
          id: 't-undo-2',
          message: 'Task deleted.',
          action: { label: 'Undo', onClick: vi.fn() },
        }}
        reducedMotion={true}
        onDismiss={vi.fn()}
      />
    );

    expect(withMotionHtml).toContain('>Undo</button>');
    expect(withMotionHtml).toContain('cadence-toast-enter');
    expect(reducedHtml).toContain('>Undo</button>');
    expect(reducedHtml).not.toContain('cadence-toast-enter');
  });

  it('stacks multiple toasts up to MAX_VISIBLE_TOASTS inside ToastViewport and defaults to ~6s duration', () => {
    expect(DEFAULT_TOAST_DURATION_MS).toBe(6000);

    expect(
      renderToStaticMarkup(<ToastViewport toasts={[]} onDismiss={vi.fn()} />)
    ).toBe('');

    const manyToasts: ToastData[] = Array.from({ length: MAX_VISIBLE_TOASTS + 2 }, (_, idx) => ({
      id: `toast-${idx}`,
      message: `Notification ${idx}`,
      variant: idx % 2 === 0 ? 'error' : 'default',
    }));

    const html = renderToStaticMarkup(
      <ToastViewport toasts={manyToasts} onDismiss={vi.fn()} />
    );

    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Notifications"');
    expect(html).not.toContain('Notification 0');
    expect(html).not.toContain('Notification 1');
    expect(html).toContain('Notification 2');
    expect(html).toContain(`Notification ${MAX_VISIBLE_TOASTS + 1}`);
  });
});
