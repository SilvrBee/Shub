import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  Calendar,
  Compass,
  Footprints,
  Heart,
  Minus,
  Printer,
  Sparkles,
  Timer,
  Wallet,
} from 'lucide-react';
import { useIsDoodleTheme } from '../hooks/useCadenceStyle';
import {
  AreaSettings,
  BodyLogEntry,
  ChapterItem,
  DashboardView,
  DEFAULT_MONEY_SETTINGS,
  FocusSession,
  HabitItem,
  JournalDayStat,
  MoneySavingsEntry,
  MoneyTransaction,
  MoodRatingRecord,
  TaskItem,
  YearlyTheme,
} from '../types/dashboard';
import { getMoodCellInkColor } from '../utils/contrastUtils';
import {
  formatMoodValue,
  getChapterColorVar,
  getMoodScaleColor,
} from '../utils/lifeUtils';
import { formatMoney } from '../utils/moneyUtils';
import {
  computeMonthlyReport,
  formatMonthTitle,
  formatShortMonthDay,
  getAvailableReportMonths,
  getPreviousMonthKey,
} from '../utils/reportUtils';
import { DoodleHeaderScene } from './DoodleKit';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import { LifeAreaIcon } from './LifeAreaIcon';

interface ReportsViewProps {
  tasks: TaskItem[];
  habits: HabitItem[];
  focusSessions: FocusSession[];
  moodRatings: MoodRatingRecord[];
  bodyLogs: BodyLogEntry[];
  journalStats: JournalDayStat[];
  chapters: ChapterItem[];
  areaSettings: AreaSettings;
  yearlyThemes?: YearlyTheme[];
  moneyTransactions?: MoneyTransaction[];
  moneySavingsEntries?: MoneySavingsEntry[];
  moneyCurrency?: string;
  selectedMonthKey?: string | null;
  onSelectMonthKey?: (monthKey: string) => void;
}

const WEEKDAY_HEADERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

function ReportCoverIllustration({ accentVar }: { accentVar: string }) {
  return (
    <svg
      viewBox="0 0 360 120"
      fill="none"
      aria-hidden="true"
      className="w-full h-24 sm:h-28 select-none"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id="cadence-report-cover-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={accentVar} stopOpacity="0.18" />
          <stop offset="55%" stopColor="var(--cadence-area-mind)" stopOpacity="0.10" />
          <stop offset="100%" stopColor="var(--cadence-area-body)" stopOpacity="0.12" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="360" height="120" fill="url(#cadence-report-cover-grad)" />
      <path
        d="M0 92 Q 72 56, 150 78 T 290 54 T 360 68 L 360 120 L 0 120 Z"
        fill={accentVar}
        fillOpacity="0.14"
      />
      <path
        d="M0 102 Q 95 72, 185 88 T 360 76"
        stroke={accentVar}
        strokeWidth="2"
        strokeOpacity="0.55"
        fill="none"
      />
      <circle
        cx="286"
        cy="36"
        r="16"
        fill="var(--cadence-bg-card)"
        fillOpacity="0.72"
        stroke={accentVar}
        strokeOpacity="0.55"
        strokeWidth="1.5"
      />
      <circle cx="286" cy="36" r="6" fill={accentVar} fillOpacity="0.78" />
      <rect
        x="26"
        y="24"
        width="56"
        height="8"
        rx="4"
        fill={accentVar}
        fillOpacity="0.28"
      />
      <rect
        x="26"
        y="38"
        width="34"
        height="5"
        rx="2.5"
        fill="var(--cadence-area-muted)"
        fillOpacity="0.4"
      />
      {[0, 1, 2, 3, 4, 5].map((idx) => (
        <rect
          key={idx}
          x={224 + idx * 18}
          y={84 - ((idx % 3) + 1) * 8}
          width="10"
          height={((idx % 3) + 1) * 8 + 14}
          rx="3"
          fill={idx % 2 === 0 ? accentVar : 'var(--cadence-area-body)'}
          fillOpacity={0.28 + idx * 0.08}
        />
      ))}
    </svg>
  );
}

