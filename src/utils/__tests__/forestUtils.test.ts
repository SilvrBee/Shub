import { describe, expect, it } from 'vitest';
import { FocusSession } from '../../types/dashboard';
import {
  FOREST_SPECIES_LIST,
  ForestSpeciesId,
  buildForestLayout,
  computeForestStats,
  computeLiveGrowthState,
  deriveForestPlant,
  deriveForestPlants,
  filterForestPlantsByPeriod,
  formatForestPeriodLabel,
  getDeterministicSpecies,
  getDeterministicVariant,
  getPlantSizeLabel,
  getPlantSizeTier,
  shiftForestPeriodKey,
} from '../forestUtils';

describe('forestUtils — species selection & determinism', () => {
  it('defines all 9 distinct procedural species', () => {
    const ids = FOREST_SPECIES_LIST.map((s) => s.id);
    expect(ids.length).toBeGreaterThanOrEqual(8);
    expect(ids).toEqual([
      'oak',
      'pine',
      'cherry-blossom',
      'birch',
      'palm',
      'bamboo',
      'cactus',
      'flowering-bush',
      'tall-flower',
    ]);
  });

  it('deterministically assigns the exact same species and variant per session id', () => {
    const sampleIds = [
      'focus-1795000000-abc12',
      'session-alpha-01',
      'session-beta-99',
      'legacy-deep-work',
    ];

    for (const id of sampleIds) {
      const firstSpecies = getDeterministicSpecies(id);
      const secondSpecies = getDeterministicSpecies(id);
      const firstVariant = getDeterministicVariant(id);
      const secondVariant = getDeterministicVariant(id);

      expect(firstSpecies).toBe(secondSpecies);
      expect(firstVariant).toBe(secondVariant);
      expect([0, 1, 2]).toContain(firstVariant);
    }
  });

  it('distributes varied session IDs across all 9 species', () => {
    const seen = new Set<ForestSpeciesId>();
    for (let i = 0; i < 200; i++) {
      seen.add(getDeterministicSpecies(`focus-session-seed-${i}-${i * 17}`));
    }
    expect(seen.size).toBe(FOREST_SPECIES_LIST.length);
  });
});

describe('forestUtils — size tiers by duration', () => {
  it('maps session duration minutes into the 5 botanical size tiers', () => {
    expect(getPlantSizeTier(1)).toBe('sprout');
    expect(getPlantSizeTier(14)).toBe('sprout');

    expect(getPlantSizeTier(15)).toBe('sapling');
    expect(getPlantSizeTier(29)).toBe('sapling');

    expect(getPlantSizeTier(30)).toBe('small');
    expect(getPlantSizeTier(49)).toBe('small');

    expect(getPlantSizeTier(50)).toBe('full');
    expect(getPlantSizeTier(90)).toBe('full');

    expect(getPlantSizeTier(91)).toBe('grand');
    expect(getPlantSizeTier(180)).toBe('grand');
  });

  it('formats species-aware size labels clearly', () => {
    expect(getPlantSizeLabel('sprout', 'tall-flower')).toBe('Small flower');
    expect(getPlantSizeLabel('sprout', 'oak')).toBe('Sprout');
    expect(getPlantSizeLabel('sapling', 'flowering-bush')).toBe('Young bush');
    expect(getPlantSizeLabel('sapling', 'pine')).toBe('Sapling');
    expect(getPlantSizeLabel('small', 'birch')).toBe('Small tree');
    expect(getPlantSizeLabel('full', 'cherry-blossom')).toBe('Full tree');
    expect(getPlantSizeLabel('grand', 'oak')).toBe('Grand tree');
  });
});

