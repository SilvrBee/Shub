import { describe, expect, it } from 'vitest';
import { FocusSession } from '../../types/dashboard';
import {
  computeFocusRhythmInsights,
  computeFocusStreak,
  formatFocusSessionNote,
  parseFocusSessionNote,
} from '../focusAnalyticsUtils';

describe('focusAnalyticsUtils', () => {
  it('computes current and best consecutive focus streaks while ignoring breaks', () => {
    const sessions: FocusSession[] = [
      {
        id: 's1',
        label: 'Math',
        minutes: 25,
        dateKey: '2026-11-28',
        completedAt: '2026-11-28T09:00:00Z',
        type: 'work',
        status: 'completed',
      },
      {
        id: 's2',
        label: 'Rest',
        minutes: 10,
        dateKey: '2026-11-29',
        completedAt: '2026-11-29T09:30:00Z',
        type: 'break',
        status: 'completed',
      },
      {
        id: 's3',
        label: 'Physics',
        minutes: 45,
        dateKey: '2026-11-29',
        completedAt: '2026-11-29T11:00:00Z',
        type: 'work',
        status: 'completed',
      },
      {
        id: 's4',
        label: 'History gap',
        minutes: 30,
        dateKey: '2026-11-20',
        completedAt: '2026-11-20T10:00:00Z',
        type: 'work',
        status: 'completed',
      },
      {
        id: 's5',
        label: 'History gap 2',
        minutes: 30,
        dateKey: '2026-11-21',
        completedAt: '2026-11-21T10:00:00Z',
        type: 'work',
        status: 'completed',
      },
      {
        id: 's6',
        label: 'History gap 3',
        minutes: 30,
        dateKey: '2026-11-22',
        completedAt: '2026-11-22T10:00:00Z',
        type: 'work',
        status: 'completed',
      },
    ];

    // Today is 2026-11-30 with no sessions yet, yesterday (29) + day before (28) = 2d active streak
    const summary = computeFocusStreak(sessions, '2026-11-30');
    expect(summary.currentStreakDays).toBe(2);
    expect(summary.bestStreakDays).toBe(3);

    // If only breaks logged on a day, it does not extend streak
    const breakOnly = computeFocusStreak(
      [
        {
          id: 'b1',
          label: 'Short break',
          minutes: 5,
          dateKey: '2026-11-30',
          completedAt: '2026-11-30T10:00:00Z',
          type: 'break',
          status: 'completed',
        },
      ],
      '2026-11-30'
    );
    expect(breakOnly.currentStreakDays).toBe(0);
    expect(breakOnly.bestStreakDays).toBe(0);
  });

  it('derives rhythm insights, completion rate, 28-day heatmap, and peak window', () => {
    const sessions: FocusSession[] = [
      {
        id: 'w1',
        label: 'Morning reading',
        minutes: 50,
        dateKey: '2026-11-30',
        startedAt: '2026-11-30T09:00:00',
        completedAt: '2026-11-30T09:50:00',
        type: 'work',
        status: 'completed',
      },
      {
        id: 'w2',
        label: 'Partial sprint',
        minutes: 10,
        dateKey: '2026-11-30',
        startedAt: '2026-11-30T09:55:00',
        completedAt: '2026-11-30T10:05:00',
        type: 'work',
        status: 'cancelled',
      },
      {
        id: 'b1',
        label: 'Short break',
        minutes: 5,
        dateKey: '2026-11-30',
        completedAt: '2026-11-30T10:10:00',
        type: 'break',
        status: 'completed',
      },
    ];

    const insights = computeFocusRhythmInsights(sessions, '2026-11-30');
    expect(insights.todayMinutes).toBe(60);
    expect(insights.weeklyMinutes).toBe(60);
    expect(insights.completedCount).toBe(1);
    expect(insights.cancelledWorkCount).toBe(1);
    expect(insights.breakCount).toBe(1);
    expect(insights.averageBlockMinutes).toBe(50);
    expect(insights.completionRatePct).toBe(50);
    expect(insights.peakWindowLabel).toBe('8 AM–10 AM');
    expect(insights.weeklySeries).toHaveLength(7);
    expect(insights.heatmapDays).toHaveLength(28);
    expect(insights.heatmapDays[27].dateKey).toBe('2026-11-30');
    expect(insights.heatmapDays[27].level).toBe(4);
  });

  it('round-trips focus quality rating and drift count inside standard note string', () => {
    const formatted = formatFocusSessionNote('Solved 14 calculus problems', 4, 2);
    expect(formatted).toBe('[4/5 · 2 drift] Solved 14 calculus problems');

    const parsed = parseFocusSessionNote(formatted);
    expect(parsed.rating).toBe(4);
    expect(parsed.distractions).toBe(2);
    expect(parsed.text).toBe('Solved 14 calculus problems');

    const plain = parseFocusSessionNote('Plain reflection only');
    expect(plain.rating).toBeNull();
    expect(plain.distractions).toBeNull();
    expect(plain.text).toBe('Plain reflection only');
  });
});
