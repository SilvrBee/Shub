import { describe, expect, it } from 'vitest';
import { VisionGoal, YearlyTheme } from '../../types/dashboard';
import {
  computeVisionGoalProgress,
  computeVisionSummary,
  deriveVisionStatusFromMilestones,
  getVisionYearOptions,
  getYearlyThemeForYear,
  reorderVisionGoals,
  sanitizeYearlyTheme,
  toggleVisionGoalStatusWithDate,
  validateVisionGoals,
  validateYearlyThemes,
} from '../visionUtils';

function makeGoal(overrides: Partial<VisionGoal> = {}): VisionGoal {
  return {
    id: 'goal-1',
    title: 'Build Cadence',
    areaId: 'projects',
    emoji: '🚀',
    status: 'not-started',
    horizon: 'this-year',
    order: 0,
    ...overrides,
  };
}

describe('visionUtils', () => {
  it('validates and deduplicates yearly themes sorted newest year first', () => {
    const raw = [
      { year: 2025, phrase: 'Year of Clarity', description: 'Cut noise', color: 'emerald' },
      { id: '2026', year: 2026, phrase: 'Build the foundation', description: 'Ship weekly', color: 'blue' },
      { year: 2026, phrase: 'Updated 2026', description: 'Daily craft', color: 'violet' },
      { year: 1850, phrase: 'Too old', description: '', color: 'blue' },
      { year: 2027, phrase: '   ', description: 'Empty phrase rejected', color: 'amber' },
    ];

    const result = validateYearlyThemes(raw);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      id: '2026',
      year: 2026,
      phrase: 'Updated 2026',
      color: 'violet',
    });
    expect(result[1]).toMatchObject({
      id: '2025',
      year: 2025,
      phrase: 'Year of Clarity',
      color: 'emerald',
    });

    const invalidColor = sanitizeYearlyTheme({
      year: 2028,
      phrase: 'Explore',
      description: '',
      color: '#123456',
    });
    expect(invalidColor?.color).toBe('blue');
    expect(getYearlyThemeForYear(result, 2026)?.phrase).toBe('Updated 2026');
    expect(getYearlyThemeForYear(result, 2030)).toBeNull();
  });

  it('validates vision goals with strict enums, milestones, and completion dates', () => {
    const result = validateVisionGoals([
      {
        id: 'g2',
        title: 'Run 10K',
        areaId: 'body',
        emoji: '🏃',
        status: 'in-progress',
        horizon: 'this-year',
        order: 1,
        milestones: [
          { id: 'm1', title: 'Run 5K', completed: true },
          { id: 'm2', title: '', completed: false },
        ],
      },
      {
        id: 'g1',
        title: 'Learn piano',
        areaId: 'invalid-area',
        emoji: '',
        status: 'invalid-status',
        horizon: 'someday',
        order: 0,
        completedAt: 'bad-date',
      },
      { id: 'g-empty', title: '   ' },
    ]);

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('g2');
    expect(result[0].milestones).toEqual([{ id: 'm1', title: 'Run 5K', completed: true }]);
    expect(result[1]).toMatchObject({
      id: 'g1',
      areaId: 'projects',
      emoji: '🎯',
      status: 'not-started',
      horizon: 'someday',
    });
    expect(result[1].completedAt).toBeUndefined();
  });

  it('computes progress from milestones when present, otherwise from status', () => {
    const statusNotStarted = makeGoal({ status: 'not-started' });
    const statusInProgress = makeGoal({ status: 'in-progress' });
    const statusDone = makeGoal({ status: 'done' });
    const withMilestones = makeGoal({
      status: 'in-progress',
      milestones: [
        { id: '1', title: 'Step 1', completed: true },
        { id: '2', title: 'Step 2', completed: true },
        { id: '3', title: 'Step 3', completed: false },
      ],
    });

    expect(computeVisionGoalProgress(statusNotStarted).percent).toBe(0);
    expect(computeVisionGoalProgress(statusInProgress).percent).toBe(50);
    expect(computeVisionGoalProgress(statusDone).percent).toBe(100);
    expect(computeVisionGoalProgress(withMilestones)).toEqual({
      percent: 67,
      completedMilestones: 2,
      totalMilestones: 3,
      source: 'milestones',
    });
  });

  it('derives status from milestones and stamps/clears completedAt on bucket toggle', () => {
    expect(
      deriveVisionStatusFromMilestones(
        [
          { id: '1', title: 'A', completed: true },
          { id: '2', title: 'B', completed: true },
        ],
        'not-started'
      )
    ).toBe('done');
    expect(
      deriveVisionStatusFromMilestones(
        [
          { id: '1', title: 'A', completed: true },
          { id: '2', title: 'B', completed: false },
        ],
        'not-started'
      )
    ).toBe('in-progress');
    expect(
      deriveVisionStatusFromMilestones(
        [{ id: '1', title: 'A', completed: false }],
        'done'
      )
    ).toBe('not-started');

    const bucketGoal = makeGoal({ horizon: 'someday', status: 'not-started' });
    const checked = toggleVisionGoalStatusWithDate(bucketGoal, 'done', '2026-11-28');
    expect(checked).toEqual({ status: 'done', completedAt: '2026-11-28' });

    const unchecked = toggleVisionGoalStatusWithDate(
      { ...bucketGoal, ...checked },
      'not-started',
      '2026-11-28'
    );
    expect(unchecked).toEqual({ status: 'not-started', completedAt: undefined });
  });

  it('computes summary counters accurately and detects empty state', () => {
    const empty = computeVisionSummary([], 2026);
    expect(empty.hasData).toBe(false);
    expect(empty.doneThisYear).toBe(0);
    expect(empty.inProgressCount).toBe(0);

    const goals: VisionGoal[] = [
      makeGoal({ id: 'a', areaId: 'study', horizon: 'this-year', status: 'done', completedAt: '2026-10-12' }),
      makeGoal({ id: 'b', areaId: 'body', horizon: 'this-year', status: 'done' }), // legacy done in this-year without completedAt
      makeGoal({ id: 'c', areaId: 'study', horizon: '5-years', status: 'done', completedAt: '2025-12-01' }),
      makeGoal({ id: 'd', areaId: 'projects', horizon: '5-years', status: 'in-progress' }),
      makeGoal({ id: 'e', areaId: 'mind', horizon: 'someday', status: 'done', completedAt: '2026-11-28' }),
      makeGoal({ id: 'f', areaId: 'mind', horizon: 'someday', status: 'not-started' }),
    ];

    const summary = computeVisionSummary(goals, 2026);
    expect(summary.hasData).toBe(true);
    expect(summary.doneThisYear).toBe(3); // a + b + e (2026)
    expect(summary.inProgressCount).toBe(1);
    expect(summary.bucketTotal).toBe(2);
    expect(summary.bucketDone).toBe(1);
    expect(summary.areaCounts).toEqual({
      study: 2,
      body: 1,
      mind: 2,
      people: 0,
      skills: 0,
      projects: 1,
    });
  });

  it('reorders within a horizon and moves goals between horizons cleanly', () => {
    const goals: VisionGoal[] = [
      makeGoal({ id: 'g1', title: 'One', horizon: 'this-year', order: 0 }),
      makeGoal({ id: 'g2', title: 'Two', horizon: 'this-year', order: 1 }),
      makeGoal({ id: 'g3', title: 'Three', horizon: '5-years', order: 0 }),
    ];

    const sameHorizon = reorderVisionGoals(goals, 'g2', 'this-year', 0);
    const reorderedThisYear = sameHorizon.nextGoals.filter((g) => g.horizon === 'this-year');
    expect(reorderedThisYear.map((g) => `${g.id}:${g.order}`)).toEqual(['g2:0', 'g1:1']);
    expect(sameHorizon.changedGoals.map((g) => g.id).sort()).toEqual(['g1', 'g2']);

    const crossHorizon = reorderVisionGoals(sameHorizon.nextGoals, 'g2', '5-years', 1);
    expect(crossHorizon.nextGoals.filter((g) => g.horizon === 'this-year').map((g) => `${g.id}:${g.order}`)).toEqual([
      'g1:0',
    ]);
    expect(crossHorizon.nextGoals.filter((g) => g.horizon === '5-years').map((g) => `${g.id}:${g.order}`)).toEqual([
      'g3:0',
      'g2:1',
    ]);
  });

  it('builds year selector options including past, future, and saved theme years', () => {
    const themes: YearlyTheme[] = [
      { id: '2019', year: 2019, phrase: 'Earlier', description: '', color: 'amber' },
    ];
    const opts = getVisionYearOptions(themes, 2026);
    expect(opts[0]).toBe(2019);
    expect(opts).toContain(2021);
    expect(opts).toContain(2026);
    expect(opts).toContain(2036);
  });
});
