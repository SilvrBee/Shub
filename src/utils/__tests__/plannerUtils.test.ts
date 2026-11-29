import { describe, expect, it } from 'vitest';
import {
  CountdownItem,
  FocusSession,
  PlannerBlock,
  PlannerTemplate,
} from '../../types/dashboard';
import {
  applyTemplateToDayBlocks,
  buildCopiedDayBlocks,
  computeDayPlannerSummary,
  computeOverlapLayout,
  createTemplateBlocksFromDay,
  doPlannerBlocksOverlap,
  findOverlappingBlocks,
  getCurrentAndNextPlannerBlocks,
  getPlannerWeekStrip,
  isValidPlannerTimeRange,
  minutesToPlannerTime,
  plannerTimeToMinutes,
  resolvePlannerDayWindow,
  snapMinutesToGrid,
  validatePlannerBlocks,
  validatePlannerTemplates,
} from '../plannerUtils';

function makeBlock(
  overrides: Partial<PlannerBlock> & Pick<PlannerBlock, 'id' | 'startTime' | 'endTime'>
): PlannerBlock {
  return {
    dateKey: '2026-11-29',
    title: 'Block',
    type: 'Study',
    done: false,
    ...overrides,
  };
}

describe('plannerUtils — 15-minute snapping & time ranges', () => {
  it('snaps raw minutes to the nearest 15-minute increment and clamps bounds', () => {
    expect(snapMinutesToGrid(367, 360, 1380)).toBe(360); // 06:07 -> 06:00
    expect(snapMinutesToGrid(368, 360, 1380)).toBe(375); // 06:08 -> 06:15
    expect(snapMinutesToGrid(554, 360, 1380)).toBe(555); // 09:14 -> 09:15
    expect(snapMinutesToGrid(300, 360, 1380)).toBe(360); // below window start -> clamped
    expect(snapMinutesToGrid(1420, 360, 1380)).toBe(1380); // above window end -> clamped
  });

  it('converts between HH:MM strings and minutes including 24:00 end edge', () => {
    expect(plannerTimeToMinutes('06:00')).toBe(360);
    expect(plannerTimeToMinutes('23:45')).toBe(1425);
    expect(plannerTimeToMinutes('24:00', true)).toBe(1440);
    expect(plannerTimeToMinutes('24:00', false)).toBeNull();
    expect(plannerTimeToMinutes('25:00')).toBeNull();
    expect(minutesToPlannerTime(375)).toBe('06:15');
    expect(minutesToPlannerTime(1440, true)).toBe('24:00');
  });

  it('rejects end times at or before start times and falls back cleanly on invalid day windows', () => {
    expect(isValidPlannerTimeRange('09:00', '10:30')).toBe(true);
    expect(isValidPlannerTimeRange('23:00', '24:00')).toBe(true);
    expect(isValidPlannerTimeRange('10:00', '10:00')).toBe(false);
    expect(isValidPlannerTimeRange('12:00', '11:00')).toBe(false);

    expect(resolvePlannerDayWindow('07:00', '22:00')).toMatchObject({
      startTime: '07:00',
      endTime: '22:00',
      startMinutes: 420,
      endMinutes: 1320,
    });
    // Invalid reversed window falls back to 06:00..23:00
    expect(resolvePlannerDayWindow('20:00', '08:00')).toMatchObject({
      startTime: '06:00',
      endTime: '23:00',
    });
  });
});

