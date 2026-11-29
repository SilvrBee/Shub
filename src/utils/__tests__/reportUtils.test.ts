import { describe, expect, it } from 'vitest';
import { DEFAULT_AREA_SETTINGS, TaskPriority } from '../../types/dashboard';
import {
  computeMonthlyReport,
  getAvailableReportMonths,
  getLastMonthShortcutInfo,
  getMonthKeyFromDate,
  getPreviousMonthKey,
  ReportDataInput,
} from '../reportUtils';

function createBaseInput(now = new Date(2026, 10, 28, 10, 0, 0)): ReportDataInput {
  return {
    tasks: [],
    habits: [],
    focusSessions: [],
    moodRatings: [],
    bodyLogs: [],
    journalStats: [],
    chapters: [],
    areaSettings: {
      ...DEFAULT_AREA_SETTINGS,
      studyWeeklyGoalHours: 10,
      categoryAreaMap: {
        ...DEFAULT_AREA_SETTINGS.categoryAreaMap,
        Study: 'study',
        Learning: 'skills',
        Work: 'projects',
      },
    },
    now,
  };
}

describe('reportUtils helpers', () => {
  it('formats month keys and computes previous month across year boundary', () => {
    expect(getMonthKeyFromDate(new Date(2026, 0, 15))).toBe('2026-01');
    expect(getPreviousMonthKey('2026-01')).toBe('2025-12');
    expect(getPreviousMonthKey('2026-11')).toBe('2026-10');
  });

  it('lists only months with data, sorted newest first, excluding future months, marking current month in progress', () => {
    const input = createBaseInput(new Date(2026, 10, 28, 12, 0, 0));
    input.focusSessions = [
      { id: 'f1', label: 'Math', minutes: 90, dateKey: '2026-09-10', completedAt: '2026-09-10T10:00:00Z' },
      { id: 'f2', label: 'Physics', minutes: 120, dateKey: '2026-11-24', completedAt: '2026-11-24T10:00:00Z' },
      { id: 'f3', label: 'Future', minutes: 60, dateKey: '2026-12-05', completedAt: '2026-12-05T10:00:00Z' },
    ];
    input.moodRatings = [
      { id: '2026-10-12', dateKey: '2026-10-12', rating: 8 },
    ];
    input.tasks = [
      {
        id: 't1',
        title: 'Future task',
        completed: false,
        priority: TaskPriority.Medium,
        category: 'Study',
        dueDate: '2026-12-20',
        createdAt: '2026-11-20T00:00:00Z',
      },
    ];

    const months = getAvailableReportMonths(input);
    expect(months.map((m) => m.monthKey)).toEqual(['2026-11', '2026-10', '2026-09']);
    expect(months[0]).toMatchObject({ monthKey: '2026-11', isInProgress: true });
    expect(months[1]).toMatchObject({ monthKey: '2026-10', isInProgress: false });
  });
});

