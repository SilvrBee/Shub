import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileText,
  Flame,
  Minus,
  Pin,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  AppSettings,
  AreaSettings,
  BodyLogEntry,
  ChapterItem,
  CountdownItem,
  DashboardView,
  FocusSession,
  HabitItem,
  JournalDayStat,
  JournalDocConnection,
  LifeAreaId,
  LifeProfileSettings,
  MoodRatingRecord,
  PlannerBlock,
  TaskItem,
} from '../types/dashboard';
import { formatDateKey } from '../data/initialData';
import { resolveTodayJournalUrl } from '../utils/journalDocUtils';
import {
  computeAreaPulses,
  computeChapterStatus,
  computeTimeProgressBars,
  formatMoodValue,
  getChapterColorVar,
  getCountdownDisplay,
  getHabitsDueToday,
  getNextUpCountdowns,
  getPinnedCountdown,
  getTodayTasksSorted,
  normalizeMoodRating,
} from '../utils/lifeUtils';
import {
  PLANNER_TYPE_META,
  formatPlannerTimeLabel,
  getCurrentAndNextPlannerBlocks,
} from '../utils/plannerUtils';
import { getLastMonthShortcutInfo } from '../utils/reportUtils';
import { formatShortDateLabel, formatTimeShort } from '../utils/taskUtils';
import { useIsDoodleTheme } from '../hooks/useCadenceStyle';
import { DoodleHeaderScene } from './DoodleKit';
import { CountdownIcon, LifeAreaIcon, PulseTrendBadge } from './LifeAreaIcon';
import { LifeWheel } from './LifeWheel';
import { PriorityFlagDisplay } from './PriorityFlag';
import { TaskCheckButton } from './TaskCheckButton';
import { CategoryBadge } from './ui/CategoryBadge';

interface HomeViewProps {
  tasks: TaskItem[];
  habits: HabitItem[];
  focusSessions: FocusSession[];
  settings: AppSettings;
  activeChapter: ChapterItem | null;
  lifeProfile: LifeProfileSettings;
  areaSettings: AreaSettings;
  moodRatings: MoodRatingRecord[];
  countdowns: CountdownItem[];
  plannerBlocks?: PlannerBlock[];
  bodyLogs?: BodyLogEntry[];
  journalStats?: JournalDayStat[];
  journalDocs?: JournalDocConnection[];
  journalMonthTabIdsByYear?: Record<number, Record<number, string>>;
  userFirstName?: string | null;
  chapters?: ChapterItem[];
  onToggleTask: (id: string) => void;
  onToggleHabitDay: (habitId: string, dayIndex: number) => void;
  onSetMoodRating: (dateKey: string, rating: number | null) => void;
  onSelectArea: (areaId: LifeAreaId) => void;
  onNavigate: (view: DashboardView) => void;
  onOpenLifeChapters: () => void;
  onOpenMonthlyReport?: (monthKey: string) => void;
}

const SORT_MODE_LABELS: Record<AppSettings['smartSortMode'], string> = {
  balanced: 'Balanced',
  priority: 'Priority',
  deadline: 'Deadline',
  'quick-wins': 'Quick wins',
};

function formatPinnedChapterChip(
  title: string,
  targetDate: string,
  now: Date
): string {
  const { daysRemaining } = getCountdownDisplay(targetDate, now);
  if (daysRemaining === 0) return `${title} - Today`;
  if (daysRemaining === 1) return `${title} - 1 day`;
  if (daysRemaining > 1) return `${title} - ${daysRemaining} days`;
  return `${title} - ${Math.abs(daysRemaining)}d ago`;
}

