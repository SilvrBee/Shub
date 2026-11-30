import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { FocusSession, FocusTimerMode } from '../../types/dashboard';
import {
  FocusRhythmInsights,
  formatFocusSessionNote,
  parseFocusSessionNote,
} from '../../utils/focusAnalyticsUtils';
import { isCompletedWorkSession, isFocusWorkSession } from '../../utils/focusUtils';
import { deriveForestPlants } from '../../utils/forestUtils';
import { EmptyStateIllustration } from '../EmptyStateIllustration';
import { StatsForest } from '../StatsForest';

export type SecondaryDrawerTab = 'log' | 'stats' | 'forest';
type SessionLogFilter = 'all' | 'work' | 'breaks' | 'cancelled';

interface FocusStudioDeckProps {
  focusSessions: FocusSession[];
  todayKey: string;
  insights: FocusRhythmInsights;
  drawerTab: SecondaryDrawerTab | null;
  onChangeDrawerTab: (tab: SecondaryDrawerTab | null) => void;
  reducedMotion?: boolean;
  onUpdateSessionNote?: (sessionId: string, note: string) => void;
  onDeleteFocusSession?: (sessionId: string) => void;
}

function formatModeText(mode?: FocusTimerMode): string {
  if (mode === 'pomodoro') return 'Pomodoro';
  if (mode === 'custom') return 'Custom';
  if (mode === 'stopwatch') return 'Stopwatch';
  if (mode === 'just-5') return 'Just 5m';
  return 'Focus';
}