export function ReportsView({
  tasks,
  habits,
  focusSessions,
  moodRatings,
  bodyLogs,
  journalStats,
  chapters,
  areaSettings,
  yearlyThemes = [],
  moneyTransactions = [],
  moneySavingsEntries = [],
  moneyCurrency = DEFAULT_MONEY_SETTINGS.currencySymbol,
  selectedMonthKey: controlledMonthKey,
  onSelectMonthKey,
}: ReportsViewProps) {
  const isDoodle = useIsDoodleTheme();
  const now = useMemo(() => new Date(), []);
  const [, setThemeRevision] = useState(0);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const mo = new MutationObserver(() => {
      setThemeRevision((n) => n + 1);
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-style', 'data-theme'],
    });
    return () => mo.disconnect();
  }, []);

  const isHighContrast =
    typeof document !== 'undefined' &&
    Boolean(document.documentElement?.classList?.contains?.('high-contrast'));

  const reportInput = useMemo(
    () => ({
      tasks,
      habits,
      focusSessions,
      moodRatings,
      bodyLogs,
      journalStats,
      chapters,
      areaSettings,
      moneyTransactions,
      moneySavingsEntries,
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
      moneyTransactions,
      moneySavingsEntries,
      now,
    ]
  );

  const availableMonths = useMemo(
    () => getAvailableReportMonths(reportInput),
    [reportInput]
  );

  const [internalMonthKey, setInternalMonthKey] = useState<string | null>(
    () => availableMonths[0]?.monthKey ?? null
  );

  const activeMonthKey = useMemo(() => {
    if (
      controlledMonthKey &&
      availableMonths.some((m) => m.monthKey === controlledMonthKey)
    ) {
      return controlledMonthKey;
    }
    if (
      internalMonthKey &&
      availableMonths.some((m) => m.monthKey === internalMonthKey)
    ) {
      return internalMonthKey;
    }
    return availableMonths[0]?.monthKey ?? null;
  }, [controlledMonthKey, internalMonthKey, availableMonths]);

  useEffect(() => {
    if (controlledMonthKey && availableMonths.some((m) => m.monthKey === controlledMonthKey)) {
      setInternalMonthKey(controlledMonthKey);
    }
  }, [controlledMonthKey, availableMonths]);

  const handleSelectMonth = (monthKey: string) => {
    setInternalMonthKey(monthKey);
    onSelectMonthKey?.(monthKey);
  };

  const report = useMemo(
    () => (activeMonthKey ? computeMonthlyReport(activeMonthKey, reportInput) : null),
    [activeMonthKey, reportInput]
  );

  const [hoveredMoodDate, setHoveredMoodDate] = useState<string | null>(null);
  const [hoveredStudyDay, setHoveredStudyDay] = useState<number | null>(null);

  useEffect(() => {
    setHoveredMoodDate(null);
    setHoveredStudyDay(null);
  }, [activeMonthKey]);

  const hoveredMoodCell = useMemo(
    () =>
      report?.moodCalendar.cells.find((c) => c.dateKey === hoveredMoodDate) ?? null,
    [report, hoveredMoodDate]
  );

  const hoveredStudyBar = useMemo(
    () =>
      report?.study.dailyBars.find((b) => b.dayOfMonth === hoveredStudyDay) ?? null,
    [report, hoveredStudyDay]
  );

  const coverAccentVar = report?.activeChapter
    ? getChapterColorVar(report.activeChapter.color)
    : 'var(--cadence-area-study)';

  const reportYearlyTheme = useMemo(() => {
    if (!report) return null;
    return yearlyThemes.find((t) => t.year === report.year) ?? null;
  }, [yearlyThemes, report]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="editorial-rise editorial-rise-1 flex flex-col sm:flex-row sm:items-end justify-between gap-4 print:hidden">
        <div>
          <span className="editorial-kicker">
            <span className="editorial-marker" aria-hidden="true">EDITION</span>
            <span className="editorial-kicker-text">Monthly Reviews</span>
          </span>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Reports
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Monthly snapshots computed live from your tasks, focus blocks, habits, mood, body, and journal
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          {report && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-white dark:bg-[#121927] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Print / Save as PDF</span>
            </button>
          )}
          {isDoodle && <DoodleHeaderScene tab={DashboardView.Reports} />}
        </div>
      </div>

      {!report || availableMonths.length === 0 ? (
        <section className="editorial-rise editorial-rise-2 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <EmptyStateIllustration
            kind="reports"
            title="No monthly reports yet"
            description="Log focus sessions, complete tasks, track habits, rate your mood, log steps, or sync your journal to generate monthly reports automatically."
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Narrow-Screen Month Dropdown */}
          <div className="lg:hidden print:hidden">
            <label
              htmlFor="reports-month-select"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
            >
              Select month
            </label>
            <select
              id="reports-month-select"
              value={report.monthKey}
              onChange={(e) => handleSelectMonth(e.target.value)}
              className="cadence-input w-full px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121927] text-slate-900 dark:text-slate-100"
            >
              {availableMonths.map((item) => (
                <option key={item.monthKey} value={item.monthKey}>
                  {item.label}
                  {item.isInProgress ? ' (in progress)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Left Month List (Desktop) */}
          <aside
            aria-label="Available report months"
            className="hidden lg:block lg:col-span-3 print:hidden cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-3"
          >
            <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Months ({availableMonths.length})
            </p>
            <nav className="mt-1 space-y-1">
              {availableMonths.map((item) => {
                const selected = item.monthKey === report.monthKey;
                return (
                  <button
                    key={item.monthKey}
                    type="button"
                    onClick={() => handleSelectMonth(item.monthKey)}
                    aria-current={selected ? 'page' : undefined}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 border border-transparent'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {item.isInProgress && (
                      <span className="text-[10px] font-mono uppercase tracking-wide text-slate-500 dark:text-slate-400 shrink-0">
                        in progress
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Right Selected Month Report */}
          <article
            aria-label={`${report.monthLabel} report`}
            className="lg:col-span-9 print:col-span-12 space-y-5 cadence-report-print-root"
          >
            {/* 1. Cover Card */}
            <section
              className="cadence-report-section cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
              style={!isDoodle ? { borderTop: `3px solid ${coverAccentVar}` } : undefined}
            >
              {isDoodle && (
                <div className="border-b border-slate-200 dark:border-slate-800">
                  <ReportCoverIllustration accentVar={coverAccentVar} />
                </div>
              )}

              <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Monthly Report</span>
                    </span>
                    {report.isInProgress && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-blue-600 dark:text-blue-400 font-medium">
                          in progress (day {report.daysSoFar} of {report.daysInMonth})
                        </span>
                      </>
                    )}
                  </div>

                  <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                    {report.monthLabel}
                  </h2>

                  {report.activeChapter ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300 pt-0.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: coverAccentVar }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        Chapter: {report.activeChapter.name}
                      </span>
                      {report.activeChapter.theme && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {report.activeChapter.theme}
                          </span>
                        </>
                      )}
                      {report.overlappingChapters.length > 1 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            +{report.overlappingChapters.length - 1} other overlapping
                          </span>
                        </>
                      )}
                    </div>
                  ) : (
                    <p className="inline-flex items-center gap-1.5 text-xs cadence-text-muted pt-0.5">
                      <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>No chapter active during this month</span>
                    </p>
                  )}

                  {reportYearlyTheme && (
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: getChapterColorVar(reportYearlyTheme.color) }}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {reportYearlyTheme.year} theme: {reportYearlyTheme.phrase}
                      </span>
                      {reportYearlyTheme.description && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{reportYearlyTheme.description}</span>
                        </>
                      )}
                    </p>
                  )}
                </div>

                <div className="hidden print:block text-right text-xs font-mono text-slate-500">
                  Cadence Monthly Report
                </div>
              </div>
            </section>

            {/* 2. Key Numbers Grid */}
            <section
              aria-label="Key monthly numbers"
              className="cadence-report-section cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Key numbers
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Compared against {formatMonthTitle(getPreviousMonthKey(report.monthKey), 'long')} when prior data exists
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                {report.keyMetrics.map((metric) => {
                  const hasVal = metric.value !== null;
                  return (
                    <div
                      key={metric.id}
                      className="rounded-lg border border-slate-200/80 dark:border-slate-800 px-3.5 py-3 space-y-1.5"
                    >
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                        {metric.label}
                      </p>
                      <p
                        className={`font-mono tabular-nums font-semibold ${
                          hasVal
                            ? 'text-xl text-slate-900 dark:text-slate-100'
                            : 'text-sm cadence-text-muted py-1'
                        }`}
                      >
                        {metric.formattedValue}
                      </p>

                      {metric.deltaStatus === 'compared' && metric.deltaPercent !== null ? (
                        <div
                          className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums font-medium ${
                            metric.deltaDirection === 'up'
                              ? 'cadence-status-success'
                              : metric.deltaDirection === 'down'
                                ? 'cadence-status-danger'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {metric.deltaDirection === 'up' ? (
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : metric.deltaDirection === 'down' ? (
                            <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {metric.deltaPercent > 0
                              ? `+${metric.deltaPercent}%`
                              : `${metric.deltaPercent}%`}{' '}
                            vs prev
                          </span>
                        </div>
                      ) : metric.deltaStatus === 'first-month' ? (
                        <p className="text-[11px] cadence-text-muted">
                          first month
                        </p>
                      ) : (
                        <p className="text-[11px] cadence-text-muted">—</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 3. Rule-Based Highlights */}
            <section
              aria-label="Monthly highlights"
              className="cadence-report-section cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Sparkles
                  className="w-4 h-4 shrink-0"
                  style={{ color: 'var(--cadence-area-people-text)' }}
                  aria-hidden="true"
                />
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Highlights
                </h3>
              </div>

              {report.highlights.length === 0 ? (
                <p className="text-xs cadence-text-muted">
                  Not enough logged activity yet for monthly highlights.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {report.highlights.map((chip) => (
                    <span
                      key={chip.id}
                      className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 font-mono tabular-nums"
                    >
                      {chip.label}
                    </span>
                  ))}
                </div>
              )}
            </section>

            {/* 4. Mood Strip + Study Daily Chart */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
              {/* Mood Strip Mini Calendar */}
              <section
                aria-label="Mood calendar strip"
                className="cadence-report-section md:col-span-5 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Heart
                        className="w-4 h-4 shrink-0"
                        style={{ color: 'var(--cadence-area-mind-text)' }}
                        aria-hidden="true"
                      />
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        Mood strip
                      </h3>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {hoveredMoodCell
                        ? `${formatShortMonthDay(hoveredMoodCell.dateKey)}: ${
                            hoveredMoodCell.rating !== null
                              ? `${formatMoodValue(hoveredMoodCell.rating)} / 10`
                              : hoveredMoodCell.status === 'future'
                                ? 'Upcoming'
                                : 'Unrated'
                          }`
                        : report.moodCalendar.ratedDays > 0 && report.moodCalendar.averageMood !== null
                          ? `Avg ${report.moodCalendar.averageMood.toFixed(1)} / 10 · ${report.moodCalendar.ratedDays} rated`
                          : 'Daily mood calendar'}
                    </p>
                  </div>
                </div>

                {report.moodCalendar.ratedDays === 0 ? (
                  <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-4 py-8 text-center">
                    <p className="text-xs cadence-text-muted">
                      No mood ratings logged this month.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-mono cadence-text-muted">
                      {WEEKDAY_HEADERS.map((w, idx) => (
                        <span key={`${w}-${idx}`}>{w}</span>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-1.5">
                      {Array.from({ length: report.moodCalendar.leadingEmptyDays }).map((_, i) => (
                        <span key={`empty-${i}`} aria-hidden="true" className="aspect-square" />
                      ))}

                      {report.moodCalendar.cells.map((cell) => {
                        const isRated = cell.rating !== null;
                        const isFuture = cell.status === 'future';
                        const bg = isRated
                          ? getMoodScaleColor(cell.rating!)
                          : isFuture
                            ? 'transparent'
                            : 'var(--cadence-mood-empty)';

                        return (
                          <div
                            key={cell.dateKey}
                            onMouseEnter={() => setHoveredMoodDate(cell.dateKey)}
                            onMouseLeave={() => setHoveredMoodDate(null)}
                            title={`${formatShortMonthDay(cell.dateKey)}${
                              isRated ? `: ${formatMoodValue(cell.rating!)}/10` : ''
                            }`}
                            className="aspect-square rounded-md flex items-center justify-center text-[10px] font-mono tabular-nums cursor-default"
                            style={{
                              backgroundColor: bg,
                              border: isFuture
                                ? '1px dashed var(--cadence-mood-future-stroke)'
                                : cell.status === 'today'
                                  ? '1.5px solid var(--cadence-area-study)'
                                  : isHighContrast && !isRated
                                    ? '1px solid var(--cadence-control-border)'
                                    : '1px solid transparent',
                              color: isRated
                                ? getMoodCellInkColor(cell.rating!, isHighContrast)
                                : 'var(--cadence-text-muted)',
                            }}
                          >
                            {cell.dayOfMonth}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              {/* Study Daily Bar Chart */}
              <section
                aria-label="Daily focus hours chart"
                className="cadence-report-section md:col-span-7 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Timer
                        className="w-4 h-4 shrink-0"
                        style={{ color: 'var(--cadence-area-study-text)' }}
                        aria-hidden="true"
                      />
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        Study
                      </h3>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {hoveredStudyBar
                        ? `${formatShortMonthDay(hoveredStudyBar.dateKey)}: ${hoveredStudyBar.hours}h (${hoveredStudyBar.minutes} min)`
                        : report.study.hasData
                          ? `${report.study.totalHours}h total across ${report.study.activeDays} focus ${
                              report.study.activeDays === 1 ? 'day' : 'days'
                            }`
                          : 'Daily focus hours'}
                    </p>
                  </div>

                  {report.study.hasData && (
                    <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {report.study.totalHours}h
                    </span>
                  )}
                </div>

                {!report.study.hasData ? (
                  <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-4 py-8 text-center">
                    <p className="text-xs cadence-text-muted">
                      No focus sessions logged this month.
                    </p>
                  </div>
                ) : (
                  (() => {
                    const bars = report.study.dailyBars;
                    const svgW = 520;
                    const svgH = 160;
                    const padTop = 12;
                    const padBottom = 22;
                    const plotH = svgH - padTop - padBottom;
                    const slotW = svgW / bars.length;
                    const barW = Math.max(5, slotW * 0.65);

                    return (
                      <svg
                        viewBox={`0 0 ${svgW} ${svgH}`}
                        className="w-full h-40 overflow-visible"
                        role="img"
                        aria-label={`Daily focus hours for ${report.monthLabel}`}
                      >
                        <line
                          x1={0}
                          y1={padTop + plotH}
                          x2={svgW}
                          y2={padTop + plotH}
                          stroke="var(--cadence-svg-gridline)"
                          strokeWidth="1"
                        />

                        {bars.map((bar, idx) => {
                          const ratio = Math.min(1, bar.hours / report.study.maxHours);
                          const barH = bar.minutes > 0 ? Math.max(4, ratio * plotH) : 2;
                          const x = idx * slotW + (slotW - barW) / 2;
                          const y = padTop + plotH - barH;
                          const isHovered = hoveredStudyDay === bar.dayOfMonth;
                          const showLabel =
                            bar.dayOfMonth === 1 ||
                            bar.dayOfMonth % 5 === 0 ||
                            bar.dayOfMonth === bars.length;

                          return (
                            <g
                              key={bar.dateKey}
                              onMouseEnter={() => setHoveredStudyDay(bar.dayOfMonth)}
                              onMouseLeave={() => setHoveredStudyDay(null)}
                              className="cursor-pointer"
                            >
                              <rect
                                x={idx * slotW}
                                y={0}
                                width={slotW}
                                height={svgH}
                                fill="transparent"
                              />
                              <rect
                                x={x}
                                y={y}
                                width={barW}
                                height={barH}
                                rx={Math.min(3, barW / 2)}
                                fill={
                                  bar.minutes > 0
                                    ? 'var(--cadence-area-study)'
                                    : 'var(--cadence-svg-gridline)'
                                }
                                opacity={isHovered ? 1 : bar.minutes === 0 ? 0.45 : 0.88}
                              />
                              {showLabel && (
                                <text
                                  x={idx * slotW + slotW / 2}
                                  y={svgH - 5}
                                  textAnchor="middle"
                                  fontSize="9.5"
                                  fill="var(--cadence-text-muted)"
                                  className="font-mono"
                                >
                                  {bar.dayOfMonth}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </svg>
                    );
                  })()
                )}
              </section>
            </div>

            {/* 5. Journal + Body Summaries */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Journal Summary (counts/dates only; no entry text) */}
              <section
                aria-label="Monthly journal summary"
                className="cadence-report-section cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <BookOpen
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--cadence-area-mind-text)' }}
                    aria-hidden="true"
                  />
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Journal
                  </h3>
                </div>

                {!report.journal.hasData ? (
                  <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-4 py-6 text-center">
                    <p className="text-xs cadence-text-muted">
                      No journal entries recorded this month.
                    </p>
                  </div>
                ) : (
                  <dl className="grid grid-cols-3 gap-3 pt-1">
                    <div>
                      <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                        Days written
                      </dt>
                      <dd className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {report.journal.entriesWritten}
                        <span className="text-xs font-normal cadence-text-muted">
                          /{report.journal.daysSoFar}
                        </span>
                      </dd>
                    </div>

                    <div>
                      <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                        Longest streak
                      </dt>
                      <dd className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {report.journal.longestStreak}d
                      </dd>
                    </div>

                    <div>
                      <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                        Most words
                      </dt>
                      <dd className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                        {report.journal.mostWordsDay
                          ? `${formatShortMonthDay(report.journal.mostWordsDay.dateKey)} · ${report.journal.mostWordsDay.words.toLocaleString()}w`
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                )}
              </section>

              {/* Body Summary */}
              <section
                aria-label="Monthly body summary"
                className="cadence-report-section cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Footprints
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--cadence-area-body-text)' }}
                    aria-hidden="true"
                  />
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Body
                  </h3>
                </div>

                {!report.body.hasData ? (
                  <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-4 py-6 text-center">
                    <p className="text-xs cadence-text-muted">
                      No steps or walk activity logged this month.
                    </p>
                  </div>
                ) : (
                  <dl className="grid grid-cols-3 gap-3 pt-1">
                    <div>
                      <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                        Active days
                      </dt>
                      <dd className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {report.body.loggedDays}
                        <span className="text-xs font-normal cadence-text-muted">
                          /{report.body.daysSoFar}
                        </span>
                      </dd>
                    </div>

                    <div>
                      <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                        Walk minutes
                      </dt>
                      <dd className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {report.body.totalWalkMinutes > 0
                          ? `${report.body.totalWalkMinutes.toLocaleString()}m`
                          : '—'}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                        Best steps day
                      </dt>
                      <dd className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                        {report.body.bestStepsDay
                          ? `${formatShortMonthDay(report.body.bestStepsDay.dateKey)} · ${report.body.bestStepsDay.steps.toLocaleString()}`
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                )}
              </section>
            </div>

            {/* 5b. Money Summary */}
            <section
              aria-label="Monthly money summary"
              className="cadence-report-section cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wallet
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--cadence-area-people-text)' }}
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Money
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Monthly spending, income, and savings activity
                    </p>
                  </div>
                </div>
                {report.money.hasData && report.money.topCategory && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Top spend: {report.money.topCategory.category} ·{' '}
                    {formatMoney(report.money.topCategory.amount, moneyCurrency)}
                  </span>
                )}
              </div>

              {!report.money.hasData ? (
                <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-4 py-6 text-center">
                  <p className="text-xs cadence-text-muted">
                    No expenses, income, or savings entries logged this month.
                  </p>
                </div>
              ) : (
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
                  <div>
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                      Spending
                    </dt>
                    <dd className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatMoney(report.money.spending, moneyCurrency)}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                      Goal savings
                    </dt>
                    <dd className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatMoney(report.money.savedIntoGoals, moneyCurrency)}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                      Income
                    </dt>
                    <dd className="font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatMoney(report.money.income, moneyCurrency)}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                      Net cashflow
                    </dt>
                    <dd
                      className={`font-mono tabular-nums text-lg font-semibold mt-0.5 ${
                        report.money.net >= 0
                          ? 'cadence-status-success'
                          : 'cadence-status-danger'
                      }`}
                    >
                      {report.money.net > 0 ? '+' : ''}
                      {formatMoney(report.money.net, moneyCurrency)}
                    </dd>
                  </div>
                </dl>
              )}
            </section>

            {/* 6. Monthly Life Areas Pulse */}
            <section
              aria-label="Life areas pulse for the month"
              className="cadence-report-section cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Areas
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Average monthly pulse across your six life areas
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3.5">
                {report.areaPulses.map((area) => {
                  const hasScore = area.hasData && area.score !== null;
                  return (
                    <div key={area.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200 min-w-0">
                          <span
                            style={{
                              color: hasScore
                                ? area.textColorVar
                                : 'var(--cadence-area-muted-text)',
                            }}
                          >
                            <LifeAreaIcon areaId={area.id} className="w-3.5 h-3.5" />
                          </span>
                          <span className="truncate">{area.label}</span>
                        </span>

                        <span className="inline-flex items-center gap-2 font-mono tabular-nums shrink-0">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {area.summaryLabel}
                          </span>
                          <span
                            className={`font-semibold ${
                              hasScore
                                ? 'text-slate-900 dark:text-slate-100'
                                : 'cadence-text-muted'
                            }`}
                          >
                            {hasScore ? `${area.score}` : '—'}
                          </span>
                        </span>
                      </div>

                      <div
                        className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                        role="progressbar"
                        aria-label={`${area.label} monthly pulse`}
                        aria-valuenow={hasScore && area.score !== null ? area.score : 0}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{
                            width: `${hasScore && area.score !== null ? Math.max(3, area.score) : 0}%`,
                            backgroundColor: hasScore
                              ? area.colorVar
                              : 'var(--cadence-area-muted)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </article>
        </div>
      )}
    </div>
  );
}
