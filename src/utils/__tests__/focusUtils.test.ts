import { describe, expect, it } from 'vitest';
import {
  ActiveFocusSession,
  DEFAULT_FOCUS_SETTINGS,
  FocusSession,
} from '../../types/dashboard';
import {
  buildCompletedFocusSession,
  computeTimerSnapshot,
  defaultLabelForPhase,
  evaluateGiveUp,
  formatFocusTabTitle,
  formatTimerClock,
  getCompletedFocusCount,
  getFocusTotalMinutes,
  getPhaseDurationMinutes,
  isCompletedWorkSession,
  isFocusWorkSession,
  resolveNextPomodoroPhase,
  sanitizeActiveFocusSession,
  sanitizeFocusSessionOptionalFields,
  validateFocusSettings,
} from '../focusUtils';

describe('focusUtils — session classification & totals', () => {
  const sessions: FocusSession[] = [
    // Legacy session without type/status -> counts as completed work
    { id: 'legacy-1', label: 'Algorithms', minutes: 45, dateKey: '2026-11-27', completedAt: '' },
    // Explicit completed work
    {
      id: 'work-1',
      label: 'Physics',
      minutes: 25,
      dateKey: '2026-11-27',
      completedAt: '',
      type: 'work',
      status: 'completed',
      mode: 'pomodoro',
    },
    // Cancelled work (>60s give-up) -> counts in total minutes, NOT completed count
    {
      id: 'cancelled-work',
      label: 'Chemistry',
      minutes: 12,
      dateKey: '2026-11-27',
      completedAt: '',
      type: 'work',
      status: 'cancelled',
      mode: 'custom',
    },
    // Break sessions -> NEVER count in total minutes or completed count
    {
      id: 'short-break-1',
      label: 'Short break',
      minutes: 5,
      dateKey: '2026-11-27',
      completedAt: '',
      type: 'break',
      status: 'completed',
      mode: 'pomodoro',
    },
    {
      id: 'long-break-1',
      label: 'Long break',
      minutes: 15,
      dateKey: '2026-11-27',
      completedAt: '',
      type: 'break',
      status: 'cancelled',
      mode: 'pomodoro',
    },
  ];

  it('excludes break sessions from work totals and completed counts while counting cancelled work minutes', () => {
    expect(isFocusWorkSession(sessions[0])).toBe(true);
    expect(isFocusWorkSession(sessions[3])).toBe(false);
    expect(isCompletedWorkSession(sessions[0])).toBe(true);
    expect(isCompletedWorkSession(sessions[2])).toBe(false);
    expect(isCompletedWorkSession(sessions[3])).toBe(false);

    expect(getFocusTotalMinutes(sessions)).toBe(45 + 25 + 12);
    expect(getCompletedFocusCount(sessions)).toBe(2);
  });
});