describe('plannerUtils — overlap detection & lane layout', () => {
  it('treats adjacent touching boundaries as non-overlapping and detects actual intersections', () => {
    const a = makeBlock({ id: 'a', startTime: '09:00', endTime: '10:00' });
    const touchingAfter = makeBlock({ id: 'b', startTime: '10:00', endTime: '11:00' });
    const touchingBefore = makeBlock({ id: 'c', startTime: '08:00', endTime: '09:00' });
    const partialOverlap = makeBlock({ id: 'd', startTime: '09:45', endTime: '10:45' });
    const nestedOverlap = makeBlock({ id: 'e', startTime: '09:15', endTime: '09:45' });

    expect(doPlannerBlocksOverlap(a, touchingAfter)).toBe(false);
    expect(doPlannerBlocksOverlap(a, touchingBefore)).toBe(false);
    expect(doPlannerBlocksOverlap(a, partialOverlap)).toBe(true);
    expect(doPlannerBlocksOverlap(a, nestedOverlap)).toBe(true);

    const conflicts = findOverlappingBlocks(
      { startTime: '09:30', endTime: '10:30' },
      [a, touchingAfter, touchingBefore],
      'a'
    );
    expect(conflicts.map((b) => b.id)).toEqual(['b']);
  });

  it('assigns non-colliding horizontal lanes and overlap flags to conflicting blocks', () => {
    const b1 = makeBlock({ id: 'b1', startTime: '09:00', endTime: '11:00' });
    const b2 = makeBlock({ id: 'b2', startTime: '10:00', endTime: '12:00' });
    const b3 = makeBlock({ id: 'b3', startTime: '13:00', endTime: '14:00' });

    const layout = computeOverlapLayout([b1, b2, b3]);
    expect(layout).toHaveLength(3);

    const pos1 = layout.find((p) => p.block.id === 'b1')!;
    const pos2 = layout.find((p) => p.block.id === 'b2')!;
    const pos3 = layout.find((p) => p.block.id === 'b3')!;

    expect(pos1.hasOverlap).toBe(true);
    expect(pos1.overlapIds).toEqual(['b2']);
    expect(pos2.hasOverlap).toBe(true);
    expect(pos2.overlapIds).toEqual(['b1']);
    expect(pos1.lane).not.toBe(pos2.lane);
    expect(pos1.laneCount).toBe(2);

    expect(pos3.hasOverlap).toBe(false);
    expect(pos3.lane).toBe(0);
    expect(pos3.laneCount).toBe(1);
  });
});

describe('plannerUtils — templates & day copying', () => {
  const sampleTemplate: PlannerTemplate = {
    id: 'tpl-weekday',
    name: 'Weekday routine',
    blocks: [
      {
        title: 'Morning Physics',
        startTime: '07:00',
        endTime: '09:00',
        type: 'Study',
        label: 'Physics',
      },
      {
        title: 'Lunch & rest',
        startTime: '12:30',
        endTime: '13:30',
        type: 'Meal',
      },
    ],
  };

  it('extracts sorted template blocks from a day without ids or done state', () => {
    const dayBlocks: PlannerBlock[] = [
      makeBlock({ id: 'b2', startTime: '14:00', endTime: '15:00', title: 'Walk', type: 'Walk', done: true }),
      makeBlock({ id: 'b1', startTime: '08:00', endTime: '10:00', title: 'Math', type: 'Study', label: 'Calculus', done: true }),
    ];

    const tplBlocks = createTemplateBlocksFromDay(dayBlocks);
    expect(tplBlocks).toEqual([
      { title: 'Math', startTime: '08:00', endTime: '10:00', type: 'Study', label: 'Calculus' },
      { title: 'Walk', startTime: '14:00', endTime: '15:00', type: 'Walk' },
    ]);
  });

  it('applies template in replace mode by clearing existing blocks for target date only', () => {
    let seq = 0;
    const existing: PlannerBlock[] = [
      makeBlock({ id: 'old-day', dateKey: '2026-11-30', startTime: '08:00', endTime: '09:00', title: 'Old' }),
      makeBlock({ id: 'other-day', dateKey: '2026-12-01', startTime: '08:00', endTime: '09:00', title: 'Keep Me' }),
    ];

    const res = applyTemplateToDayBlocks(
      existing,
      sampleTemplate,
      '2026-11-30',
      'replace',
      () => `gen-${++seq}`
    );

    expect(res.removedIds).toEqual(['old-day']);
    expect(res.addedBlocks).toHaveLength(2);
    expect(res.addedBlocks.every((b) => b.dateKey === '2026-11-30' && !b.done)).toBe(true);
    expect(res.nextBlocks.some((b) => b.id === 'other-day')).toBe(true);
    expect(res.nextBlocks.some((b) => b.id === 'old-day')).toBe(false);
    expect(res.overlapCount).toBe(0);
  });

  it('applies template in merge mode while keeping existing blocks and reporting overlaps', () => {
    let seq = 0;
    const existing: PlannerBlock[] = [
      makeBlock({ id: 'keep-1', dateKey: '2026-11-30', startTime: '08:30', endTime: '09:30', title: 'Existing overlap' }),
    ];

    const res = applyTemplateToDayBlocks(
      existing,
      sampleTemplate,
      '2026-11-30',
      'merge',
      () => `gen-${++seq}`
    );

    expect(res.removedIds).toEqual([]);
    expect(res.addedBlocks).toHaveLength(2);
    expect(res.nextBlocks).toHaveLength(3);
    expect(res.overlapCount).toBe(2); // keep-1 + Morning Physics both overlap
  });

  it('copies a day to multiple target dates and resets done flags', () => {
    let seq = 0;
    const source: PlannerBlock[] = [
      makeBlock({ id: 'src-1', dateKey: '2026-11-29', startTime: '07:00', endTime: '08:30', title: 'Revision', done: true }),
      makeBlock({ id: 'dst-old', dateKey: '2026-11-30', startTime: '10:00', endTime: '11:00', title: 'Old slot' }),
    ];

    const res = buildCopiedDayBlocks(
      source,
      '2026-11-29',
      ['2026-11-30', '2026-12-01', '2026-11-29'],
      'replace',
      () => `cp-${++seq}`
    );

    expect(res.removedIds).toEqual(['dst-old']);
    expect(res.addedBlocks).toHaveLength(2);
    expect(res.addedBlocks.map((b) => b.dateKey)).toEqual(['2026-11-30', '2026-12-01']);
    expect(res.addedBlocks.every((b) => b.done === false)).toBe(true);
  });
});

