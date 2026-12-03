import { describe, expect, it } from 'vitest';
import { CategoryItem } from '../../types/dashboard';
import { MAX_CATEGORIES, normalizeCategories } from '../categoryUtils';
import { validateAndMigrateSettings } from '../taskUtils';

function makeCategories(count: number, prefix = 'Category'): CategoryItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `cat-${idx + 1}`,
    name: `${prefix} ${idx + 1}`,
    icon: 'Folder',
    color: '#2563eb',
  }));
}

describe('categoryUtils MAX_CATEGORIES cap', () => {
  it('caps normalizeCategories at 30 items by default for imports and migrations', () => {
    expect(MAX_CATEGORIES).toBe(30);

    const raw = makeCategories(35);
    const normalized = normalizeCategories(raw);

    expect(normalized).toHaveLength(30);
    expect(normalized[0].name).toBe('Category 1');
    expect(normalized[29].name).toBe('Category 30');
  });

  it('deduplicates and skips invalid entries before applying the 30-category cap', () => {
    const valid = makeCategories(32);
    const raw = [
      null,
      { id: 'empty', name: '   ' },
      valid[0],
      { id: 'dup-case', name: 'category 1' },
      ...valid.slice(1),
    ];

    const normalized = normalizeCategories(raw);
    expect(normalized).toHaveLength(30);
    expect(normalized[29].name).toBe('Category 30');
  });

  it('caps validateAndMigrateSettings categories at 30 by default but preserves overflow when requested', () => {
    const thirtyFive = makeCategories(35);

    const defaultMigrated = validateAndMigrateSettings({ categories: thirtyFive });
    expect(defaultMigrated.categories).toHaveLength(30);

    const preserved = validateAndMigrateSettings(
      { categories: thirtyFive },
      { preserveCategoryOverflow: true }
    );
    expect(preserved.categories).toHaveLength(35);
    expect(preserved.categories[34].name).toBe('Category 35');
  });
});