export function HomeView({
  tasks,
  habits,
  focusSessions,
  settings,
  activeChapter,
  lifeProfile,
  areaSettings,
  moodRatings,
  countdowns,
  plannerBlocks = [],
  bodyLogs = [],
  journalStats = [],
  journalDocs = [],
  journalMonthTabIdsByYear = {},
  userFirstName,
  chapters = [],
  onToggleTask,
  onToggleHabitDay,
  onSetMoodRating,
  onSelectArea,
  onNavigate,
  onOpenLifeChapters,
  onOpenMonthlyReport,
}: HomeViewProps) {
  const isDoodle = useIsDoodleTheme();
  const [now, setNow] = useState(() => new Date());

  // Live update each minute, aligned closely to minute boundaries
  useEffect(() => {
    let intervalId: number | undefined;
    const tick = () => setNow(new Date());

    const msUntilNextMinute = Math.max(250, 60_000 - (Date.now() % 60_000));
    const timeoutId = window.setTimeout(() => {
      tick();
      intervalId = window.setInterval(tick, 60_000);
    }, msUntilNextMinute);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const todayKey = formatDateKey(now);

  const activeChapterStatus = useMemo(
    () => (activeChapter ? computeChapterStatus(activeChapter, now) : null),
    [activeChapter, now]
  );

  const timeBars = useMemo(
    () => computeTimeProgressBars(now, lifeProfile),
    [now, lifeProfile]
  );
  const todayBar = timeBars[0];
  const yearBar = timeBars[3];

  const todayTasks = useMemo(
    () => getTodayTasksSorted(tasks, settings, todayKey, 5),
    [tasks, settings, todayKey]
  );

  const todayHabits = useMemo(
    () => getHabitsDueToday(habits, now),
    [habits, now]
  );

  const plannerNowAndNext = useMemo(
    () => getCurrentAndNextPlannerBlocks(plannerBlocks, todayKey, now),
    [plannerBlocks, todayKey, now]
  );

  const todayMood = useMemo(
    () => moodRatings.find((m) => m.dateKey === todayKey)?.rating ?? null,
    [moodRatings, todayKey]
  );

  const todayJournalStat = useMemo(
    () => journalStats.find((s) => s.dateKey === todayKey && s.words > 0) ?? null,
    [journalStats, todayKey]
  );

  const todayJournalUrl = useMemo(
    () =>
      resolveTodayJournalUrl(
        todayKey,
        journalDocs,
        journalStats,
        journalMonthTabIdsByYear
      ),
    [todayKey, journalDocs, journalStats, journalMonthTabIdsByYear]
  );

  const areaPulses = useMemo(
    () =>
      computeAreaPulses({
        tasks,
        habits,
        focusSessions,
        moodRatings,
        areaSettings,
        bodyLogs,
        journalStats,
        now,
      }),
    [tasks, habits, focusSessions, moodRatings, areaSettings, bodyLogs, journalStats, now]
  );

  const pinnedCountdown = useMemo(() => getPinnedCountdown(countdowns), [countdowns]);
  const nextUpCountdowns = useMemo(
    () => getNextUpCountdowns(countdowns, now, 2),
    [countdowns, now]
  );

  const lastMonthShortcut = useMemo(
    () =>
      getLastMonthShortcutInfo({
        tasks,
        habits,
        focusSessions,
        moodRatings,
        bodyLogs,
        journalStats,
        chapters,
        areaSettings,
        now,
      }),
    [
      tasks,
      habits,
      focusSessions,
      moodRatings,
      bodyLogs,
      journalStats,
      chapters,
      areaSettings,
      now,
    ]
  );

  const formattedToday = useMemo(
    () =>
      now.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      }),
    [now]
  );

  const sliderValue = todayMood ?? 5;

  const stepMood = (delta: number) => {
    const base = todayMood ?? 5;
    const next = normalizeMoodRating(todayMood === null ? 5 : base + delta);
    onSetMoodRating(todayKey, next);
  };

  const chapterColorVar = activeChapter
    ? getChapterColorVar(activeChapter.color)
    : 'var(--cadence-area-study)';

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Top Row: Quiet Welcome & Date */}
      <div className="editorial-rise editorial-rise-1 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="editorial-kicker">
            <span className="editorial-marker" aria-hidden="true">HOME</span>
            <span className="editorial-kicker-text">Dashboard of Life</span>
          </span>
          <h1
            className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] leading-tight text-balance"
            style={{ color: 'var(--cadence-text-primary)' }}
          >
            {userFirstName ? `Welcome back, ${userFirstName}` : 'Home'}
          </h1>
          <div
            className="flex flex-wrap items-center gap-2 text-[13px] mt-1"
            style={{ color: 'var(--cadence-text-muted)' }}
          >
            <span>{formattedToday}</span>
            <span aria-hidden="true" style={{ opacity: 0.45 }}>
              ·
            </span>
            <span className="font-mono tabular-nums text-xs">
              {yearBar.detailLabel}
            </span>
          </div>
        </div>

        {isDoodle && <DoodleHeaderScene tab={DashboardView.Home} />}
      </div>

      {/* Main 2-Column Layout (~60% Left, ~40% Right on Desktop) */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        {/* Left Column (~60% -> 7 of 12 cols) */}
        <div className="contents lg:flex lg:flex-col lg:gap-5 lg:col-span-7">
          {/* 1) Today Workspace — Grouped by hairline dividers, zero nested card boxes */}
          <section
            aria-label="Today"
            className="order-1 lg:order-none editorial-rise editorial-rise-2 cadence-card overflow-hidden flex flex-col"
          >
            {/* Header + Day Progress */}
            <div
              className="px-5 pt-4 pb-4 space-y-3.5"
              style={{
                borderBottom: 'var(--cadence-border-width) solid var(--cadence-border-subtle)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="editorial-kicker">
                    <span className="editorial-marker" aria-hidden="true">TODAY</span>
                    <span className="editorial-kicker-text">Daily Focus</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2
                      className="font-display text-[15px] font-semibold tracking-tight"
                      style={{ color: 'var(--cadence-text-primary)' }}
                    >
                      Today
                    </h2>
                    {todayJournalStat && (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-medium"
                        style={{ color: 'var(--cadence-area-mind)' }}
                      >
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        <span className="font-mono tabular-nums">
                          Journal · {todayJournalStat.words}w
                        </span>
                      </span>
                    )}
                  </div>
                  <p
                    className="text-xs mt-0.5"
                    style={{ color: 'var(--cadence-text-muted)' }}
                  >
                    Sorted by {SORT_MODE_LABELS[settings.smartSortMode]} · Tasks, habits &amp; mood
                  </p>
                </div>

                {todayJournalUrl ? (
                  <a
                    href={todayJournalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cadence-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium shrink-0"
                  >
                    {todayJournalStat ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Write journal</span>
                    <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate(DashboardView.Journal)}
                    className="cadence-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium shrink-0"
                  >
                    {todayJournalStat ? (
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Write journal</span>
                  </button>
                )}
              </div>

              {/* Precision Day Elapsed Track */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-[11px]">
                  <span style={{ color: 'var(--cadence-text-muted)' }}>
                    Day elapsed
                  </span>
                  <span
                    className="font-mono font-medium tabular-nums"
                    style={{ color: 'var(--cadence-text-secondary)' }}
                  >
                    {todayBar.percent.toFixed(1)}%
                  </span>
                </div>
                <div
                  className="h-1 w-full rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--cadence-bg-input)' }}
                  role="progressbar"
                  aria-label="Today progress"
                  aria-valuenow={Math.round(todayBar.percent)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300 ease-out"
                    style={{
                      width: `${Math.max(todayBar.percent > 0 ? 1.5 : 0, Math.min(100, todayBar.percent))}%`,
                      backgroundColor: 'var(--cadence-accent)',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Tasks & Habits Stream — Separated cleanly with vertical spacing and hairlines */}
            <div className="px-5 py-4 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                {/* Top 3-5 Tasks for Today */}
                <div className="md:col-span-7 space-y-2">
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <h3 className="cadence-kicker-label">
                      Tasks for today
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate(DashboardView.Tasks)}
                      className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                      style={{ color: 'var(--cadence-accent-text)' }}
                    >
                      <span>All tasks</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>

                  {todayTasks.length === 0 ? (
                    <p
                      className="py-4 text-xs cadence-hairline-t"
                      style={{ color: 'var(--cadence-text-muted)' }}
                    >
                      No tasks scheduled for today.
                    </p>
                  ) : (
                    <ul className="cadence-hairline-divide cadence-hairline-t">
                      {todayTasks.map((task) => {
                        const isOverdue =
                          !task.completed && Boolean(task.dueDate && task.dueDate < todayKey);
                        return (
                          <li
                            key={task.id}
                            className="cadence-interactive-row flex items-center justify-between gap-3 px-1.5 py-2.5 rounded-[var(--cadence-radius-sm)]"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <TaskCheckButton
                                checked={task.completed}
                                onToggle={() => onToggleTask(task.id)}
                                label={`Mark "${task.title}" as ${
                                  task.completed ? 'incomplete' : 'complete'
                                }`}
                              />
                              <div className="min-w-0">
                                <p
                                  className={`text-[13px] font-medium truncate ${
                                    task.completed ? 'line-through' : ''
                                  }`}
                                  style={{
                                    color: task.completed
                                      ? 'var(--cadence-text-muted)'
                                      : 'var(--cadence-text-primary)',
                                  }}
                                >
                                  {task.title}
                                </p>
                                {(task.category || task.dueTime || (isOverdue && task.dueDate)) && (
                                  <div
                                    className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px]"
                                    style={{ color: 'var(--cadence-text-muted)' }}
                                  >
                                    {task.category && (
                                      <CategoryBadge
                                        name={task.category}
                                        categories={settings.categories}
                                        compact
                                      />
                                    )}
                                    {task.dueTime && (
                                      <span className="font-mono tabular-nums">
                                        {formatTimeShort(task.dueTime, settings.timeFormat)}
                                      </span>
                                    )}
                                    {isOverdue && task.dueDate && (
                                      <span
                                        className="font-medium"
                                        style={{ color: 'var(--cadence-status-danger)' }}
                                      >
                                        Overdue · {formatShortDateLabel(task.dueDate)}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            <PriorityFlagDisplay priority={task.priority} compact />
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Habits Due Today */}
                <div className="md:col-span-5 space-y-2">
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <h3 className="cadence-kicker-label">
                      Habits due today
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate(DashboardView.Habits)}
                      className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                      style={{ color: 'var(--cadence-accent-text)' }}
                    >
                      <span>Habits</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>

                  {todayHabits.length === 0 ? (
                    <p
                      className="py-4 text-xs cadence-hairline-t"
                      style={{ color: 'var(--cadence-text-muted)' }}
                    >
                      All weekly habit targets met or none scheduled.
                    </p>
                  ) : (
                    <ul className="cadence-hairline-divide cadence-hairline-t">
                      {todayHabits.map((entry) => (
                        <li key={entry.habit.id}>
                          <button
                            type="button"
                            onClick={() => onToggleHabitDay(entry.habit.id, entry.todayIndex)}
                            aria-pressed={entry.completedToday}
                            className="cadence-interactive-row w-full flex items-center justify-between gap-2.5 px-1.5 py-2.5 text-left rounded-[var(--cadence-radius-sm)]"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="w-4 h-4 rounded-[var(--cadence-radius-sm)] flex items-center justify-center shrink-0 transition-colors duration-150"
                                style={
                                  entry.completedToday
                                    ? {
                                        backgroundColor: 'var(--cadence-accent)',
                                        border: '1px solid var(--cadence-accent)',
                                        color: '#ffffff',
                                      }
                                    : {
                                        backgroundColor: 'var(--cadence-bg-input)',
                                        border: '1px solid var(--cadence-border-strong)',
                                      }
                                }
                              >
                                {entry.completedToday && (
                                  <Check className="w-2.5 h-2.5" aria-hidden="true" />
                                )}
                              </span>
                              <span
                                className={`text-[13px] font-medium truncate ${
                                  entry.completedToday ? 'line-through' : ''
                                }`}
                                style={{
                                  color: entry.completedToday
                                    ? 'var(--cadence-text-muted)'
                                    : 'var(--cadence-text-primary)',
                                }}
                              >
                                {entry.habit.name}
                              </span>
                            </span>

                            <span
                              className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums shrink-0"
                              style={{ color: 'var(--cadence-text-muted)' }}
                            >
                              <Flame
                                className="w-3 h-3"
                                style={{ color: 'var(--cadence-accent-text)' }}
                                aria-hidden="true"
                              />
                              <span>
                                {entry.doneThisWeek}/{entry.targetDaysPerWeek}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Mood Row: 1..10 in 0.5 steps */}
              <div className="pt-4 cadence-hairline-t flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <label
                      htmlFor="home-mood-slider"
                      className="text-[13px] font-medium"
                      style={{ color: 'var(--cadence-text-primary)' }}
                    >
                      Mood today
                    </label>
                    <span
                      className="font-mono text-xs font-medium tabular-nums"
                      style={{
                        color:
                          todayMood !== null
                            ? 'var(--cadence-accent-text)'
                            : 'var(--cadence-text-muted)',
                      }}
                    >
                      {todayMood !== null ? `${formatMoodValue(todayMood)} / 10` : 'Unset'}
                    </span>
                  </div>
                  <p
                    className="text-xs mt-0.5"
                    style={{ color: 'var(--cadence-text-muted)' }}
                  >
                    {todayMood !== null
                      ? 'Adjustable in 0.5 steps anytime today'
                      : 'Optional · Slide or step from 1 to 10'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => stepMood(-0.5)}
                    disabled={todayMood !== null && todayMood <= 1}
                    aria-label="Decrease mood rating by 0.5"
                    className="cadence-control w-7 h-7 flex items-center justify-center hover:border-[var(--cadence-accent)] disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{ color: 'var(--cadence-text-secondary)' }}
                  >
                    <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <input
                    id="home-mood-slider"
                    type="range"
                    min={1}
                    max={10}
                    step={0.5}
                    value={sliderValue}
                    aria-label="Mood rating from 1 to 10 in 0.5 steps"
                    aria-valuetext={
                      todayMood !== null ? `${formatMoodValue(todayMood)} out of 10` : 'Not set'
                    }
                    onChange={(e) => onSetMoodRating(todayKey, Number(e.target.value))}
                    className="w-28 sm:w-32 cursor-pointer"
                    style={{ accentColor: 'var(--cadence-accent)' }}
                  />

                  <button
                    type="button"
                    onClick={() => stepMood(0.5)}
                    disabled={todayMood !== null && todayMood >= 10}
                    aria-label="Increase mood rating by 0.5"
                    className="cadence-control w-7 h-7 flex items-center justify-center hover:border-[var(--cadence-accent)] disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{ color: 'var(--cadence-text-secondary)' }}
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  {todayMood !== null && (
                    <button
                      type="button"
                      onClick={() => onSetMoodRating(todayKey, null)}
                      title="Clear today's mood rating"
                      aria-label="Clear today's mood rating"
                      className="cadence-btn-ghost inline-flex items-center gap-1 px-2 h-7 text-xs font-medium hover:text-rose-500"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Planner Up Next: current block + next 2 blocks, hairline rows */}
              <div className="pt-4 cadence-hairline-t space-y-2">
                <div className="flex items-center justify-between gap-2 pb-0.5">
                  <h3 className="cadence-kicker-label">
                    Planner · Now &amp; Next
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate(DashboardView.Planner)}
                    className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                    style={{ color: 'var(--cadence-accent-text)' }}
                  >
                    <span>Planner</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>

                {!plannerNowAndNext.current && plannerNowAndNext.next.length === 0 ? (
                  <p
                    className="text-xs py-1"
                    style={{ color: 'var(--cadence-text-muted)' }}
                  >
                    No active or upcoming blocks on today&apos;s planner.
                  </p>
                ) : (
                  <ul className="cadence-hairline-divide">
                    {plannerNowAndNext.current && (
                      <li
                        className="flex items-center justify-between gap-3 px-2 py-2 rounded-[var(--cadence-radius-sm)]"
                        style={{ backgroundColor: 'var(--cadence-accent-soft)' }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor:
                                PLANNER_TYPE_META[plannerNowAndNext.current.type]?.colorVar ??
                                'var(--cadence-area-muted)',
                            }}
                          />
                          <span
                            className="text-[10px] font-semibold uppercase tracking-wider shrink-0"
                            style={{ color: 'var(--cadence-accent-text)' }}
                          >
                            Now
                          </span>
                          <span
                            className="text-[13px] font-medium truncate"
                            style={{ color: 'var(--cadence-text-primary)' }}
                          >
                            {plannerNowAndNext.current.title}
                          </span>
                        </div>
                        <span
                          className="font-mono text-xs tabular-nums shrink-0"
                          style={{ color: 'var(--cadence-text-secondary)' }}
                        >
                          {formatPlannerTimeLabel(
                            plannerNowAndNext.current.startTime,
                            settings.timeFormat
                          )}{' '}
                          –{' '}
                          {formatPlannerTimeLabel(
                            plannerNowAndNext.current.endTime,
                            settings.timeFormat
                          )}
                        </span>
                      </li>
                    )}

                    {plannerNowAndNext.next.map((block) => (
                      <li
                        key={block.id}
                        className="flex items-center justify-between gap-3 px-2 py-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor:
                                PLANNER_TYPE_META[block.type]?.colorVar ??
                                'var(--cadence-area-muted)',
                            }}
                          />
                          <span
                            className="text-[10px] font-semibold uppercase tracking-wider shrink-0"
                            style={{ color: 'var(--cadence-text-muted)' }}
                          >
                            Next
                          </span>
                          <span
                            className="text-[13px] font-medium truncate"
                            style={{ color: 'var(--cadence-text-primary)' }}
                          >
                            {block.title}
                          </span>
                        </div>
                        <span
                          className="font-mono text-xs tabular-nums shrink-0"
                          style={{ color: 'var(--cadence-text-muted)' }}
                        >
                          {formatPlannerTimeLabel(block.startTime, settings.timeFormat)} –{' '}
                          {formatPlannerTimeLabel(block.endTime, settings.timeFormat)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* 4) Next Up Countdowns */}
          <section
            aria-label="Next up countdowns"
            className="order-4 lg:order-none editorial-rise editorial-rise-4 cadence-card overflow-hidden"
          >
            <div
              className="px-5 py-3 flex items-center justify-between gap-3"
              style={{
                borderBottom: 'var(--cadence-border-width) solid var(--cadence-border-subtle)',
              }}
            >
              <h2
                className="font-display text-sm font-semibold tracking-tight"
                style={{ color: 'var(--cadence-text-primary)' }}
              >
                Next up
              </h2>
              <button
                type="button"
                onClick={() => onNavigate(DashboardView.Life)}
                className="inline-flex items-center gap-1 text-xs font-medium hover:underline shrink-0"
                style={{ color: 'var(--cadence-accent-text)' }}
              >
                <span>Manage countdowns</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>

            {nextUpCountdowns.length === 0 ? (
              <div
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{ color: 'var(--cadence-text-muted)' }}
              >
                <span>
                  {pinnedCountdown
                    ? 'No other upcoming countdowns scheduled.'
                    : 'No upcoming countdowns added yet.'}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate(DashboardView.Life)}
                  className="font-medium hover:underline"
                  style={{ color: 'var(--cadence-accent-text)' }}
                >
                  Add in Life
                </button>
              </div>
            ) : (
              <div className="cadence-hairline-divide sm:divide-y-0 sm:grid sm:grid-cols-2">
                {nextUpCountdowns.map((item, idx) => {
                  const display = getCountdownDisplay(item.targetDate, now);
                  return (
                    <div
                      key={item.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-3"
                      style={
                        idx > 0
                          ? {
                              borderLeft:
                                'var(--cadence-border-width) solid var(--cadence-border-subtle)',
                            }
                          : undefined
                      }
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-7 h-7 rounded-[var(--cadence-radius-sm)] flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: 'var(--cadence-bg-input)',
                            color: 'var(--cadence-text-secondary)',
                          }}
                        >
                          <CountdownIcon icon={item.icon} className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p
                            className="text-[13px] font-medium truncate"
                            style={{ color: 'var(--cadence-text-primary)' }}
                          >
                            {item.title}
                          </p>
                          <p
                            className="text-[11px] font-mono tabular-nums"
                            style={{ color: 'var(--cadence-text-muted)' }}
                          >
                            {formatShortDateLabel(item.targetDate)}
                          </p>
                        </div>
                      </div>
                      <span
                        className="font-mono text-xs font-semibold tabular-nums shrink-0"
                        style={{ color: 'var(--cadence-text-secondary)' }}
                      >
                        {display.shortBadge}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 5) Conditional Last Month Report Shortcut (days 1..7 of a new month only) */}
          {lastMonthShortcut && onOpenMonthlyReport && (
            <section
              aria-label="Last month report"
              className="order-5 lg:order-none editorial-rise editorial-rise-4 cadence-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-8 h-8 rounded-[var(--cadence-radius-sm)] flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--cadence-accent-soft)',
                    color: 'var(--cadence-accent-text)',
                  }}
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="text-[11px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--cadence-accent-text)' }}
                    >
                      Last month
                    </span>
                    <span
                      className="text-xs font-semibold truncate"
                      style={{ color: 'var(--cadence-text-primary)' }}
                    >
                      {lastMonthShortcut.monthLabel}
                    </span>
                  </div>
                  <p
                    className="text-xs truncate mt-0.5"
                    style={{ color: 'var(--cadence-text-muted)' }}
                  >
                    {lastMonthShortcut.summaryLine}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenMonthlyReport(lastMonthShortcut.monthKey)}
                className="cadence-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium shrink-0"
                style={{
                  backgroundColor: 'var(--cadence-accent-soft)',
                  color: 'var(--cadence-accent-text)',
                }}
              >
                <span>Open report</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </section>
          )}
        </div>

        {/* Right Column (~40% -> 5 of 12 cols) */}
        <div className="contents lg:flex lg:flex-col lg:gap-5 lg:col-span-5">
          {/* 2) Compact Chapter Card */}
          <section
            aria-label="Current life chapter"
            className="order-2 lg:order-none editorial-rise editorial-rise-2 cadence-card overflow-hidden"
          >
            {activeChapter && activeChapterStatus ? (
              <>
                <div
                  className="h-[2px] w-full"
                  style={{ backgroundColor: chapterColorVar }}
                  aria-hidden="true"
                />
                <div className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <span className="cadence-kicker-label">
                        Chapter
                      </span>
                      <h2
                        className="font-display text-lg font-semibold tracking-tight truncate"
                        style={{ color: 'var(--cadence-text-primary)' }}
                      >
                        {activeChapter.name}
                      </h2>
                    </div>

                    <span
                      className="font-mono text-xs font-medium tabular-nums shrink-0"
                      style={{ color: 'var(--cadence-text-secondary)' }}
                    >
                      {activeChapterStatus.dayLabel}
                    </span>
                  </div>

                  {/* Single thin progress bar for active chapter */}
                  <div
                    className="h-1 w-full rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--cadence-bg-input)' }}
                    role="progressbar"
                    aria-label={`${activeChapter.name} progress`}
                    aria-valuenow={Math.round(activeChapterStatus.progressPercent ?? 0)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="h-full rounded-full transition-[width] duration-300 ease-out"
                      style={{
                        width: `${Math.max(
                          (activeChapterStatus.progressPercent ?? 0) > 0 ? 2 : 0,
                          Math.min(100, activeChapterStatus.progressPercent ?? 0)
                        )}%`,
                        backgroundColor: chapterColorVar,
                      }}
                    />
                  </div>

                  {activeChapter.theme && (
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: 'var(--cadence-text-secondary)' }}
                    >
                      {activeChapter.theme}
                    </p>
                  )}

                  {(activeChapter.goals.length > 0 || pinnedCountdown) && (
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 pt-1 cadence-hairline-t">
                      {activeChapter.goals.map((goal, idx) => (
                        <span
                          key={`${goal}-${idx}`}
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium"
                          style={{ color: 'var(--cadence-text-secondary)' }}
                        >
                          {idx > 0 && (
                            <span aria-hidden="true" style={{ color: 'var(--cadence-text-muted)' }}>
                              ·
                            </span>
                          )}
                          <span>{goal}</span>
                        </span>
                      ))}

                      {pinnedCountdown && (
                        <button
                          type="button"
                          onClick={() => onNavigate(DashboardView.Life)}
                          className="ml-auto inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[var(--cadence-radius-sm)] text-[11px] font-medium transition-colors"
                          style={{
                            backgroundColor: 'var(--cadence-accent-soft)',
                            color: 'var(--cadence-accent-text)',
                          }}
                        >
                          <Pin className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span className="font-mono tabular-nums">
                            {formatPinnedChapterChip(
                              pinnedCountdown.title,
                              pinnedCountdown.targetDate,
                              now
                            )}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="p-5 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div
                    className="flex items-center gap-1.5 text-xs font-semibold"
                    style={{ color: 'var(--cadence-text-secondary)' }}
                  >
                    <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>No active chapter</span>
                  </div>
                  <p
                    className="text-xs"
                    style={{ color: 'var(--cadence-text-muted)' }}
                  >
                    No chapter covers today&apos;s date yet.
                  </p>
                  {pinnedCountdown && (
                    <button
                      type="button"
                      onClick={() => onNavigate(DashboardView.Life)}
                      className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[var(--cadence-radius-sm)] text-[11px] font-medium"
                      style={{
                        backgroundColor: 'var(--cadence-accent-soft)',
                        color: 'var(--cadence-accent-text)',
                      }}
                    >
                      <Pin className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="font-mono tabular-nums">
                        {formatPinnedChapterChip(
                          pinnedCountdown.title,
                          pinnedCountdown.targetDate,
                          now
                        )}
                      </span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onOpenLifeChapters}
                  className="inline-flex items-center gap-1 text-xs font-medium hover:underline shrink-0"
                  style={{ color: 'var(--cadence-accent-text)' }}
                >
                  <span>Chapters</span>
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            )}
          </section>

          {/* 3) Unified Life Harmony Card (Life Wheel + 6 Areas Pulse in ONE card, zero redundant mini-cards) */}
          <section
            aria-label="Life areas pulse"
            className="order-3 lg:order-none editorial-rise editorial-rise-4 cadence-card overflow-hidden"
          >
            <LifeWheel pulses={areaPulses} onSelectArea={onSelectArea} embedded />

            <div className="px-5 pt-3 pb-4 cadence-hairline-t space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="cadence-kicker-label">
                  Life Areas · Last 7 Days
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate(DashboardView.Settings)}
                  className="text-xs font-medium hover:underline"
                  style={{ color: 'var(--cadence-accent-text)' }}
                >
                  Map categories
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 cadence-hairline-divide sm:divide-y-0">
                {areaPulses.map((pulse) => {
                  const hasScore = pulse.hasData && pulse.score !== null;
                  return (
                    <button
                      key={pulse.id}
                      type="button"
                      onClick={() => onSelectArea(pulse.id)}
                      className="cadence-interactive-row text-left px-2 py-2.5 rounded-[var(--cadence-radius-sm)] space-y-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cadence-accent)]"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <span
                            style={{
                              color: hasScore
                                ? pulse.colorVar
                                : 'var(--cadence-area-muted)',
                            }}
                            className="shrink-0"
                          >
                            <LifeAreaIcon areaId={pulse.id} className="w-3.5 h-3.5" />
                          </span>
                          <span
                            className="text-xs font-medium truncate"
                            style={{ color: 'var(--cadence-text-primary)' }}
                          >
                            {pulse.label}
                          </span>
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <PulseTrendBadge trend={pulse.trend} delta={pulse.delta} compact />
                          <span
                            className="font-mono text-xs font-semibold tabular-nums"
                            style={{
                              color: hasScore
                                ? 'var(--cadence-text-primary)'
                                : 'var(--cadence-text-muted)',
                            }}
                          >
                            {hasScore ? pulse.score : '—'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div
                          className="h-1 flex-1 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--cadence-bg-input)' }}
                          aria-hidden="true"
                        >
                          <div
                            className="h-full rounded-full transition-[width] duration-200"
                            style={{
                              width: `${hasScore && pulse.score !== null ? Math.max(4, pulse.score) : 0}%`,
                              backgroundColor: hasScore
                                ? pulse.colorVar
                                : 'var(--cadence-area-muted)',
                            }}
                          />
                        </div>
                        <span
                          className="text-[10px] font-mono tabular-nums shrink-0"
                          style={{ color: 'var(--cadence-text-muted)' }}
                        >
                          {pulse.summaryLabel}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
