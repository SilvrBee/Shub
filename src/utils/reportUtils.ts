import { formatDateKey, getCurrentWeekDateKeys } from '../data/initialData';
import {
  AreaSettings,
  BodyLogEntry,
  ChapterItem,
  FocusSession,
  HabitItem,
  JournalDayStat,
  LIFE_AREA_IDS,
  LifeAreaId,
  MoneySavingsEntry,
  MoneyTransaction,
  MoodRatingRecord,
  TaskItem,
} from '../types/dashboard';
import {
  LIFE_AREA_META,
  normalizeMoodRating,
  resolveCategoryToArea,
} from './lifeUtils';
import { isFocusWorkSession } from './focusUtils';
import { computeMonthlyMoneyReportStats } from './moneyUtils';
import { normalizeDateKey, parseDateKeyLocal } from './taskUtils';

export interface ReportDataInput {
  tasks: TaskItem[];
  habits: HabitItem[];
  focusSessions: FocusSession[];
  moodRatings: MoodRatingRecord[];
  bodyLogs: BodyLogEntry[];
  journalStats: JournalDayStat[];
  chapters: ChapterItem[];
  areaSettings: AreaSettings;
  moneyTransactions?: MoneyTransaction[];
  moneySavingsEntries?: MoneySavingsEntry[];
  now?: Date;
}

export interface MonthlyReportListItem {
  monthKey: string; // YYYY-MM
  label: string; // e.g. "November 2026"
  shortLabel: string; // e.g. "Nov 2026"
  isInProgress: boolean;
}

export type KeyMetricDeltaStatus = 'compared' | 'first-month' | 'no-data';

export interface MonthlyKeyMetric {
  id:
    | 'studyHours'
    | 'tasksCompleted'
    | 'habitCompletion'
    | 'averageMood'
    | 'stepsTotal'
    | 'walkMinutesTotal'
    | 'journalEntries'
    | 'wordsWritten';
  label: string;
  value: number | null;
  formattedValue: string;
  deltaStatus: KeyMetricDeltaStatus;
  deltaPercent: number | null;
  deltaDirection: 'up' | 'down' | 'flat' | null;
}

export interface MonthlyMoodCalendarCell {
  dayOfMonth: number;
  dateKey: string;
  rating: number | null;
  status: 'past' | 'today' | 'future';
}

export interface MonthlyStudyDayBar {
  dayOfMonth: number;
  dateKey: string;
  minutes: number;
  hours: number;
}

export interface MonthlyAreaPulseBar {
  id: LifeAreaId;
  label: string;
  colorVar: string;
  textColorVar: string;
  score: number | null;
  hasData: boolean;
  summaryLabel: string;
}

export interface MonthlyReportHighlight {
  id: string;
  label: string;
}

export interface MonthlyReport {
  monthKey: string;
  monthLabel: string;
  shortMonthLabel: string;
  year: number;
  monthNumber: number; // 1..12
  daysInMonth: number;
  daysSoFar: number;
  isInProgress: boolean;
  activeChapter: ChapterItem | null;
  overlappingChapters: ChapterItem[];
  keyMetrics: MonthlyKeyMetric[];
  moodCalendar: {
    leadingEmptyDays: number; // Mon=0 .. Sun=6
    cells: MonthlyMoodCalendarCell[];
    ratedDays: number;
    averageMood: number | null;
    bestDay: { dateKey: string; rating: number } | null;
  };
  study: {
    hasData: boolean;
    totalHours: number;
    totalMinutes: number;
    activeDays: number;
    dailyBars: MonthlyStudyDayBar[];
    maxHours: number;
    bestDay: { dateKey: string; minutes: number; hours: number } | null;
  };
  journal: {
    hasData: boolean;
    entriesWritten: number;
    daysSoFar: number;
    totalWords: number;
    longestStreak: number;
    mostWordsDay: { dateKey: string; words: number } | null;
  };
  body: {
    hasData: boolean;
    loggedDays: number;
    daysSoFar: number;
    totalSteps: number;
    totalWalkMinutes: number;
    longestWalkStreak: number;
    bestStepsDay: { dateKey: string; steps: number } | null;
  };
  money: {
    hasData: boolean;
    spending: number;
    income: number;
    net: number;
    savedIntoGoals: number;
    topCategory: { category: string; amount: number } | null;
    transactionCount: number;
  };
  highlights: MonthlyReportHighlight[];
  areaPulses: MonthlyAreaPulseBar[];
}

