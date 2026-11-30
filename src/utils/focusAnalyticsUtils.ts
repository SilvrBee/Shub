import { formatDateKey } from '../data/initialData';
import { FocusSession } from '../types/dashboard';
import { isCompletedWorkSession, isFocusWorkSession } from './focusUtils';

export interface FocusStreakSummary {
  currentStreakDays: number;
  bestStreakDays: number;
}

export interface DailyFocusPoint {
  dateKey: string;
  label: string;
  completedMinutes: number;
  cancelledMinutes: number;
  totalMinutes: number;
}

export interface HeatmapDayPoint {
  dateKey: string;
  label: string;
  minutes: number;
  sessions: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface FocusRhythmInsights {
  todayMinutes: number;
  todaySessionsCount: number;
  weeklyMinutes: number;
  dailyAverageMinutes: number;
  completedCount: number;
  cancelledWorkCount: number;
  breakCount: number;
  averageBlockMinutes: number;
  completionRatePct: number;
  peakWindowLabel: string | null;
  weeklySeries: DailyFocusPoint[];
  heatmapDays: HeatmapDayPoint[];
  streak: FocusStreakSummary;
}

export interface ParsedSessionNote {
  rating: number | null;
  distractions: number | null;
  text: string;
}

function parseDateKeyLocal(dateKey: string): Date | null {
  const parts = dateKey.split('-').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  return new Date(y, m - 1, d);
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const base = parseDateKeyLocal(dateKey) ?? new Date();
  base.setDate(base.getDate() + deltaDays);
  return formatDateKey(base);
}

export function computeFocusStreak(
  sessions: ReadonlyArray<FocusSession>,
  todayKey: string
): FocusStreakSummary {
  const minutesByDay = new Map<string, number>();
  for (const s of sessions) {
    if (!isFocusWorkSession(s)) continue;
    const mins = Math.max(0, Math.round(s.minutes || 0));
    if (mins <= 0) continue;
    minutesByDay.set(s.dateKey, (minutesByDay.get(s.dateKey) ?? 0) + mins);
  }

  const activeDays = Array.from(minutesByDay.entries())
    .filter(([, mins]) => mins > 0)
    .map(([key]) => key)
    .sort();

  if (activeDays.length === 0) {
    return { currentStreakDays: 0, bestStreakDays: 0 };
  }

  // Current streak: count backwards from today if active today, else from yesterday
  const yesterdayKey = shiftDateKey(todayKey, -1);
  let cursor = minutesByDay.has(todayKey)
    ? todayKey
    : minutesByDay.has(yesterdayKey)
      ? yesterdayKey
      : null;

  let currentStreakDays = 0;
  while (cursor && minutesByDay.has(cursor)) {
    currentStreakDays += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  // Best historical streak
  let bestStreakDays = 0;
  let running = 0;
  let prevKey: string | null = null;
  for (const dayKey of activeDays) {
    if (prevKey && shiftDateKey(prevKey, 1) === dayKey) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > bestStreakDays) bestStreakDays = running;
    prevKey = dayKey;
  }

  return { currentStreakDays, bestStreakDays };
}

function formatHourWindow(hour24: number): string {
  const start = ((hour24 % 24) + 24) % 24;
  const end = (start + 2) % 24;
  const fmt = (h: number) => {
    const suffix = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12} ${suffix}`;
  };
  return `${fmt(start)}–${fmt(end)}`;
}

export function computeFocusRhythmInsights(
  sessions: ReadonlyArray<FocusSession>,
  todayKey: string
): FocusRhythmInsights {
  const workSessions = sessions.filter(isFocusWorkSession);
  const completedWork = workSessions.filter((s) => s.status !== 'cancelled');
  const cancelledWork = workSessions.filter((s) => s.status === 'cancelled');
  const breakCount = sessions.filter((s) => s.type === 'break').length;

  const byDayCompleted = new Map<string, number>();
  const byDayCancelled = new Map<string, number>();
  const countByDay = new Map<string, number>();
  const hourBuckets = new Array<number>(12).fill(0); // 2-hour buckets: 0..11

  for (const s of workSessions) {
    const mins = Math.max(0, Math.round(s.minutes || 0));
    if (s.status === 'cancelled') {
      byDayCancelled.set(s.dateKey, (byDayCancelled.get(s.dateKey) ?? 0) + mins);
    } else {
      byDayCompleted.set(s.dateKey, (byDayCompleted.get(s.dateKey) ?? 0) + mins);
    }
    countByDay.set(s.dateKey, (countByDay.get(s.dateKey) ?? 0) + 1);

    const stamp = s.startedAt || s.completedAt;
    if (stamp) {
      const dt = new Date(stamp);
      if (!Number.isNaN(dt.getTime())) {
        const bucketIdx = Math.floor(dt.getHours() / 2);
        hourBuckets[bucketIdx] += mins;
      }
    }
  }

  const todayCompleted = byDayCompleted.get(todayKey) ?? 0;
  const todayCancelled = byDayCancelled.get(todayKey) ?? 0;
  const todayMinutes = todayCompleted + todayCancelled;
  const todaySessionsCount = countByDay.get(todayKey) ?? 0;

  const weeklySeries: DailyFocusPoint[] = [];
  for (let offset = -6; offset <= 0; offset++) {
    const dateKey = shiftDateKey(todayKey, offset);
    const dt = parseDateKeyLocal(dateKey) ?? new Date();
    const label = dt.toLocaleDateString('en-US', { weekday: 'short' });
    const completedMinutes = byDayCompleted.get(dateKey) ?? 0;
    const cancelledMinutes = byDayCancelled.get(dateKey) ?? 0;
    weeklySeries.push({
      dateKey,
      label,
      completedMinutes,
      cancelledMinutes,
      totalMinutes: completedMinutes + cancelledMinutes,
    });
  }

  const weeklyMinutes = weeklySeries.reduce((sum, d) => sum + d.totalMinutes, 0);
  const dailyAverageMinutes = Math.round(weeklyMinutes / 7);

  const heatmapRaw: Array<{ dateKey: string; label: string; minutes: number; sessions: number }> = [];
  let maxHeat = 0;
  for (let offset = -27; offset <= 0; offset++) {
    const dateKey = shiftDateKey(todayKey, offset);
    const dt = parseDateKeyLocal(dateKey) ?? new Date();
    const label = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const minutes = (byDayCompleted.get(dateKey) ?? 0) + (byDayCancelled.get(dateKey) ?? 0);
    const daySessions = countByDay.get(dateKey) ?? 0;
    if (minutes > maxHeat) maxHeat = minutes;
    heatmapRaw.push({ dateKey, label, minutes, sessions: daySessions });
  }

  const scaleCap = Math.max(60, maxHeat);
  const heatmapDays: HeatmapDayPoint[] = heatmapRaw.map((d) => {
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (d.minutes > 0) {
      const ratio = d.minutes / scaleCap;
      if (ratio >= 0.75) level = 4;
      else if (ratio >= 0.5) level = 3;
      else if (ratio >= 0.25) level = 2;
      else level = 1;
    }
    return { ...d, level };
  });

  const totalCompletedMinutes = completedWork.reduce(
    (sum, s) => sum + Math.max(0, Math.round(s.minutes || 0)),
    0
  );
  const averageBlockMinutes =
    completedWork.length > 0 ? Math.round(totalCompletedMinutes / completedWork.length) : 0;

  const totalWorkAttempts = completedWork.length + cancelledWork.length;
  const completionRatePct =
    totalWorkAttempts > 0 ? Math.round((completedWork.length / totalWorkAttempts) * 100) : 100;

  let bestBucketIdx = -1;
  let bestBucketMins = 0;
  for (let i = 0; i < hourBuckets.length; i++) {
    if (hourBuckets[i] > bestBucketMins) {
      bestBucketMins = hourBuckets[i];
      bestBucketIdx = i;
    }
  }
  const peakWindowLabel =
    bestBucketIdx >= 0 && bestBucketMins > 0 ? formatHourWindow(bestBucketIdx * 2) : null;

  return {
    todayMinutes,
    todaySessionsCount,
    weeklyMinutes,
    dailyAverageMinutes,
    completedCount: workSessions.filter(isCompletedWorkSession).length,
    cancelledWorkCount: cancelledWork.length,
    breakCount,
    averageBlockMinutes,
    completionRatePct,
    peakWindowLabel,
    weeklySeries,
    heatmapDays,
    streak: computeFocusStreak(sessions, todayKey),
  };
}

const NOTE_META_REGEX = /^\[([^\]]+)\]\s*(.*)$/;

export function parseFocusSessionNote(rawNote?: string): ParsedSessionNote {
  if (!rawNote) {
    return { rating: null, distractions: null, text: '' };
  }
  const trimmed = rawNote.trim();
  const match = trimmed.match(NOTE_META_REGEX);
  if (!match) {
    return { rating: null, distractions: null, text: trimmed };
  }

  const metaChunk = match[1];
  const rest = match[2].trim();
  let rating: number | null = null;
  let distractions: number | null = null;

  const ratingMatch = metaChunk.match(/(?:^|[·,\s])([1-5])\/5(?=$|[·,\s])/);
  if (ratingMatch) {
    rating = Number.parseInt(ratingMatch[1], 10);
  }
  const driftMatch = metaChunk.match(/(\d+)\s*drift/);
  if (driftMatch) {
    distractions = Number.parseInt(driftMatch[1], 10);
  }

  if (rating === null && distractions === null) {
    return { rating: null, distractions: null, text: trimmed };
  }

  return { rating, distractions, text: rest };
}

export function formatFocusSessionNote(
  text: string,
  rating: number | null,
  distractions: number | null
): string {
  const parts: string[] = [];
  if (rating !== null && rating >= 1 && rating <= 5) {
    parts.push(`${Math.round(rating)}/5`);
  }
  if (distractions !== null && distractions > 0) {
    parts.push(`${Math.round(distractions)} drift`);
  }
  const cleanText = text.trim();
  if (parts.length === 0) return cleanText.slice(0, 1000);
  const prefix = `[${parts.join(' · ')}]`;
  return (cleanText ? `${prefix} ${cleanText}` : prefix).slice(0, 1000);
}