describe('plannerUtils — day summary, week strip & Home snippet', () => {
  it('computes planned study hours vs focus study hours and weekly remaining goal', () => {
    const blocks: PlannerBlock[] = [
      makeBlock({ id: 's1', dateKey: '2026-11-29', startTime: '08:00', endTime: '10:30', type: 'Study', done: true }),
      makeBlock({ id: 's2', dateKey: '2026-11-29', startTime: '11:00', endTime: '11:30', type: 'Break', done: false }),
    ];
    const focusSessions: FocusSession[] = [
      { id: 'f1', label: 'Physics', minutes: 90, dateKey: '2026-11-29', completedAt: '2026-11-29T10:00:00.000Z' },
      { id: 'f2', label: 'Math', minutes: 120, dateKey: '2026-11-26', completedAt: '2026-11-26T10:00:00.000Z' },
    ];
    const countdowns: CountdownItem[] = [
      { id: 'cd-1', title: 'JEE Advanced', targetDate: '2027-05-18', icon: 'GraduationCap', pinned: true },
    ];

    const summary = computeDayPlannerSummary({
      dateKey: '2026-11-29',
      blocks,
      focusSessions,
      areaSettings: { studyWeeklyGoalHours: 10 },
      countdowns,
      now: new Date(2026, 10, 29, 12, 0),
    });

    expect(summary.plannedStudyMinutes).toBe(150);
    expect(summary.focusStudyMinutes).toBe(90);
    expect(summary.totalBlocks).toBe(2);
    expect(summary.doneBlocks).toBe(1);
    expect(summary.weeklyFocusMinutes).toBe(210); // 3.5h across Mon Nov 23..Sun Nov 29
    expect(summary.weeklyRemainingHours).toBe(6.5);
    expect(summary.pinnedCountdown?.item.title).toBe('JEE Advanced');
  });

  it('builds a 7-day Mon..Sun week strip with planned study minutes per day', () => {
    const blocks: PlannerBlock[] = [
      makeBlock({ id: 'm1', dateKey: '2026-11-23', startTime: '09:00', endTime: '11:00', type: 'Study' }),
      makeBlock({ id: 'm2', dateKey: '2026-11-29', startTime: '15:00', endTime: '16:30', type: 'Study' }),
      makeBlock({ id: 'm3', dateKey: '2026-11-29', startTime: '17:00', endTime: '18:00', type: 'Walk' }),
    ];
    const strip = getPlannerWeekStrip('2026-11-29', blocks, [], '2026-11-29');
    expect(strip.days).toHaveLength(7);
    expect(strip.days[0]).toMatchObject({ dateKey: '2026-11-23', plannedStudyMinutes: 120 });
    expect(strip.days[6]).toMatchObject({ dateKey: '2026-11-29', plannedStudyMinutes: 90, blockCount: 2, isSelected: true });
  });

  it('returns only the current block and at most the next 2 blocks for Home', () => {
    const blocks: PlannerBlock[] = [
      makeBlock({ id: 'past', startTime: '07:00', endTime: '08:00', title: 'Done morning' }),
      makeBlock({ id: 'curr', startTime: '09:00', endTime: '11:00', title: 'Deep Study' }),
      makeBlock({ id: 'n1', startTime: '11:15', endTime: '12:00', title: 'Break' }),
      makeBlock({ id: 'n2', startTime: '12:00', endTime: '13:00', title: 'Lunch' }),
      makeBlock({ id: 'n3', startTime: '14:00', endTime: '16:00', title: 'Mock test' }),
      makeBlock({ id: 'other-day', dateKey: '2026-11-30', startTime: '09:30', endTime: '10:30', title: 'Tomorrow' }),
    ];

    const res = getCurrentAndNextPlannerBlocks(
      blocks,
      '2026-11-29',
      new Date(2026, 10, 29, 9, 45)
    );
    expect(res.current?.id).toBe('curr');
    expect(res.next.map((b) => b.id)).toEqual(['n1', 'n2']);
  });

  it('validates planner blocks and templates and rejects invalid entries', () => {
    const validBlocks = validatePlannerBlocks([
      { id: 'ok', dateKey: '2026-11-29', title: 'Study', startTime: '08:00', endTime: '09:00', type: 'Study', done: false },
      { id: 'bad-time', dateKey: '2026-11-29', title: 'Reversed', startTime: '10:00', endTime: '09:00', type: 'Study', done: false },
      { id: 'bad-date', dateKey: '2026-02-31', title: 'Feb 31', startTime: '08:00', endTime: '09:00', type: 'Study', done: false },
    ]);
    expect(validBlocks).toHaveLength(1);
    expect(validBlocks[0].id).toBe('ok');

    const validTemplates = validatePlannerTemplates([
      {
        id: 't1',
        name: 'Exam Day',
        blocks: [
          { title: 'Warmup', startTime: '07:00', endTime: '08:00', type: 'Study' },
          { title: 'Invalid', startTime: '10:00', endTime: '10:00', type: 'Study' },
        ],
      },
      { id: 't-noname', name: '   ', blocks: [] },
    ]);
    expect(validTemplates).toHaveLength(1);
    expect(validTemplates[0].blocks).toHaveLength(1);
  });

  it('excludes break focus sessions from Planner day summary and week strip totals', () => {
    const focusSessions: FocusSession[] = [
      {
        id: 'w1',
        label: 'Deep Work',
        minutes: 60,
        dateKey: '2026-11-29',
        completedAt: '2026-11-29T10:00:00Z',
        type: 'work',
        status: 'completed',
      },
      {
        id: 'b1',
        label: 'Short break',
        minutes: 30,
        dateKey: '2026-11-29',
        completedAt: '2026-11-29T11:00:00Z',
        type: 'break',
        status: 'completed',
      },
    ];

    const summary = computeDayPlannerSummary({
      dateKey: '2026-11-29',
      blocks: [],
      focusSessions,
      areaSettings: { studyWeeklyGoalHours: 10 },
      countdowns: [],
      now: new Date(2026, 10, 29, 12, 0),
    });
    expect(summary.focusStudyMinutes).toBe(60);
    expect(summary.weeklyFocusMinutes).toBe(60);

    const strip = getPlannerWeekStrip('2026-11-29', [], focusSessions, '2026-11-29');
    expect(strip.days[6].focusMinutes).toBe(60);
  });
});