export interface LastMonthShortcutInfo {
  monthKey: string;
  monthLabel: string;
  summaryLine: string;
}

export function getMonthKeyFromDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const dt = new Date(y, m - 2, 1);
  return getMonthKeyFromDate(dt);
}

export function formatMonthTitle(monthKey: string, style: 'long' | 'short' = 'long'): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-US', {
    month: style === 'long' ? 'long' : 'short',
    year: 'numeric',
  });
}

export function formatShortMonthDay(dateKey: string): string {
  const dt = parseDateKeyLocal(dateKey);
  if (!dt) return dateKey;
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function getMonthBounds(monthKey: string): {
  year: number;
  monthNumber: number;
  daysInMonth: number;
  startKey: string;
  endKey: string;
} {
  const [year, monthNumber] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const startKey = `${monthKey}-01`;
  const endKey = `${monthKey}-${String(daysInMonth).padStart(2, '0')}`;
  return { year, monthNumber, daysInMonth, startKey, endKey };
}

function getHabitCompletedDates(habit: HabitItem, now: Date): Set<string> {
  const weekKeys = getCurrentWeekDateKeys(now);
  const dateSet = new Set<string>(habit.completedDates ?? []);
  weekKeys.forEach((dk, idx) => {
    if (habit.completedDays[idx]) {
      dateSet.add(dk);
    } else {
      dateSet.delete(dk);
    }
  });
  return dateSet;
}

function resolveTaskMonthDate(task: TaskItem): string | null {
  const planned = normalizeDateKey(task.dueDate) ?? normalizeDateKey(task.deadlineDate);
  if (planned) return planned;
  if (task.completed && typeof task.createdAt === 'string') {
    return normalizeDateKey(task.createdAt.slice(0, 10)) ?? null;
  }
  return null;
}

function computeMonthlyLongestRun(dateKeys: string[]): number {
  if (dateKeys.length === 0) return 0;
  const epochs = Array.from(
    new Set(
      dateKeys
        .map((dk) => {
          const parts = dk.split('-').map(Number);
          if (parts.length !== 3) return 0;
          return Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / (24 * 60 * 60 * 1000));
        })
        .filter((e) => e > 0)
    )
  ).sort((a, b) => a - b);

  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const ep of epochs) {
    if (prev !== null && ep === prev + 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prev = ep;
  }
  return best;
}

interface RawMonthSnapshot {
  studyMinutes: number | null;
  tasksCompleted: number | null;
  tasksPlanned: number;
  habitCompletionPct: number | null;
  averageMood: number | null;
  stepsTotal: number | null;
  walkMinutesTotal: number | null;
  journalEntries: number | null;
  wordsWritten: number | null;
}

