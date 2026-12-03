import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CategoryItem, DEFAULT_APP_SETTINGS } from '../../types/dashboard';
import { MAX_CATEGORIES } from '../../utils/categoryUtils';
import { CategoryManager } from '../ui/CategoryManager';
import {
  DefaultFocusLabelField,
  MAX_FOCUS_LABEL_LENGTH,
  normalizeFocusLabelDraft,
  resolveFocusLabelCommit,
} from '../SettingsView';

function makeCategories(count: number): CategoryItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `cat-${idx + 1}`,
    name: `Category ${idx + 1}`,
    icon: 'Folder',
    color: '#2563eb',
  }));
}

describe('CategoryManager 30-category limit UI', () => {
  it('enables the Add button and hides the limit notice when under 30 categories', () => {
    const html = renderToStaticMarkup(
      <CategoryManager
        categories={makeCategories(MAX_CATEGORIES - 1)}
        tasks={[]}
        onAddCategory={vi.fn()}
        onUpdateCategory={vi.fn()}
        onReorderCategories={vi.fn()}
        onDeleteCategory={vi.fn()}
      />
    );

    expect(html).not.toContain('reached the limit of 30 categories');
    expect(html).toMatch(/<button type="submit"[^>]*>.*Add<\/button>/);
    const submitMatch = html.match(/<button type="submit"[^>]*>/);
    expect(submitMatch?.[0]).not.toMatch(/\sdisabled=""/);
    expect(submitMatch?.[0]).not.toContain('aria-describedby="category-limit-message"');
  });

  it('disables the Add button and shows the limit message at 30 categories', () => {
    const html = renderToStaticMarkup(
      <CategoryManager
        categories={makeCategories(MAX_CATEGORIES)}
        tasks={[]}
        onAddCategory={vi.fn()}
        onUpdateCategory={vi.fn()}
        onReorderCategories={vi.fn()}
        onDeleteCategory={vi.fn()}
      />
    );

    const submitMatch = html.match(/<button type="submit"[^>]*>/);
    expect(submitMatch?.[0]).toMatch(/\sdisabled=""/);
    expect(submitMatch?.[0]).toContain('aria-describedby="category-limit-message"');
    expect(html).toContain('You&#x27;ve reached the limit of 30 categories.');
  });

  it('keeps existing local overflow categories rendered while disabling Add and noting sync limit', () => {
    const html = renderToStaticMarkup(
      <CategoryManager
        categories={makeCategories(32)}
        tasks={[]}
        onAddCategory={vi.fn()}
        onUpdateCategory={vi.fn()}
        onReorderCategories={vi.fn()}
        onDeleteCategory={vi.fn()}
      />
    );

    expect(html).toContain('Category 31');
    expect(html).toContain('Category 32');
    const submitMatch = html.match(/<button type="submit"[^>]*>/);
    expect(submitMatch?.[0]).toMatch(/\sdisabled=""/);
    expect(html).toContain('You&#x27;ve reached the limit of 30 categories.');
    expect(html).toContain('Only the first 30 will sync.');
  });
});

describe('DefaultFocusLabelField draft, maxLength, Enter/blur commit, and empty restore', () => {
  it('renders settings-focus-label with maxLength=120 and saved value', () => {
    const html = renderToStaticMarkup(
      <DefaultFocusLabelField value="Writing block" onSave={vi.fn()} />
    );

    expect(html).toContain('id="settings-focus-label"');
    expect(html).toContain(`maxLength="${MAX_FOCUS_LABEL_LENGTH}"`);
    expect(html).toContain('value="Writing block"');
    expect(html).toContain(`placeholder="${DEFAULT_APP_SETTINGS.defaultFocusLabel}"`);
  });

  it('preserves trailing spaces and empty string in draft while typing and enforces 120-char cap', () => {
    expect(normalizeFocusLabelDraft('Study session  ')).toBe('Study session  ');
    expect(normalizeFocusLabelDraft('')).toBe('');
    expect(normalizeFocusLabelDraft('   ')).toBe('   ');
    expect(normalizeFocusLabelDraft('x'.repeat(150))).toHaveLength(120);
  });

  it('commits trimmed non-empty value on blur or Enter and skips save when unchanged', () => {
    expect(resolveFocusLabelCommit('Thesis sprint  ', 'Deep work sprint')).toEqual({
      nextDraft: 'Thesis sprint',
      valueToSave: 'Thesis sprint',
    });

    expect(resolveFocusLabelCommit('Deep work sprint  ', 'Deep work sprint')).toEqual({
      nextDraft: 'Deep work sprint',
      valueToSave: null,
    });
  });

  it('restores previous saved value or default "Deep work sprint" when empty on blur', () => {
    expect(resolveFocusLabelCommit('', 'Thesis sprint')).toEqual({
      nextDraft: 'Thesis sprint',
      valueToSave: null,
    });

    expect(resolveFocusLabelCommit('   ', 'Thesis sprint')).toEqual({
      nextDraft: 'Thesis sprint',
      valueToSave: null,
    });

    expect(resolveFocusLabelCommit('', '')).toEqual({
      nextDraft: 'Deep work sprint',
      valueToSave: null,
    });
  });
});