function formatClockTime(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

export function FocusStudioDeck({
  focusSessions,
  todayKey,
  insights,
  drawerTab,
  onChangeDrawerTab,
  reducedMotion = false,
  onUpdateSessionNote,
  onDeleteFocusSession,
}: FocusStudioDeckProps) {
  const [logFilter, setLogFilter] = useState<SessionLogFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const forestPlantCount = useMemo(
    () => deriveForestPlants(focusSessions).length,
    [focusSessions]
  );

  const filteredSessions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const sorted = [...focusSessions].sort((a, b) =>
      b.completedAt.localeCompare(a.completedAt)
    );
    return sorted
      .filter((s) => {
        if (logFilter === 'work' && !isCompletedWorkSession(s)) return false;
        if (logFilter === 'breaks' && s.type !== 'break') return false;
        if (logFilter === 'cancelled' && s.status !== 'cancelled') return false;
        if (query) {
          const haystack = `${s.label} ${s.note ?? ''} ${s.dateKey}`.toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        return true;
      })
      .slice(0, 40);
  }, [focusSessions, logFilter, searchQuery]);

  const maxChartMinutes = Math.max(
    60,
    ...insights.weeklySeries.map((d) => d.totalMinutes)
  );

  const toggleDrawerTab = (tab: SecondaryDrawerTab) => {
    onChangeDrawerTab(drawerTab === tab ? null : tab);
  };

  return (
    <section
      aria-label="Focus activity shelf"
      className="editorial-rise editorial-rise-3 cadence-card bg-[var(--cadence-bg-card)] border border-[var(--cadence-border-color)] rounded-xl overflow-hidden"
    >
      {/* Clean Tab Strip */}
      <div className="px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-900/35">
        <div
          role="tablist"
          aria-label="Secondary focus views"
          className="flex flex-wrap items-center gap-1"
        >
          {(
            [
              {
                id: 'stats' as const,
                label: '7-Day Stats',
                meta: `${(insights.weeklyMinutes / 60).toFixed(1)}h`,
              },
              {
                id: 'log' as const,
                label: 'Session Log',
                meta: `${focusSessions.length}`,
              },
              {
                id: 'forest' as const,
                label: 'Forest',
                meta: `${forestPlantCount}`,
              },
            ]
          ).map((tab) => {
            const active = drawerTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => toggleDrawerTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-[#121927] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-65">
                  {tab.meta}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onChangeDrawerTab(drawerTab ? null : 'stats')}
          aria-expanded={drawerTab !== null}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors whitespace-nowrap shrink-0"
        >
          <span>{drawerTab ? 'Hide' : 'Expand'}</span>
          {drawerTab ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Tab 1: 7-Day Stats + 28-Day Heatmap + Rhythm Insights */}
      {drawerTab === 'stats' && (
        <div className="border-t border-[var(--cadence-border-color)] p-5 sm:p-6 space-y-6">
          {/* 4-column unboxed KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-[var(--cadence-border-subtle)]">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Focused Today</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
                {insights.todayMinutes} min
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Past 7 Days</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
                {(insights.weeklyMinutes / 60).toFixed(1)}h ({insights.dailyAverageMinutes}m/d)
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Avg Block</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
                {insights.averageBlockMinutes} min
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Completion Rate</p>
              <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
                {insights.completionRatePct}%
                {insights.peakWindowLabel && (
                  <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                    · Peak {insights.peakWindowLabel}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* 7-Day Bar Breakdown */}
            <div className="lg:col-span-7">
              <div className="flex items-center justify-between gap-2 mb-3">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  7-Day Focus Output
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Completed &amp; partial work (breaks excluded)
                </p>
              </div>
              <div className="grid grid-cols-7 gap-2.5 items-end h-36 pt-2">
                {insights.weeklySeries.map((day) => {
                  const totalH =
                    day.totalMinutes > 0
                      ? Math.max(8, Math.round((day.totalMinutes / maxChartMinutes) * 100))
                      : 4;
                  const completedRatio =
                    day.totalMinutes > 0 ? day.completedMinutes / day.totalMinutes : 1;
                  const isToday = day.dateKey === todayKey;
                  return (
                    <div
                      key={day.dateKey}
                      className="flex flex-col items-center h-full justify-end gap-1.5"
                    >
                      <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                        {day.totalMinutes}m
                      </span>
                      <div className="w-full max-w-[34px] flex-1 flex items-end">
                        <div
                          className="w-full rounded-t-md overflow-hidden flex flex-col justify-end bg-slate-200/80 dark:bg-slate-800/80"
                          style={{ height: `${totalH}%` }}
                          title={`${day.label}: ${day.completedMinutes}m completed${
                            day.cancelledMinutes > 0
                              ? `, ${day.cancelledMinutes}m partial`
                              : ''
                          }`}
                        >
                          {day.cancelledMinutes > 0 && (
                            <div
                              className="w-full bg-amber-400/80 dark:bg-amber-500/70"
                              style={{ height: `${Math.round((1 - completedRatio) * 100)}%` }}
                            />
                          )}
                          <div
                            className={`w-full flex-1 ${
                              day.totalMinutes === 0
                                ? 'bg-slate-200 dark:bg-slate-800'
                                : isToday
                                  ? 'bg-blue-600 dark:bg-blue-500'
                                  : 'bg-blue-500/70 dark:bg-blue-400/65'
                            }`}
                          />
                        </div>
                      </div>
                      <span
                        className={`text-[11px] ${
                          isToday
                            ? 'font-semibold text-blue-600 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 28-Day Consistency Grid */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  28-Day Rhythm
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Best streak {insights.streak.bestStreakDays}d
                </p>
              </div>
              <div
                className="grid grid-cols-7 gap-1.5"
                role="img"
                aria-label="28-day focus consistency grid"
              >
                {insights.heatmapDays.map((day) => {
                  const tone =
                    day.level === 0
                      ? 'bg-slate-100 dark:bg-slate-800/70'
                      : day.level === 1
                        ? 'bg-blue-200 dark:bg-blue-900/60'
                        : day.level === 2
                          ? 'bg-blue-400/75 dark:bg-blue-700/80'
                          : day.level === 3
                            ? 'bg-blue-500 dark:bg-blue-500'
                            : 'bg-blue-700 dark:bg-blue-400';
                  return (
                    <div
                      key={day.dateKey}
                      title={`${day.label}: ${day.minutes}m (${day.sessions} sessions)`}
                      className={`h-6 rounded ${tone} ${
                        day.dateKey === todayKey
                          ? 'ring-1 ring-offset-1 ring-blue-600 dark:ring-blue-400 dark:ring-offset-slate-900'
                          : ''
                      }`}
                    />
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>4 weeks ago</span>
                <span>Today</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Searchable Session Log */}
      {drawerTab === 'log' && (
        <div className="border-t border-[var(--cadence-border-color)]">
          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cadence-border-subtle)]">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {insights.completedCount} completed · {insights.breakCount} breaks ·{' '}
                {insights.cancelledWorkCount} cancelled
              </p>

              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search sessions..."
                  aria-label="Search focus sessions"
                  className="pl-8 pr-3 py-1 rounded-md text-xs bg-[var(--cadence-bg-input)] border border-[var(--cadence-border-color)] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400 w-44"
                />
              </div>
            </div>

            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'work', label: 'Work' },
                  { id: 'breaks', label: 'Breaks' },
                  { id: 'cancelled', label: 'Cancelled' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLogFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    logFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredSessions.length === 0 ? (
            <EmptyStateIllustration
              kind="focus"
              title={
                searchQuery.trim()
                  ? 'No matching sessions found'
                  : logFilter === 'all'
                    ? 'No focus sessions recorded yet'
                    : `No ${logFilter} sessions yet`
              }
              description="Start a Pomodoro, custom block, stopwatch, or 5-minute sprint above to begin tracking."
            />
          ) : (
            <ul className="divide-y divide-[var(--cadence-border-subtle)] max-h-[380px] overflow-y-auto">
              {filteredSessions.map((session) => {
                const isBreak = session.type === 'break';
                const isCancelled = session.status === 'cancelled';
                const isEditingNote = editingNoteId === session.id;
                const isConfirmDelete = confirmDeleteId === session.id;
                const parsedNote = parseFocusSessionNote(session.note);

                return (
                  <li
                    key={session.id}
                    className="px-5 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {session.label}
                          </p>
                          {isBreak && (
                            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                              · Break
                            </span>
                          )}
                          {isCancelled && (
                            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                              · Cancelled
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                          <span>{session.dateKey}</span>
                          {session.completedAt && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatClockTime(session.completedAt)}</span>
                            </>
                          )}
                          {session.mode && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatModeText(session.mode)}</span>
                            </>
                          )}
                          {parsedNote.rating !== null && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                                <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                                <span>{parsedNote.rating}/5</span>
                              </span>
                            </>
                          )}
                          {parsedNote.distractions !== null && parsedNote.distractions > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{parsedNote.distractions} mind drifts</span>
                            </>
                          )}
                        </p>

                        {!isEditingNote && parsedNote.text && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                            {parsedNote.text}
                          </p>
                        )}

                        {isEditingNote && (
                          <div className="mt-2 flex items-center gap-2">
                            <input
                              type="text"
                              maxLength={900}
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              placeholder="Optional session note..."
                              className="flex-1 px-2.5 py-1 rounded text-xs bg-[var(--cadence-bg-input)] border border-[var(--cadence-border-color)] text-slate-900 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const merged = formatFocusSessionNote(
                                  noteDraft,
                                  parsedNote.rating,
                                  parsedNote.distractions
                                );
                                onUpdateSessionNote?.(session.id, merged);
                                setEditingNoteId(null);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 whitespace-nowrap"
                            >
                              <Check className="w-3 h-3" />
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              className="px-2 py-1 rounded text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono tabular-nums text-xs font-semibold ${
                            isBreak
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : isCancelled
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {session.minutes} min
                        </span>

                        {onUpdateSessionNote && !isEditingNote && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(session.id);
                              setNoteDraft(parsedNote.text);
                              setConfirmDeleteId(null);
                            }}
                            className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 px-1.5 py-0.5 rounded whitespace-nowrap"
                          >
                            {parsedNote.text ? 'Edit' : 'Note'}
                          </button>
                        )}

                        {onDeleteFocusSession &&
                          (!isConfirmDelete ? (
                            <button
                              type="button"
                              aria-label={`Delete ${session.label}`}
                              onClick={() => setConfirmDeleteId(session.id)}
                              className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          ) : (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteFocusSession(session.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-0.5 rounded text-[11px] font-medium text-white bg-rose-600 hover:bg-rose-700 whitespace-nowrap"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-0.5 rounded text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
                              >
                                Keep
                              </button>
                            </div>
                          ))}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Tab 3: Focus Forest (Lazy-mounted when selected) */}
      {drawerTab === 'forest' && (
        <div className="border-t border-[var(--cadence-border-color)] p-5 sm:p-6">
          <StatsForest
            embedded
            focusSessions={focusSessions}
            reducedMotion={reducedMotion}
          />
        </div>
      )}
    </section>
  );
}