function computeRawMonthSnapshot(
  monthKey: string,
  input: ReportDataInput,
  now: Date
): RawMonthSnapshot {
  const todayKey = formatDateKey(now);
  const currentMonthKey = getMonthKeyFromDate(now);
  const { daysInMonth } = getMonthBounds(monthKey);
  const daysSoFar =
    monthKey === currentMonthKey
      ? Math.max(1, now.getDate())
      : monthKey < currentMonthKey
        ? daysInMonth
        : 0;

  // Focus (breaks excluded)
  const monthSessions = input.focusSessions.filter(
    (s) => isFocusWorkSession(s) && s.dateKey.slice(0, 7) === monthKey && s.minutes > 0
  );
  const focusMins = monthSessions.reduce((sum, s) => sum + Math.round(s.minutes), 0);

  // Tasks
  const monthTasks = input.tasks.filter((t) => {
    const dk = resolveTaskMonthDate(t);
    return Boolean(dk && dk.slice(0, 7) === monthKey);
  });
  const tasksCompletedCount = monthTasks.filter((t) => t.completed).length;

  // Habits
  let habitChecks = 0;
  let habitExpected = 0;
  for (const habit of input.habits) {
    const completedSet = getHabitCompletedDates(habit, now);
    for (const dk of completedSet) {
      if (dk.slice(0, 7) === monthKey && dk <= todayKey) {
        habitChecks += 1;
      }
    }
    if (daysSoFar > 0 && habit.targetDaysPerWeek > 0) {
      habitExpected += habit.targetDaysPerWeek * (daysSoFar / 7);
    }
  }
  const habitCompletionPct =
    habitChecks > 0 && habitExpected > 0
      ? Math.min(100, Math.round((habitChecks / habitExpected) * 100))
      : null;

  // Mood
  const monthMoods = input.moodRatings.filter(
    (m) => m.dateKey.slice(0, 7) === monthKey && m.dateKey <= todayKey
  );
  const averageMood =
    monthMoods.length > 0
      ? Math.round(
          (monthMoods.reduce((s, m) => s + normalizeMoodRating(m.rating), 0) /
            monthMoods.length) *
            10
        ) / 10
      : null;

  // Body
  const monthBody = input.bodyLogs.filter(
    (b) => b.dateKey.slice(0, 7) === monthKey && b.dateKey <= todayKey
  );
  let stepsSum = 0;
  let hasSteps = false;
  let walkSum = 0;
  let hasWalk = false;
  for (const b of monthBody) {
    if (typeof b.steps === 'number' && b.steps > 0) {
      stepsSum += Math.round(b.steps);
      hasSteps = true;
    }
    if (typeof b.walkMinutes === 'number' && b.walkMinutes > 0) {
      walkSum += Math.round(b.walkMinutes);
      hasWalk = true;
    }
  }

  // Journal
  const monthJournal = input.journalStats.filter(
    (j) => j.dateKey.slice(0, 7) === monthKey && j.words > 0 && j.dateKey <= todayKey
  );
  const wordsSum = monthJournal.reduce((sum, j) => sum + j.words, 0);

  return {
    studyMinutes: focusMins > 0 ? focusMins : null,
    tasksCompleted: monthTasks.length > 0 ? tasksCompletedCount : null,
    tasksPlanned: monthTasks.length,
    habitCompletionPct,
    averageMood,
    stepsTotal: hasSteps ? stepsSum : null,
    walkMinutesTotal: hasWalk ? walkSum : null,
    journalEntries: monthJournal.length > 0 ? monthJournal.length : null,
    wordsWritten: monthJournal.length > 0 ? wordsSum : null,
  };
}

function buildKeyMetric(
  id: MonthlyKeyMetric['id'],
  label: string,
  currValue: number | null,
  prevValue: number | null,
  formatFn: (val: number) => string
): MonthlyKeyMetric {
  if (currValue === null) {
    return {
      id,
      label,
      value: null,
      formattedValue: 'No data',
      deltaStatus: 'no-data',
      deltaPercent: null,
      deltaDirection: null,
    };
  }

  if (prevValue === null || prevValue <= 0) {
    return {
      id,
      label,
      value: currValue,
      formattedValue: formatFn(currValue),
      deltaStatus: 'first-month',
      deltaPercent: null,
      deltaDirection: null,
    };
  }

  const pct = Math.round(((currValue - prevValue) / prevValue) * 100);
  return {
    id,
    label,
    value: currValue,
    formattedValue: formatFn(currValue),
    deltaStatus: 'compared',
    deltaPercent: pct,
    deltaDirection: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
  };
}