describe('computeMonthlyReport', () => {
  it('computes all key numbers, MoM deltas vs previous month, first-month fallback, and no-data fallback', () => {
    const input = createBaseInput(new Date(2026, 10, 28, 12, 0, 0));

    // Previous month (2026-10)
    input.focusSessions.push({
      id: 'oct-f1',
      label: 'Revision',
      minutes: 120, // 2.0h
      dateKey: '2026-10-14',
      completedAt: '2026-10-14T08:00:00Z',
    });
    input.moodRatings.push({ id: '2026-10-14', dateKey: '2026-10-14', rating: 6 });

    // Current month (2026-11)
    input.focusSessions.push(
      {
        id: 'nov-f1',
        label: 'Deep Work',
        minutes: 180, // 3.0h
        dateKey: '2026-11-20',
        completedAt: '2026-11-20T08:00:00Z',
      },
      {
        id: 'nov-f2',
        label: 'Mock Test',
        minutes: 60, // +1.0h => 4.0h total (+100% vs 2.0h)
        dateKey: '2026-11-24',
        completedAt: '2026-11-24T09:00:00Z',
      }
    );
    input.moodRatings.push(
      { id: '2026-11-20', dateKey: '2026-11-20', rating: 7.5 },
      { id: '2026-11-24', dateKey: '2026-11-24', rating: 8.5 } // avg = 8.0 (+33% vs 6.0)
    );
    input.tasks.push(
      {
        id: 't1',
        title: 'Finish lab',
        completed: true,
        priority: TaskPriority.High,
        category: 'Work',
        dueDate: '2026-11-10',
        createdAt: '2026-11-01T00:00:00Z',
      },
      {
        id: 't2',
        title: 'Build demo',
        completed: false,
        priority: TaskPriority.Medium,
        category: 'Work',
        dueDate: '2026-11-22',
        createdAt: '2026-11-02T00:00:00Z',
      }
    );
    input.journalStats.push(
      { id: '2026-11-21', dateKey: '2026-11-21', year: 2026, words: 250, letters: 1100, characters: 1400, paragraphs: 3 },
      { id: '2026-11-22', dateKey: '2026-11-22', year: 2026, words: 620, letters: 2800, characters: 3400, paragraphs: 6 }
    );

    const report = computeMonthlyReport('2026-11', input);

    const studyMetric = report.keyMetrics.find((m) => m.id === 'studyHours');
    expect(studyMetric).toMatchObject({
      value: 4,
      formattedValue: '4h',
      deltaStatus: 'compared',
      deltaPercent: 100,
      deltaDirection: 'up',
    });

    const moodMetric = report.keyMetrics.find((m) => m.id === 'averageMood');
    expect(moodMetric).toMatchObject({
      value: 8,
      formattedValue: '8.0 / 10',
      deltaStatus: 'compared',
      deltaPercent: 33,
      deltaDirection: 'up',
    });

    const tasksMetric = report.keyMetrics.find((m) => m.id === 'tasksCompleted');
    expect(tasksMetric).toMatchObject({
      value: 1,
      deltaStatus: 'first-month',
    });

    const stepsMetric = report.keyMetrics.find((m) => m.id === 'stepsTotal');
    expect(stepsMetric).toMatchObject({
      value: null,
      formattedValue: 'No data',
      deltaStatus: 'no-data',
    });
  });

  it('picks chapter overlap, mood strip, study daily bars, journal streaks, body stats, rule highlights, and honest area pulses', () => {
    const input = createBaseInput(new Date(2026, 10, 28, 12, 0, 0));
    input.chapters = [
      {
        id: 'chap1',
        name: 'Drop Year',
        theme: 'Consistent execution',
        startDate: '2026-06-01',
        endDate: '2027-01-31',
        color: 'blue',
        goals: ['Mock tests'],
      },
    ];
    input.focusSessions = [
      { id: 'f1', label: 'Study', minutes: 150, dateKey: '2026-11-12', completedAt: '2026-11-12T10:00:00Z' },
    ];
    input.moodRatings = [
      { id: '2026-11-24', dateKey: '2026-11-24', rating: 8.5 },
    ];
    input.bodyLogs = [
      { id: '2026-11-10', dateKey: '2026-11-10', steps: 6500, walkMinutes: 30, source: 'manual' },
      { id: '2026-11-11', dateKey: '2026-11-11', steps: 11200, walkMinutes: 45, source: 'manual' },
      { id: '2026-11-12', dateKey: '2026-11-12', steps: 8400, walkMinutes: 25, source: 'manual' },
    ];
    input.journalStats = [
      { id: '2026-11-05', dateKey: '2026-11-05', year: 2026, words: 420, letters: 1900, characters: 2300, paragraphs: 4 },
      { id: '2026-11-06', dateKey: '2026-11-06', year: 2026, words: 810, letters: 3500, characters: 4300, paragraphs: 7 },
    ];

    const report = computeMonthlyReport('2026-11', input);

    expect(report.activeChapter?.name).toBe('Drop Year');
    expect(report.isInProgress).toBe(true);
    expect(report.daysSoFar).toBe(28);

    // Mood mini calendar for Nov 2026 (Nov 1 2026 is Sunday => leadingEmptyDays = 6)
    expect(report.moodCalendar.leadingEmptyDays).toBe(6);
    expect(report.moodCalendar.cells).toHaveLength(30);
    expect(report.moodCalendar.cells[28].status).toBe('future');
    expect(report.moodCalendar.bestDay).toEqual({ dateKey: '2026-11-24', rating: 8.5 });

    // Study daily bars
    expect(report.study.dailyBars).toHaveLength(30);
    expect(report.study.bestDay).toEqual({ dateKey: '2026-11-12', minutes: 150, hours: 2.5 });

    // Journal stats (no text stored/exposed)
    expect(report.journal.entriesWritten).toBe(2);
    expect(report.journal.longestStreak).toBe(2);
    expect(report.journal.mostWordsDay).toEqual({ dateKey: '2026-11-06', words: 810 });

    // Body stats
    expect(report.body.loggedDays).toBe(3);
    expect(report.body.longestWalkStreak).toBe(3);
    expect(report.body.bestStepsDay).toEqual({ dateKey: '2026-11-11', steps: 11200 });

    // Highlights chips
    const labels = report.highlights.map((h) => h.label);
    expect(labels).toContain('Best mood day: Nov 24 (8.5)');
    expect(labels).toContain('Longest focus day: Nov 12 (2.5h)');
    expect(labels).toContain('Longest walk streak: 3 days');

    // Area pulses: People stays empty/muted, Skills empty, Study populated
    const peoplePulse = report.areaPulses.find((p) => p.id === 'people');
    expect(peoplePulse).toMatchObject({ hasData: false, score: null });
    const studyPulse = report.areaPulses.find((p) => p.id === 'study');
    expect(studyPulse?.hasData).toBe(true);
    expect(studyPulse?.score).toBeGreaterThan(0);
  });
});