describe('forestUtils — completion, break, grace period & wilting rules', () => {
  it('plants healthy trees for completed work sessions >= 1 min and legacy sessions', () => {
    const completed: FocusSession = {
      id: 'fs-completed-25',
      label: 'Systems programming',
      minutes: 25,
      dateKey: '2026-11-22',
      completedAt: '2026-11-22T10:25:00.000Z',
      type: 'work',
      status: 'completed',
      mode: 'pomodoro',
    };
    const plant = deriveForestPlant(completed);
    expect(plant).not.toBeNull();
    expect(plant!.wilted).toBe(false);
    expect(plant!.sizeTier).toBe('sapling');
    expect(plant!.species).toBe(getDeterministicSpecies(completed.id));
    expect(plant!.intention).toBe('Systems programming');

    // Legacy session without status/type defaults to healthy work plant
    const legacy: FocusSession = {
      id: 'fs-legacy-60',
      label: '',
      minutes: 60,
      dateKey: '2026-11-21',
      completedAt: '2026-11-21T14:00:00.000Z',
    };
    const legacyPlant = deriveForestPlant(legacy);
    expect(legacyPlant).not.toBeNull();
    expect(legacyPlant!.wilted).toBe(false);
    expect(legacyPlant!.sizeTier).toBe('full');
    expect(legacyPlant!.intention).toBe('Focus session');
  });

  it('ignores breaks and sessions under 1 minute', () => {
    const shortBreak: FocusSession = {
      id: 'fs-break-5',
      label: 'Short break',
      minutes: 5,
      dateKey: '2026-11-22',
      completedAt: '2026-11-22T10:30:00.000Z',
      type: 'break',
      status: 'completed',
    };
    const longBreak: FocusSession = {
      id: 'fs-break-15',
      label: 'Long break',
      minutes: 15,
      dateKey: '2026-11-22',
      completedAt: '2026-11-22T11:30:00.000Z',
      type: 'break',
      status: 'cancelled',
    };
    const underOneMin: FocusSession = {
      id: 'fs-short-0',
      label: 'Quick abort',
      minutes: 0.5,
      dateKey: '2026-11-22',
      completedAt: '2026-11-22T12:00:00.000Z',
      type: 'work',
      status: 'completed',
    };
    const zeroMin: FocusSession = {
      id: 'fs-zero',
      label: 'Zero',
      minutes: 0,
      dateKey: '2026-11-22',
      completedAt: '2026-11-22T12:05:00.000Z',
      type: 'work',
      status: 'cancelled',
    };

    expect(deriveForestPlant(shortBreak)).toBeNull();
    expect(deriveForestPlant(longBreak)).toBeNull();
    expect(deriveForestPlant(underOneMin)).toBeNull();
    expect(deriveForestPlant(zeroMin)).toBeNull();
  });

  it('respects the 1-minute grace period for cancelled sessions and wilts after 60s', () => {
    // Cancelled inside the 60s grace window (45s elapsed even if minutes rounded to 1) -> nothing planted
    const insideGrace: FocusSession = {
      id: 'fs-grace-45s',
      label: 'False start',
      minutes: 1,
      dateKey: '2026-11-22',
      startedAt: '2026-11-22T09:00:00.000Z',
      completedAt: '2026-11-22T09:00:45.000Z',
      type: 'work',
      status: 'cancelled',
    };
    expect(deriveForestPlant(insideGrace)).toBeNull();

    // Cancelled at >= 60s -> wilted plant of the matching deterministic species and duration tier
    const afterGrace: FocusSession = {
      id: 'fs-wilt-35m',
      label: 'Compiler reading',
      minutes: 35,
      dateKey: '2026-11-22',
      startedAt: '2026-11-22T09:00:00.000Z',
      completedAt: '2026-11-22T09:35:00.000Z',
      type: 'work',
      status: 'cancelled',
    };
    const wiltedPlant = deriveForestPlant(afterGrace);
    expect(wiltedPlant).not.toBeNull();
    expect(wiltedPlant!.wilted).toBe(true);
    expect(wiltedPlant!.sizeTier).toBe('small');
    expect(wiltedPlant!.species).toBe(getDeterministicSpecies(afterGrace.id));
  });
});