export function getAvailableReportMonths(input: ReportDataInput): MonthlyReportListItem[] {
  const now = input.now ?? new Date();
  const todayKey = formatDateKey(now);
  const currentMonthKey = getMonthKeyFromDate(now);
  const monthSet = new Set<string>();

  for (const s of input.focusSessions) {
    if (isFocusWorkSession(s) && s.minutes > 0 && s.dateKey && s.dateKey <= todayKey) {
      monthSet.add(s.dateKey.slice(0, 7));
    }
  }
  for (const t of input.tasks) {
    const dk = resolveTaskMonthDate(t);
    if (dk && dk.slice(0, 7) <= currentMonthKey) {
      monthSet.add(dk.slice(0, 7));
    }
  }
  for (const h of input.habits) {
    const dates = getHabitCompletedDates(h, now);
    for (const dk of dates) {
      if (dk <= todayKey) {
        monthSet.add(dk.slice(0, 7));
      }
    }
  }
  for (const m of input.moodRatings) {
    if (m.dateKey && m.dateKey <= todayKey) {
      monthSet.add(m.dateKey.slice(0, 7));
    }
  }
  for (const b of input.bodyLogs) {
    if (b.dateKey && b.dateKey <= todayKey) {
      const hasAny =
        b.steps !== undefined ||
        b.walkMinutes !== undefined ||
        b.sleepHours !== undefined ||
        b.weight !== undefined ||
        b.waterGlasses !== undefined;
      if (hasAny) {
        monthSet.add(b.dateKey.slice(0, 7));
      }
    }
  }
  for (const j of input.journalStats) {
    if (j.words > 0 && j.dateKey && j.dateKey <= todayKey) {
      monthSet.add(j.dateKey.slice(0, 7));
    }
  }
  for (const tx of input.moneyTransactions ?? []) {
    if (tx.dateKey && tx.dateKey <= todayKey) {
      monthSet.add(tx.dateKey.slice(0, 7));
    }
  }
  for (const se of input.moneySavingsEntries ?? []) {
    if (se.dateKey && se.dateKey <= todayKey) {
      monthSet.add(se.dateKey.slice(0, 7));
    }
  }

  return Array.from(monthSet)
    .filter((mk) => /^\d{4}-\d{2}$/.test(mk) && mk <= currentMonthKey)
    .sort((a, b) => b.localeCompare(a))
    .map((monthKey) => ({
      monthKey,
      label: formatMonthTitle(monthKey, 'long'),
      shortLabel: formatMonthTitle(monthKey, 'short'),
      isInProgress: monthKey === currentMonthKey,
    }));
}