describe('focusUtils — timestamp snapshot, catch-up & give up', () => {
  it('computes countdown remaining time, progress, and offline expiry from timestamps', () => {
    const startMs = new Date(2026, 10, 27, 10, 0, 0).getTime();
    const active: ActiveFocusSession = {
      id: 'run-1',
      mode: 'pomodoro',
      phase: 'work',
      startTimestampMs: startMs,
      targetDurationSeconds: 25 * 60,
      intention: 'Linear algebra',
    };

    const mid = computeTimerSnapshot(active, startMs + 10 * 60 * 1000);
    expect(mid.elapsedSeconds).toBe(600);
    expect(mid.remainingSeconds).toBe(900);
    expect(mid.progress).toBeCloseTo(0.4, 5);
    expect(mid.isExpired).toBe(false);
    expect(mid.endTimestampMs).toBe(startMs + 25 * 60 * 1000);

    // Tab closed past end time -> isExpired = true
    const pastEnd = computeTimerSnapshot(active, startMs + 40 * 60 * 1000);
    expect(pastEnd.remainingSeconds).toBe(0);
    expect(pastEnd.progress).toBe(1);
    expect(pastEnd.isExpired).toBe(true);
  });

  it('never expires stopwatch sessions and computes elapsed time cleanly', () => {
    const startMs = new Date(2026, 10, 27, 10, 0, 0).getTime();
    const stopwatch: ActiveFocusSession = {
      id: 'sw-1',
      mode: 'stopwatch',
      phase: 'work',
      startTimestampMs: startMs,
      targetDurationSeconds: null,
      intention: 'Open reading',
    };

    const snap = computeTimerSnapshot(stopwatch, startMs + 3725 * 1000);
    expect(snap.elapsedSeconds).toBe(3725);
    expect(snap.remainingSeconds).toBeNull();
    expect(snap.isExpired).toBe(false);
    expect(snap.endTimestampMs).toBeNull();
    expect(formatTimerClock(snap.elapsedSeconds)).toBe('01:02:05');
  });

  it('logs nothing when given up in the first 60 seconds, and logs cancelled after 60 seconds', () => {
    const startMs = new Date(2026, 10, 27, 14, 0, 0).getTime();
    const activeWork: ActiveFocusSession = {
      id: 'giveup-1',
      mode: 'custom',
      phase: 'work',
      startTimestampMs: startMs,
      targetDurationSeconds: 45 * 60,
      intention: 'Mock exam',
    };

    const tooEarly = evaluateGiveUp(activeWork, startMs + 59 * 1000);
    expect(tooEarly.shouldLog).toBe(false);
    expect(tooEarly.elapsedSeconds).toBe(59);

    const atBoundary = evaluateGiveUp(activeWork, startMs + 60 * 1000);
    expect(atBoundary.shouldLog).toBe(true);
    if (atBoundary.shouldLog) {
      expect(atBoundary.session.status).toBe('cancelled');
      expect(atBoundary.session.type).toBe('work');
      expect(atBoundary.session.minutes).toBe(1);
      expect(atBoundary.session.plannedMinutes).toBe(45);
      expect(atBoundary.session.label).toBe('Mock exam');
      expect(atBoundary.session.dateKey).toBe('2026-11-27');
    }

    const activeBreak: ActiveFocusSession = {
      id: 'giveup-break',
      mode: 'pomodoro',
      phase: 'short-break',
      startTimestampMs: startMs,
      targetDurationSeconds: 5 * 60,
      intention: '',
    };
    const cancelledBreak = evaluateGiveUp(activeBreak, startMs + 185 * 1000);
    expect(cancelledBreak.shouldLog).toBe(true);
    if (cancelledBreak.shouldLog) {
      expect(cancelledBreak.session.status).toBe('cancelled');
      expect(cancelledBreak.session.type).toBe('break');
      expect(cancelledBreak.session.minutes).toBe(3);
    }
  });

  it('builds completed sessions for stopwatch and countdown breaks cleanly', () => {
    const startMs = new Date(2026, 10, 27, 15, 0, 0).getTime();
    const sw: ActiveFocusSession = {
      id: 'sw-done',
      mode: 'stopwatch',
      phase: 'work',
      startTimestampMs: startMs,
      targetDurationSeconds: null,
      intention: '',
    };
    const swDone = buildCompletedFocusSession(sw, startMs + 27 * 60 * 1000 + 40 * 1000);
    expect(swDone.status).toBe('completed');
    expect(swDone.type).toBe('work');
    expect(swDone.mode).toBe('stopwatch');
    expect(swDone.minutes).toBe(28);
    expect(swDone.plannedMinutes).toBeUndefined();
    expect(swDone.label).toBe(defaultLabelForPhase('stopwatch', 'work'));

    const brk: ActiveFocusSession = {
      id: 'brk-done',
      mode: 'pomodoro',
      phase: 'long-break',
      startTimestampMs: startMs,
      targetDurationSeconds: 15 * 60,
      intention: 'Walk around',
    };
    const brkDone = buildCompletedFocusSession(brk, startMs + 15 * 60 * 1000);
    expect(brkDone.type).toBe('break');
    expect(brkDone.status).toBe('completed');
    expect(brkDone.minutes).toBe(15);
    expect(brkDone.plannedMinutes).toBe(15);
  });
});