describe('forestUtils — chronological layout, period filtering, summary stats & live growth', () => {
  const sampleSessions: FocusSession[] = [
    {
      id: 's-nov-25',
      label: 'Essay',
      minutes: 55,
      dateKey: '2026-11-25',
      completedAt: '2026-11-25T16:00:00.000Z',
      type: 'work',
      status: 'completed',
    },
    {
      id: 's-nov-10',
      label: 'Calculus',
      minutes: 95,
      dateKey: '2026-11-10',
      completedAt: '2026-11-10T09:00:00.000Z',
      type: 'work',
      status: 'completed',
    },
    {
      id: 's-nov-15-wilt',
      label: 'Interrupted reading',
      minutes: 20,
      dateKey: '2026-11-15',
      startedAt: '2026-11-15T11:00:00.000Z',
      completedAt: '2026-11-15T11:20:00.000Z',
      type: 'work',
      status: 'cancelled',
    },
    {
      id: 's-oct-02',
      label: 'Autumn prep',
      minutes: 10,
      dateKey: '2026-10-02',
      completedAt: '2026-10-02T08:00:00.000Z',
      type: 'work',
      status: 'completed',
    },
    {
      id: 's-nov-break',
      label: 'Tea break',
      minutes: 5,
      dateKey: '2026-11-25',
      completedAt: '2026-11-25T16:05:00.000Z',
      type: 'break',
      status: 'completed',
    },
  ];

  it('sorts derived plants chronologically and places oldest at the center spiral outward', () => {
    const all = deriveForestPlants(sampleSessions);
    expect(all.map((p) => p.sessionId)).toEqual([
      's-oct-02',
      's-nov-10',
      's-nov-15-wilt',
      's-nov-25',
    ]);

    const novOnly = filterForestPlantsByPeriod(all, 'month', '2026-11');
    expect(novOnly.map((p) => p.sessionId)).toEqual([
      's-nov-10',
      's-nov-15-wilt',
      's-nov-25',
    ]);

    const yearAll = filterForestPlantsByPeriod(all, 'year', '2026');
    expect(yearAll).toHaveLength(4);

    const { placed, groundRadius } = buildForestLayout(novOnly);
    expect(placed).toHaveLength(3);
    expect(placed[0].x).toBe(0);
    expect(placed[0].z).toBe(0);
    expect(Math.hypot(placed[1].x, placed[1].z)).toBeGreaterThan(0);
    expect(Math.hypot(placed[2].x, placed[2].z)).toBeGreaterThan(
      Math.hypot(placed[1].x, placed[1].z)
    );
    expect(groundRadius).toBeGreaterThanOrEqual(9.5);
  });

  it('computes accurate forest summary stats including wilted and total focus minutes', () => {
    const novOnly = filterForestPlantsByPeriod(
      deriveForestPlants(sampleSessions),
      'month',
      '2026-11'
    );
    const stats = computeForestStats(novOnly);
    expect(stats.totalPlants).toBe(3);
    expect(stats.treesGrown).toBe(2);
    expect(stats.wiltedCount).toBe(1);
    expect(stats.totalFocusMinutes).toBe(95 + 20 + 55);
    expect(stats.mostCommonSpecies).not.toBeNull();
    expect(stats.mostCommonSpecies!.count).toBeGreaterThanOrEqual(1);
  });

  it('navigates and formats month and year periods cleanly', () => {
    expect(shiftForestPeriodKey('month', '2026-01', -1)).toBe('2025-12');
    expect(shiftForestPeriodKey('month', '2026-12', 1)).toBe('2027-01');
    expect(shiftForestPeriodKey('year', '2026', -1)).toBe('2025');
    expect(shiftForestPeriodKey('year', '2026', 1)).toBe('2027');
    expect(formatForestPeriodLabel('year', '2026')).toBe('2026');
    expect(formatForestPeriodLabel('month', '2026-11')).toContain('2026');
  });

  it('synchronizes live focus timer growth and wilting with the same deterministic species', () => {
    const sessionId = 'focus-live-sync-77';
    const expectedSpecies = getDeterministicSpecies(sessionId);

    const idle = computeLiveGrowthState({
      sessionId,
      elapsedSeconds: 0,
      targetDurationSeconds: 1800,
      isRunning: false,
      isWilted: false,
    });
    expect(idle.species).toBe(expectedSpecies);
    expect(idle.wilted).toBe(false);
    expect(idle.stageLabel).toBe('Seedling ready');

    const mid = computeLiveGrowthState({
      sessionId,
      elapsedSeconds: 1200,
      targetDurationSeconds: 1800,
      isRunning: true,
      isWilted: false,
    });
    expect(mid.species).toBe(expectedSpecies);
    expect(mid.visualScale).toBeGreaterThan(idle.visualScale);
    expect(mid.stageLabel).toBe('Leafing out');

    const wilted = computeLiveGrowthState({
      sessionId,
      elapsedSeconds: 900,
      targetDurationSeconds: 1800,
      isRunning: false,
      isWilted: true,
    });
    expect(wilted.species).toBe(expectedSpecies);
    expect(wilted.wilted).toBe(true);
    expect(wilted.stageLabel).toBe('Wilted');
  });
});