export function computeMonthlyReport(
  monthKey: string,
  input: ReportDataInput
): MonthlyReport {
  const now = input.now ?? new Date();
  const todayKey = formatDateKey(now);
  const currentMonthKey = getMonthKeyFromDate(now);
  const { year, monthNumber, daysInMonth, startKey, endKey } = getMonthBounds(monthKey);
  const isInProgress = monthKey === currentMonthKey;
  const daysSoFar = isInProgress
    ? Math.max(1, now.getDate())
    : monthKey < currentMonthKey
      ? daysInMonth
      : 0;

  // Chapters active during this month (picked by greatest day overlap)
  const monthStartMs = Date.UTC(year, monthNumber - 1, 1);
  const monthEndMs = Date.UTC(year, monthNumber - 1, daysInMonth);
  const overlappingWithDays = input.chapters
    .map((ch) => {
      const s = parseDateKeyLocal(ch.startDate);
      const e = parseDateKeyLocal(ch.endDate);
      if (!s || !e) return null;
      const sMs = Date.UTC(s.getFullYear(), s.getMonth(), s.getDate());
      const eMs = Date.UTC(e.getFullYear(), e.getMonth(), e.getDate());
      if (eMs < monthStartMs || sMs > monthEndMs) return null;
      const overlap =
        Math.floor((Math.min(eMs, monthEndMs) - Math.max(sMs, monthStartMs)) / (24 * 60 * 60 * 1000)) + 1;
      return { chapter: ch, overlap };
    })
    .filter((x): x is { chapter: ChapterItem; overlap: number } => Boolean(x))
    .sort((a, b) => b.overlap - a.overlap);

  const overlappingChapters = overlappingWithDays.map((x) => x.chapter);
  const activeChapter = overlappingChapters[0] ?? null;

  const currSnap = computeRawMonthSnapshot(monthKey, input, now);
  const prevMonthKey = getPreviousMonthKey(monthKey);
  const prevSnap = computeRawMonthSnapshot(prevMonthKey, input, now);

  const currStudyHours =
    currSnap.studyMinutes !== null ? Math.round((currSnap.studyMinutes / 60) * 10) / 10 : null;
  const prevStudyHours =
    prevSnap.studyMinutes !== null ? Math.round((prevSnap.studyMinutes / 60) * 10) / 10 : null;

  const keyMetrics: MonthlyKeyMetric[] = [
    buildKeyMetric('studyHours', 'Study hours', currStudyHours, prevStudyHours, (v) => `${v}h`),
    buildKeyMetric(
      'tasksCompleted',
      'Tasks completed',
      currSnap.tasksCompleted,
      prevSnap.tasksCompleted,
      (v) => v.toLocaleString()
    ),
    buildKeyMetric(
      'habitCompletion',
      'Habit completion',
      currSnap.habitCompletionPct,
      prevSnap.habitCompletionPct,
      (v) => `${v}%`
    ),
    buildKeyMetric(
      'averageMood',
      'Average mood',
      currSnap.averageMood,
      prevSnap.averageMood,
      (v) => `${v.toFixed(1)} / 10`
    ),
    buildKeyMetric(
      'stepsTotal',
      'Steps total',
      currSnap.stepsTotal,
      prevSnap.stepsTotal,
      (v) => v.toLocaleString()
    ),
    buildKeyMetric(
      'walkMinutesTotal',
      'Walk minutes',
      currSnap.walkMinutesTotal,
      prevSnap.walkMinutesTotal,
      (v) => `${v.toLocaleString()}m`
    ),
    buildKeyMetric(
      'journalEntries',
      'Journal entries',
      currSnap.journalEntries,
      prevSnap.journalEntries,
      (v) => v.toLocaleString()
    ),
    buildKeyMetric(
      'wordsWritten',
      'Words written',
      currSnap.wordsWritten,
      prevSnap.wordsWritten,
      (v) => v.toLocaleString()
    ),
  ];

  // Mood mini calendar
  const moodMap = new Map<string, number>();
  for (const m of input.moodRatings) {
    if (m.dateKey.slice(0, 7) === monthKey && m.dateKey <= todayKey) {
      moodMap.set(m.dateKey, normalizeMoodRating(m.rating));
    }
  }
  const firstDayDt = new Date(Date.UTC(year, monthNumber - 1, 1));
  const leadingEmptyDays = (firstDayDt.getUTCDay() + 6) % 7;
  const moodCells: MonthlyMoodCalendarCell[] = [];
  let bestMoodDay: { dateKey: string; rating: number } | null = null;

  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateKey = `${monthKey}-${String(d).padStart(2, '0')}`;
    const status: 'past' | 'today' | 'future' =
      dateKey > todayKey ? 'future' : dateKey === todayKey ? 'today' : 'past';
    const rating = status === 'future' ? null : moodMap.get(dateKey) ?? null;
    if (rating !== null && (!bestMoodDay || rating > bestMoodDay.rating)) {
      bestMoodDay = { dateKey, rating };
    }
    moodCells.push({ dayOfMonth: d, dateKey, rating, status });
  }

  // Study daily bars (breaks excluded)
  const minutesByDay = new Map<string, number>();
  for (const s of input.focusSessions) {
    if (isFocusWorkSession(s) && s.dateKey.slice(0, 7) === monthKey && s.minutes > 0 && s.dateKey <= todayKey) {
      minutesByDay.set(s.dateKey, (minutesByDay.get(s.dateKey) ?? 0) + Math.round(s.minutes));
    }
  }
  const dailyBars: MonthlyStudyDayBar[] = [];
  let totalStudyMinutes = 0;
  let studyActiveDays = 0;
  let maxHours = 1;
  let bestFocusDay: { dateKey: string; minutes: number; hours: number } | null = null;

  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateKey = `${monthKey}-${String(d).padStart(2, '0')}`;
    const mins = minutesByDay.get(dateKey) ?? 0;
    const hours = Math.round((mins / 60) * 10) / 10;
    if (mins > 0) {
      totalStudyMinutes += mins;
      studyActiveDays += 1;
      if (hours > maxHours) maxHours = hours;
      if (!bestFocusDay || mins > bestFocusDay.minutes) {
        bestFocusDay = { dateKey, minutes: mins, hours };
      }
    }
    dailyBars.push({ dayOfMonth: d, dateKey, minutes: mins, hours });
  }

  // Journal section (date & counts only; zero text)
  const monthJournal = input.journalStats
    .filter((j) => j.dateKey.slice(0, 7) === monthKey && j.words > 0 && j.dateKey <= todayKey)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  let mostWordsDay: { dateKey: string; words: number } | null = null;
  let totalWords = 0;
  for (const j of monthJournal) {
    totalWords += j.words;
    if (!mostWordsDay || j.words > mostWordsDay.words) {
      mostWordsDay = { dateKey: j.dateKey, words: j.words };
    }
  }
  const longestJournalStreak = computeMonthlyLongestRun(monthJournal.map((j) => j.dateKey));

  // Body section
  const monthBody = input.bodyLogs.filter(
    (b) => b.dateKey.slice(0, 7) === monthKey && b.dateKey <= todayKey
  );
  const bodyActiveDateSet = new Set<string>();
  const walkDates: string[] = [];
  let bestStepsDay: { dateKey: string; steps: number } | null = null;

  for (const b of monthBody) {
    const hasSteps = typeof b.steps === 'number' && b.steps > 0;
    const hasWalk = typeof b.walkMinutes === 'number' && b.walkMinutes > 0;
    if (hasSteps || hasWalk) {
      bodyActiveDateSet.add(b.dateKey);
    }
    if (hasWalk) {
      walkDates.push(b.dateKey);
    }
    if (hasSteps && b.steps !== undefined) {
      const steps = Math.round(b.steps);
      if (!bestStepsDay || steps > bestStepsDay.steps) {
        bestStepsDay = { dateKey: b.dateKey, steps };
      }
    }
  }
  // Include walk/steps habits for active days consistency
  for (const h of input.habits) {
    if (!/(steps|walk)/i.test(h.name)) continue;
    const dates = getHabitCompletedDates(h, now);
    for (const dk of dates) {
      if (dk.slice(0, 7) === monthKey && dk <= todayKey) {
        bodyActiveDateSet.add(dk);
      }
    }
  }
  const longestWalkStreak = computeMonthlyLongestRun(walkDates);
  const bodyHasData =
    bodyActiveDateSet.size > 0 ||
    (currSnap.stepsTotal ?? 0) > 0 ||
    (currSnap.walkMinutesTotal ?? 0) > 0;

  // Rule-based highlights
  const highlights: MonthlyReportHighlight[] = [];
  if (bestMoodDay) {
    highlights.push({
      id: 'best-mood',
      label: `Best mood day: ${formatShortMonthDay(bestMoodDay.dateKey)} (${bestMoodDay.rating})`,
    });
  }
  if (bestFocusDay) {
    highlights.push({
      id: 'longest-focus',
      label: `Longest focus day: ${formatShortMonthDay(bestFocusDay.dateKey)} (${bestFocusDay.hours}h)`,
    });
  }
  if (longestWalkStreak > 0) {
    highlights.push({
      id: 'walk-streak',
      label: `Longest walk streak: ${longestWalkStreak} ${longestWalkStreak === 1 ? 'day' : 'days'}`,
    });
  }
  if (bestStepsDay) {
    highlights.push({
      id: 'best-steps',
      label: `Best steps day: ${formatShortMonthDay(bestStepsDay.dateKey)} (${bestStepsDay.steps.toLocaleString()})`,
    });
  }
  if (mostWordsDay) {
    highlights.push({
      id: 'most-words',
      label: `Most words written: ${formatShortMonthDay(mostWordsDay.dateKey)} (${mostWordsDay.words.toLocaleString()})`,
    });
  }
  if (longestJournalStreak >= 2) {
    highlights.push({
      id: 'journal-streak',
      label: `Journal streak: ${longestJournalStreak} days`,
    });
  }

  // Monthly life area pulses (honest 0..100 or null when no data)
  const weeklyGoalHours = Math.max(1, Math.min(80, Math.round(input.areaSettings.studyWeeklyGoalHours || 10)));
  const monthlyStudyGoalHours = Math.max(1, weeklyGoalHours * (Math.max(1, daysSoFar) / 7));
  const totalStudyHours = Math.round((totalStudyMinutes / 60) * 10) / 10;
  const studyPulseScore =
    totalStudyMinutes > 0
      ? Math.min(100, Math.round((totalStudyMinutes / 60 / monthlyStudyGoalHours) * 100))
      : null;

  const bodyPulseScore =
    bodyActiveDateSet.size > 0 && daysSoFar > 0
      ? Math.min(100, Math.round((bodyActiveDateSet.size / daysSoFar) * 100))
      : null;

  const mindActiveDates = new Set<string>([
    ...monthJournal.map((j) => j.dateKey),
    ...Array.from(moodMap.keys()),
  ]);
  let mindPulseScore: number | null = null;
  if (mindActiveDates.size > 0 && daysSoFar > 0) {
    if (currSnap.averageMood !== null) {
      mindPulseScore = Math.min(
        100,
        Math.round(
          (mindActiveDates.size / daysSoFar) * 50 + (currSnap.averageMood / 10) * 50
        )
      );
    } else {
      mindPulseScore = Math.min(100, Math.round((mindActiveDates.size / daysSoFar) * 100));
    }
  }

  const evalTaskArea = (areaId: LifeAreaId) => {
    const areaTasks = input.tasks.filter((t) => {
      if (resolveCategoryToArea(t.category, input.areaSettings) !== areaId) return false;
      const dk = resolveTaskMonthDate(t);
      return Boolean(dk && dk >= startKey && dk <= endKey);
    });
    if (areaTasks.length === 0) {
      return { score: null as number | null, planned: 0, completed: 0 };
    }
    const completed = areaTasks.filter((t) => t.completed).length;
    return {
      score: Math.round((completed / areaTasks.length) * 100),
      planned: areaTasks.length,
      completed,
    };
  };

  const skillsMonth = evalTaskArea('skills');
  const projectsMonth = evalTaskArea('projects');

  const areaPulsesById: Record<LifeAreaId, MonthlyAreaPulseBar> = {
    study: {
      id: 'study',
      label: LIFE_AREA_META.study.label,
      colorVar: LIFE_AREA_META.study.colorVar,
      textColorVar: LIFE_AREA_META.study.textColorVar,
      score: studyPulseScore,
      hasData: studyPulseScore !== null,
      summaryLabel:
        studyPulseScore !== null
          ? `${totalStudyHours}h / ${Math.round(monthlyStudyGoalHours)}h pace`
          : 'No data yet',
    },
    body: {
      id: 'body',
      label: LIFE_AREA_META.body.label,
      colorVar: LIFE_AREA_META.body.colorVar,
      textColorVar: LIFE_AREA_META.body.textColorVar,
      score: bodyPulseScore,
      hasData: bodyPulseScore !== null,
      summaryLabel:
        bodyPulseScore !== null
          ? `${bodyActiveDateSet.size}/${daysSoFar} active days`
          : 'No data yet',
    },
    mind: {
      id: 'mind',
      label: LIFE_AREA_META.mind.label,
      colorVar: LIFE_AREA_META.mind.colorVar,
      textColorVar: LIFE_AREA_META.mind.textColorVar,
      score: mindPulseScore,
      hasData: mindPulseScore !== null,
      summaryLabel:
        mindPulseScore !== null
          ? currSnap.averageMood !== null
            ? `${mindActiveDates.size}/${daysSoFar}d · avg ${currSnap.averageMood.toFixed(1)}`
            : `${mindActiveDates.size}/${daysSoFar}d journal`
          : 'No data yet',
    },
    people: {
      id: 'people',
      label: LIFE_AREA_META.people.label,
      colorVar: LIFE_AREA_META.people.colorVar,
      textColorVar: LIFE_AREA_META.people.textColorVar,
      score: null,
      hasData: false,
      summaryLabel: 'No data yet',
    },
    skills: {
      id: 'skills',
      label: LIFE_AREA_META.skills.label,
      colorVar: LIFE_AREA_META.skills.colorVar,
      textColorVar: LIFE_AREA_META.skills.textColorVar,
      score: skillsMonth.score,
      hasData: skillsMonth.planned > 0,
      summaryLabel:
        skillsMonth.planned > 0
          ? `${skillsMonth.completed}/${skillsMonth.planned} tasks`
          : 'No data yet',
    },
    projects: {
      id: 'projects',
      label: LIFE_AREA_META.projects.label,
      colorVar: LIFE_AREA_META.projects.colorVar,
      textColorVar: LIFE_AREA_META.projects.textColorVar,
      score: projectsMonth.score,
      hasData: projectsMonth.planned > 0,
      summaryLabel:
        projectsMonth.planned > 0
          ? `${projectsMonth.completed}/${projectsMonth.planned} tasks`
          : 'No data yet',
    },
  };

  return {
    monthKey,
    monthLabel: formatMonthTitle(monthKey, 'long'),
    shortMonthLabel: formatMonthTitle(monthKey, 'short'),
    year,
    monthNumber,
    daysInMonth,
    daysSoFar,
    isInProgress,
    activeChapter,
    overlappingChapters,
    keyMetrics,
    moodCalendar: {
      leadingEmptyDays,
      cells: moodCells,
      ratedDays: moodMap.size,
      averageMood: currSnap.averageMood,
      bestDay: bestMoodDay,
    },
    study: {
      hasData: totalStudyMinutes > 0,
      totalHours: totalStudyHours,
      totalMinutes: totalStudyMinutes,
      activeDays: studyActiveDays,
      dailyBars,
      maxHours,
      bestDay: bestFocusDay,
    },
    journal: {
      hasData: monthJournal.length > 0,
      entriesWritten: monthJournal.length,
      daysSoFar,
      totalWords,
      longestStreak: longestJournalStreak,
      mostWordsDay,
    },
    body: {
      hasData: bodyHasData,
      loggedDays: bodyActiveDateSet.size,
      daysSoFar,
      totalSteps: currSnap.stepsTotal ?? 0,
      totalWalkMinutes: currSnap.walkMinutesTotal ?? 0,
      longestWalkStreak,
      bestStepsDay,
    },
    money: computeMonthlyMoneyReportStats(
      (input.moneyTransactions ?? []).filter((tx) => tx.dateKey <= todayKey),
      (input.moneySavingsEntries ?? []).filter((se) => se.dateKey <= todayKey),
      monthKey
    ),
    highlights,
    areaPulses: LIFE_AREA_IDS.map((id) => areaPulsesById[id]),
  };
}