describe('focusUtils — Pomodoro cycling, tab title & settings validation', () => {
  it('cycles work -> short-break and triggers long-break every N work sessions', () => {
    expect(resolveNextPomodoroPhase('work', 1, 4)).toBe('short-break');
    expect(resolveNextPomodoroPhase('work', 2, 4)).toBe('short-break');
    expect(resolveNextPomodoroPhase('work', 3, 4)).toBe('short-break');
    expect(resolveNextPomodoroPhase('work', 4, 4)).toBe('long-break');
    expect(resolveNextPomodoroPhase('work', 8, 4)).toBe('long-break');
    expect(resolveNextPomodoroPhase('short-break', 2, 4)).toBe('work');
    expect(resolveNextPomodoroPhase('long-break', 4, 4)).toBe('work');
  });

  it('formats live browser tab title for countdown, stopwatch, breaks, and idle reminders', () => {
    const base = 'Cadence — Personal Productivity & Rhythm';
    expect(formatFocusTabTitle(null, 0, 0, base)).toBe(base);
    expect(formatFocusTabTitle(null, 0, 2, base)).toBe(`(2) ${base}`);

    const startMs = 1_795_000_000_000;
    const countdown: ActiveFocusSession = {
      id: 't1',
      mode: 'pomodoro',
      phase: 'work',
      startTimestampMs: startMs,
      targetDurationSeconds: 1500,
      intention: 'Organic Chem',
    };
    expect(formatFocusTabTitle(countdown, startMs + 300_000, 1, base)).toBe(
      '(1) 20:00 · Organic Chem — Cadence'
    );

    const brk: ActiveFocusSession = {
      id: 't2',
      mode: 'pomodoro',
      phase: 'short-break',
      startTimestampMs: startMs,
      targetDurationSeconds: 300,
      intention: '',
    };
    expect(formatFocusTabTitle(brk, startMs + 60_000, 0, base)).toBe(
      '04:00 · Short break — Cadence'
    );

    const sw: ActiveFocusSession = {
      id: 't3',
      mode: 'stopwatch',
      phase: 'work',
      startTimestampMs: startMs,
      targetDurationSeconds: null,
      intention: '',
    };
    expect(formatFocusTabTitle(sw, startMs + 125_000, 0, base)).toBe(
      '02:05 ↑ · Focus — Cadence'
    );

    // Combined activeView label + running timer + unread reminders
    expect(formatFocusTabTitle(null, 0, 0, base, 'Planner')).toBe('Planner · Cadence');
    expect(formatFocusTabTitle(null, 0, 3, base, 'Tasks')).toBe('(3) Tasks · Cadence');
    expect(formatFocusTabTitle(countdown, startMs + 300_000, 1, base, 'Planner')).toBe(
      '(1) 20:00 · Organic Chem · Planner · Cadence'
    );
    expect(formatFocusTabTitle(brk, startMs + 60_000, 0, base, 'Home')).toBe(
      '04:00 · Short break · Home · Cadence'
    );
    expect(formatFocusTabTitle(sw, startMs + 125_000, 0, base, 'Focus')).toBe(
      '02:05 ↑ · Focus · Cadence'
    );
  });

  it('validates and clamps focus settings and active session payloads safely', () => {
    const validated = validateFocusSettings({
      pomodoroWorkMinutes: 999,
      pomodoroShortBreakMinutes: -5,
      pomodoroLongBreakMinutes: 20,
      pomodoroLongBreakInterval: 1,
      pomodoroAutoStartNext: true,
      customMinutes: 500,
      chimeVolume: 2.5,
      pomodoroCompletedInCycle: -2,
      activeSession: {
        id: 'bad id with spaces',
        mode: 'pomodoro',
        phase: 'work',
        startTimestampMs: Date.now(),
        targetDurationSeconds: 1500,
        intention: 'x',
      },
    });

    expect(validated.pomodoroWorkMinutes).toBe(180);
    expect(validated.pomodoroShortBreakMinutes).toBe(1);
    expect(validated.pomodoroLongBreakMinutes).toBe(20);
    expect(validated.pomodoroLongBreakInterval).toBe(2);
    expect(validated.pomodoroAutoStartNext).toBe(true);
    expect(validated.customMinutes).toBe(240);
    expect(validated.chimeVolume).toBe(1);
    expect(validated.pomodoroCompletedInCycle).toBe(0);
    expect(validated.activeSession).toBeNull();

    const validActive = sanitizeActiveFocusSession({
      id: 'sess-123',
      mode: 'just-5',
      phase: 'work',
      startTimestampMs: 1_795_000_000_000,
      targetDurationSeconds: 300,
      intention: 'Start essay',
      extendSessionId: 'orig-1',
      extendBaseMinutes: 25,
    });
    expect(validActive).toEqual({
      id: 'sess-123',
      mode: 'just-5',
      phase: 'work',
      startTimestampMs: 1_795_000_000_000,
      targetDurationSeconds: 300,
      intention: 'Start essay',
      extendSessionId: 'orig-1',
      extendBaseMinutes: 25,
    });

    expect(getPhaseDurationMinutes('just-5', 'work', DEFAULT_FOCUS_SETTINGS)).toBe(5);
    expect(getPhaseDurationMinutes('custom', 'work', { ...DEFAULT_FOCUS_SETTINGS, customMinutes: 50 })).toBe(50);

    expect(
      sanitizeFocusSessionOptionalFields({
        type: 'invalid',
        status: 'completed',
        mode: 'pomodoro',
        plannedMinutes: 25,
        note: '  Good session  ',
      })
    ).toEqual({
      status: 'completed',
      mode: 'pomodoro',
      plannedMinutes: 25,
      note: 'Good session',
    });
  });

  it('computes focus streaks, mode breakdowns, peak window, and recent intentions accurately', async () => {
    const { computeFocusInsights, computeFocusStreak } = await import('../focusUtils');
    const sample: FocusSession[] = [
      {
        id: 's1',
        label: 'Systems design',
        minutes: 50,
        dateKey: '2026-11-30',
        completedAt: '2026-11-30T09:30:00',
        type: 'work',
        status: 'completed',
        mode: 'custom',
      },
      {
        id: 's2',
        label: 'Short break',
        minutes: 5,
        dateKey: '2026-11-30',
        completedAt: '2026-11-30T09:35:00',
        type: 'break',
        status: 'completed',
        mode: 'pomodoro',
      },
      {
        id: 's3',
        label: 'Algorithms drill',
        minutes: 25,
        dateKey: '2026-11-29',
        completedAt: '2026-11-29T10:15:00',
        type: 'work',
        status: 'completed',
        mode: 'pomodoro',
      },
      {
        id: 's4',
        label: 'Drafting notes',
        minutes: 15,
        dateKey: '2026-11-28',
        completedAt: '2026-11-28T20:00:00',
        type: 'work',
        status: 'cancelled',
        mode: 'stopwatch',
      },
    ];

    expect(computeFocusStreak(sample, '2026-11-30')).toBe(2);
    const insights = computeFocusInsights(sample, '2026-11-30');
    expect(insights.streakDays).toBe(2);
    expect(insights.avgSessionMinutes).toBe(38);
    expect(insights.longestSessionMinutes).toBe(50);
    expect(insights.completionRatePct).toBe(67);
    expect(insights.peakWindowLabel).toBe('Morning · 05–12');
    expect(insights.recentIntentions).toEqual(['Systems design', 'Algorithms drill', 'Drafting notes']);
    expect(insights.todaySessions.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(insights.modeBreakdown[0].mode).toBe('custom');
  });
});