describe('getLastMonthShortcutInfo', () => {
  it('shows Last month shortcut only during days 1..7 when previous month has data', () => {
    const novStatsInput = createBaseInput(new Date(2026, 11, 1, 9, 0, 0)); // Dec 1
    novStatsInput.focusSessions = [
      { id: 'f1', label: 'Study', minutes: 120, dateKey: '2026-11-24', completedAt: '2026-11-24T10:00:00Z' },
    ];
    const day1 = getLastMonthShortcutInfo(novStatsInput);
    expect(day1).not.toBeNull();
    expect(day1?.monthKey).toBe('2026-11');
    expect(day1?.monthLabel).toBe('November 2026');

    const day7 = getLastMonthShortcutInfo({
      ...novStatsInput,
      now: new Date(2026, 11, 7, 23, 0, 0),
    });
    expect(day7?.monthKey).toBe('2026-11');

    const day8 = getLastMonthShortcutInfo({
      ...novStatsInput,
      now: new Date(2026, 11, 8, 9, 0, 0),
    });
    expect(day8).toBeNull();

    const emptyPrev = getLastMonthShortcutInfo(createBaseInput(new Date(2026, 11, 3, 9, 0, 0)));
    expect(emptyPrev).toBeNull();
  });

  it('includes months with Money transactions/savings and computes monthly spending and savings', () => {
    const input = createBaseInput(new Date(2026, 10, 28, 12, 0, 0));
    input.moneyTransactions = [
      { id: 'm1', type: 'income', amount: 5000, category: 'Allowance', dateKey: '2026-11-01' },
      { id: 'm2', type: 'expense', amount: 1200, category: 'Food', dateKey: '2026-11-04' },
      { id: 'm3', type: 'expense', amount: 800, category: 'Study', dateKey: '2026-11-09' },
    ];
    input.moneySavingsEntries = [
      { id: 's1', goalId: 'g1', kind: 'add', amount: 1500, dateKey: '2026-11-10' },
      { id: 's2', goalId: 'g1', kind: 'withdraw', amount: 250, dateKey: '2026-11-15' },
    ];

    const months = getAvailableReportMonths(input);
    expect(months.map((m) => m.monthKey)).toEqual(['2026-11']);

    const report = computeMonthlyReport('2026-11', input);
    expect(report.money).toEqual({
      hasData: true,
      spending: 2000,
      income: 5000,
      net: 3000,
      savedIntoGoals: 1250,
      topCategory: { category: 'Food', amount: 1200 },
      transactionCount: 3,
    });
  });

  it('excludes break focus sessions from monthly study totals and available report months', () => {
    const input = createBaseInput(new Date(2026, 10, 28, 12, 0, 0));
    input.focusSessions = [
      {
        id: 'sep-break-only',
        label: 'Long break',
        minutes: 30,
        dateKey: '2026-09-12',
        completedAt: '2026-09-12T10:00:00Z',
        type: 'break',
        status: 'completed',
      },
      {
        id: 'nov-work',
        label: 'Calculus',
        minutes: 120,
        dateKey: '2026-11-20',
        completedAt: '2026-11-20T10:00:00Z',
        type: 'work',
        status: 'completed',
      },
      {
        id: 'nov-break',
        label: 'Short break',
        minutes: 60,
        dateKey: '2026-11-20',
        completedAt: '2026-11-20T11:00:00Z',
        type: 'break',
        status: 'completed',
      },
    ];

    expect(getAvailableReportMonths(input).map((m) => m.monthKey)).toEqual(['2026-11']);
    const report = computeMonthlyReport('2026-11', input);
    expect(report.study.totalHours).toBe(2);
    expect(report.keyMetrics.find((m) => m.id === 'studyHours')?.value).toBe(2);
  });
});