/**
 * Returns shortcut info for Home ONLY during days 1..7 of a month
 * and ONLY if the previous calendar month actually has report data.
 */
export function getLastMonthShortcutInfo(input: ReportDataInput): LastMonthShortcutInfo | null {
  const now = input.now ?? new Date();
  if (now.getDate() > 7) return null;

  const currentMonthKey = getMonthKeyFromDate(now);
  const lastMonthKey = getPreviousMonthKey(currentMonthKey);
  const available = getAvailableReportMonths(input);
  if (!available.some((m) => m.monthKey === lastMonthKey)) {
    return null;
  }

  const report = computeMonthlyReport(lastMonthKey, input);
  const parts: string[] = [];
  if (report.study.hasData) parts.push(`${report.study.totalHours}h focus`);
  if (report.journal.hasData) parts.push(`${report.journal.entriesWritten} journal`);
  if (report.moodCalendar.averageMood !== null) {
    parts.push(`${report.moodCalendar.averageMood.toFixed(1)} avg mood`);
  }
  if (parts.length === 0 && report.body.hasData) {
    parts.push(`${report.body.loggedDays} active body days`);
  }
  const tasksMetric = report.keyMetrics.find((m) => m.id === 'tasksCompleted');
  if (parts.length === 0 && tasksMetric?.value !== null && tasksMetric?.value !== undefined) {
    parts.push(`${tasksMetric.value} tasks completed`);
  }

  return {
    monthKey: lastMonthKey,
    monthLabel: report.monthLabel,
    summaryLine: parts.length > 0 ? parts.join(' · ') : 'Monthly summary ready',
  };
}
