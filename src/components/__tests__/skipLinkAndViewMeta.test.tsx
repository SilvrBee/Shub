import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SkipLink, focusMainContent } from '../SkipLink';
import { VIEW_LABELS } from '../Header';
import { DashboardView } from '../../types/dashboard';

describe('SkipLink and view accessibility metadata', () => {
  it('renders an accessible Skip to main content anchor targeting #main-content', () => {
    const html = renderToStaticMarkup(<SkipLink />);

    expect(html).toContain('href="#main-content"');
    expect(html).toContain('class="cadence-skip-link"');
    expect(html).toContain('Skip to main content');
  });

  it('moves focus and scrolls to #main-content when activated', () => {
    const focus = vi.fn();
    const scrollIntoView = vi.fn();
    const mockDoc = {
      getElementById: vi.fn((id: string) =>
        id === 'main-content' ? ({ focus, scrollIntoView } as unknown as HTMLElement) : null
      ),
    };

    expect(focusMainContent(mockDoc)).toBe(true);
    expect(mockDoc.getElementById).toHaveBeenCalledWith('main-content');
    expect(focus).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });

    const missingDoc = {
      getElementById: vi.fn(() => null),
    };
    expect(focusMainContent(missingDoc)).toBe(false);
  });

  it('provides human-readable labels for every active DashboardView', () => {
    const views = Object.values(DashboardView);
    expect(views.length).toBeGreaterThan(0);
    for (const view of views) {
      expect(VIEW_LABELS[view]).toBeTruthy();
      expect(typeof VIEW_LABELS[view]).toBe('string');
    }
  });
});
