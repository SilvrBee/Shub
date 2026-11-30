import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  Coffee,
  Flag,
  Play,
  Plus,
  SlidersHorizontal,
  Square,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { formatDateKey, getTodayKey } from '../data/initialData';
import { useDoodleCelebratePulse, useIsDoodleTheme } from '../hooks/useCadenceStyle';
import {
  AppStyleId,
  DEFAULT_FOCUS_SETTINGS,
  DashboardView,
  FocusPhase,
  FocusSession,
  FocusSettings,
  FocusTimerMode,
} from '../types/dashboard';
import {
  FOCUS_EXTEND_MINUTES,
  FOCUS_GIVE_UP_MIN_LOG_SECONDS,
  FOCUS_JUST_5_MINUTES,
  computeTimerSnapshot,
  defaultLabelForPhase,
  formatTimerClock,
  getCompletedFocusCount,
  getFocusTotalMinutes,
  getPhaseDurationMinutes,
  isCompletedWorkSession,
  isFocusWorkSession,
  resolveNextPomodoroPhase,
} from '../utils/focusUtils';
import { playFocusChime } from '../utils/notificationSound';
import { DoodleHeaderScene, DoodleMascot } from './DoodleKit';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import { FocusLivePlant } from './FocusLivePlant';

export type FocusNotificationPermission = NotificationPermission | 'unsupported';

export interface LastFocusOutcome {
  session: FocusSession;
  mode: FocusTimerMode;
  phase: FocusPhase;
  intention: string;
  caughtUpOffline?: boolean;
  autoStartedNext?: FocusPhase | null;
  dismissed?: boolean;
}

interface FocusViewProps {
  focusSessions: FocusSession[];
  focusSettings?: FocusSettings;
  nowMs?: number;
  lastOutcome?: LastFocusOutcome | null;
  notificationPermission?: FocusNotificationPermission;
  defaultFocusMinutes?: 15 | 25 | 50;
  defaultFocusLabel?: string;
  style?: AppStyleId;
  reducedMotion?: boolean;
  onUpdateFocusSettings?: (patch: Partial<FocusSettings>) => void;
  onStartFocusSession?: (params: {
    mode: FocusTimerMode;
    phase: FocusPhase;
    targetDurationSeconds: number | null;
    intention: string;
  }) => void;
  onUpdateActiveIntention?: (intention: string) => void;
  onStopStopwatchComplete?: () => void;
  onGiveUpActiveSession?: () => void;
  onExtendLastOutcome?: () => void;
  onDismissLastOutcome?: () => void;
  onContinueFromJustFive?: (choice: 'extend-5' | 'work-20' | 'stopwatch') => void;
  onUpdateSessionNote?: (sessionId: string, note: string) => void;
  onDeleteFocusSession?: (sessionId: string) => void;
  onRequestNotificationPermission?: () => void;
  // Optional fallback callback preserved for isolated/legacy test harnesses
  onCompleteFocusSession?: (minutes: number, label: string) => void;
}

const MODE_OPTIONS: Array<{ id: FocusTimerMode; label: string }> = [
  { id: 'pomodoro', label: 'Pomodoro' },
  { id: 'custom', label: 'Custom' },
  { id: 'stopwatch', label: 'Stopwatch' },
  { id: 'just-5', label: 'Just 5 min' },
];

const CUSTOM_PRESETS = [15, 30, 45, 60, 90];

type SessionLogFilter = 'all' | 'work' | 'breaks' | 'cancelled';

function formatPhaseTitle(mode: FocusTimerMode, phase: FocusPhase): string {
  if (phase === 'short-break') return 'Short Break';
  if (phase === 'long-break') return 'Long Break';
  if (mode === 'stopwatch') return 'Stopwatch Focus';
  if (mode === 'just-5') return 'Just 5 Minutes';
  if (mode === 'custom') return 'Custom Focus';
  return 'Pomodoro Work';
}

function formatModeBadge(mode?: FocusTimerMode): string {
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

export function FocusView({
  focusSessions,
  focusSettings = DEFAULT_FOCUS_SETTINGS,
  nowMs: externalNowMs,
  lastOutcome = null,
  notificationPermission = 'default',
  defaultFocusMinutes = 25,
  defaultFocusLabel = 'Deep work sprint',
  style = 'classic',
  reducedMotion = false,
  onUpdateFocusSettings,
  onStartFocusSession,
  onUpdateActiveIntention,
  onStopStopwatchComplete,
  onGiveUpActiveSession,
  onExtendLastOutcome,
  onDismissLastOutcome,
  onContinueFromJustFive,
  onUpdateSessionNote,
  onDeleteFocusSession,
  onRequestNotificationPermission,
  onCompleteFocusSession,
}: FocusViewProps) {
  const isDoodle = useIsDoodleTheme();
  const isDoodleCelebrating = useDoodleCelebratePulse(1800);
  const todayKey = getTodayKey();
  const nowMs = externalNowMs ?? Date.now();

  const activeSession = focusSettings.activeSession;
  const isRunning = activeSession !== null;

  const [selectedMode, setSelectedMode] = useState<FocusTimerMode>('pomodoro');
  const [selectedPhase, setSelectedPhase] = useState<FocusPhase>('work');
  const [intentionDraft, setIntentionDraft] = useState<string>(defaultFocusLabel);
  const [showPomodoroConfig, setShowPomodoroConfig] = useState(false);
  const [confirmingGiveUp, setConfirmingGiveUp] = useState(false);
  const [giveUpMessage, setGiveUpMessage] = useState<string | null>(null);
  const [recentWiltedPlant, setRecentWiltedPlant] = useState<{
    sessionId: string;
    elapsedSeconds: number;
    targetDurationSeconds: number | null;
  } | null>(null);
  const [logFilter, setLogFilter] = useState<SessionLogFilter>('all');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Sync draft intention from Planner quick-start prefill when idle
  useEffect(() => {
    if (!isRunning && defaultFocusLabel) {
      setIntentionDraft(defaultFocusLabel);
    }
  }, [defaultFocusLabel, isRunning]);

  // Reflect active session mode/phase & clear give-up confirmation when session ends
  useEffect(() => {
    if (activeSession) {
      setSelectedMode(activeSession.mode);
      setSelectedPhase(activeSession.phase);
      setIntentionDraft(activeSession.intention);
      setGiveUpMessage(null);
      setRecentWiltedPlant(null);
    } else {
      setConfirmingGiveUp(false);
    }
  }, [activeSession?.id]);

  // Suggest next Pomodoro phase automatically when the previous phase finishes (manual next mode)
  useEffect(() => {
    if (isRunning || !lastOutcome || lastOutcome.dismissed) return;
    if (lastOutcome.mode === 'pomodoro' && !focusSettings.pomodoroAutoStartNext) {
      const next = resolveNextPomodoroPhase(
        lastOutcome.phase,
        focusSettings.pomodoroCompletedInCycle,
        focusSettings.pomodoroLongBreakInterval
      );
      setSelectedMode('pomodoro');
      setSelectedPhase(next);
    }
  }, [
    isRunning,
    lastOutcome,
    focusSettings.pomodoroAutoStartNext,
    focusSettings.pomodoroCompletedInCycle,
    focusSettings.pomodoroLongBreakInterval,
  ]);

  const effectiveMode: FocusTimerMode = activeSession ? activeSession.mode : selectedMode;
  const effectivePhase: FocusPhase = activeSession ? activeSession.phase : selectedPhase;

  const activeSnapshot = useMemo(
    () => (activeSession ? computeTimerSnapshot(activeSession, nowMs) : null),
    [activeSession, nowMs]
  );

  const idleDurationMinutes = useMemo(() => {
    if (effectiveMode === 'stopwatch') return 0;
    return getPhaseDurationMinutes(effectiveMode, effectivePhase, focusSettings);
  }, [effectiveMode, effectivePhase, focusSettings]);

  const displayClock = useMemo(() => {
    if (!activeSession || !activeSnapshot) {
      if (effectiveMode === 'stopwatch') return '00:00';
      return formatTimerClock(idleDurationMinutes * 60);
    }
    if (activeSnapshot.remainingSeconds !== null) {
      return formatTimerClock(activeSnapshot.remainingSeconds);
    }
    return formatTimerClock(activeSnapshot.elapsedSeconds);
  }, [activeSession, activeSnapshot, effectiveMode, idleDurationMinutes]);

  const progress = activeSnapshot ? activeSnapshot.progress : 0;

  // Metrics (breaks NEVER count in focus totals; cancelled work counts minutes but NOT completed sessions)
  const todayMinutes = useMemo(
    () => getFocusTotalMinutes(focusSessions.filter((s) => s.dateKey === todayKey)),
    [focusSessions, todayKey]
  );

  const weeklyChartData = useMemo(() => {
    const days: { dateKey: string; label: string; minutes: number }[] = [];
    for (let offset = -6; offset <= 0; offset++) {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      const key = formatDateKey(d);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      const minutes = getFocusTotalMinutes(
        focusSessions.filter((s) => s.dateKey === key)
      );
      days.push({ dateKey: key, label, minutes });
    }
    return days;
  }, [focusSessions]);

  const weeklyMinutes = useMemo(
    () => weeklyChartData.reduce((sum, d) => sum + d.minutes, 0),
    [weeklyChartData]
  );

  const completedCount = useMemo(
    () => getCompletedFocusCount(focusSessions),
    [focusSessions]
  );

  const maxChartMinutes = Math.max(60, ...weeklyChartData.map((d) => d.minutes));

  const filteredSessions = useMemo(() => {
    const sorted = [...focusSessions].sort((a, b) =>
      b.completedAt.localeCompare(a.completedAt)
    );
    return sorted
      .filter((s) => {
        if (logFilter === 'work') return isCompletedWorkSession(s);
        if (logFilter === 'breaks') return s.type === 'break';
        if (logFilter === 'cancelled') return s.status === 'cancelled';
        return true;
      })
      .slice(0, 30);
  }, [focusSessions, logFilter]);

  const cycleInterval = Math.max(2, Math.min(12, focusSettings.pomodoroLongBreakInterval));
  const cycleCountMod =
    focusSettings.pomodoroCompletedInCycle > 0 &&
    focusSettings.pomodoroCompletedInCycle % cycleInterval === 0 &&
    effectivePhase === 'long-break'
      ? cycleInterval
      : focusSettings.pomodoroCompletedInCycle % cycleInterval;

  const handleStartCurrent = (
    overrideMode?: FocusTimerMode,
    overridePhase?: FocusPhase
  ) => {
    const m = overrideMode ?? selectedMode;
    const p: FocusPhase = overridePhase ?? (m === 'pomodoro' ? selectedPhase : 'work');
    setSelectedMode(m);
    setSelectedPhase(p);
    setGiveUpMessage(null);
    setConfirmingGiveUp(false);

    const mins =
      m === 'stopwatch'
        ? null
        : m === 'just-5'
          ? FOCUS_JUST_5_MINUTES
          : m === 'custom'
            ? focusSettings.customMinutes
            : p === 'short-break'
              ? focusSettings.pomodoroShortBreakMinutes
              : p === 'long-break'
                ? focusSettings.pomodoroLongBreakMinutes
                : focusSettings.pomodoroWorkMinutes || defaultFocusMinutes;

    const cleanIntention = intentionDraft.trim() || defaultLabelForPhase(m, p);

    if (onStartFocusSession) {
      onStartFocusSession({
        mode: m,
        phase: p,
        targetDurationSeconds: mins !== null ? mins * 60 : null,
        intention: cleanIntention,
      });
    } else if (onCompleteFocusSession && mins !== null) {
      onCompleteFocusSession(mins, cleanIntention);
    }
  };

  const handleConfirmGiveUp = () => {
    if (!activeSession || !activeSnapshot) return;
    const elapsed = activeSnapshot.elapsedSeconds;
    setConfirmingGiveUp(false);
    if (activeSession.phase === 'work') {
      setRecentWiltedPlant({
        sessionId: activeSession.id,
        elapsedSeconds: elapsed,
        targetDurationSeconds: activeSession.targetDurationSeconds,
      });
    }
    if (elapsed < FOCUS_GIVE_UP_MIN_LOG_SECONDS) {
      setGiveUpMessage('Stopped within the first 60 seconds — nothing logged.');
    } else {
      const mins = Math.max(1, Math.min(600, Math.round(elapsed / 60)));
      setGiveUpMessage(
        activeSession.phase === 'work'
          ? `Ended early — ${mins} min logged as cancelled and added to focus totals.`
          : `Break ended early (${mins} min logged as cancelled break).`
      );
    }
    onGiveUpActiveSession?.();
  };

  const handlePatchSettings = (patch: Partial<FocusSettings>) => {
    onUpdateFocusSettings?.(patch);
  };

  const showEndBanner =
    lastOutcome && !lastOutcome.dismissed && !isRunning;

  const nextPomodoroSuggestion = useMemo(() => {
    if (!lastOutcome || lastOutcome.mode !== 'pomodoro') return null;
    const nextPhase = resolveNextPomodoroPhase(
      lastOutcome.phase,
      focusSettings.pomodoroCompletedInCycle,
      focusSettings.pomodoroLongBreakInterval
    );
    const nextMins = getPhaseDurationMinutes('pomodoro', nextPhase, focusSettings);
    return {
      phase: nextPhase,
      minutes: nextMins,
      label:
        nextPhase === 'short-break'
          ? `Start Short Break (${nextMins}m)`
          : nextPhase === 'long-break'
            ? `Start Long Break (${nextMins}m)`
            : `Start Work (${nextMins}m)`,
    };
  }, [lastOutcome, focusSettings]);

  const startTimeFormatted = activeSession
    ? new Date(activeSession.startTimestampMs).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;
  const endTimeFormatted =
    activeSnapshot?.endTimestampMs !== null && activeSnapshot?.endTimestampMs !== undefined
      ? new Date(activeSnapshot.endTimestampMs).toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;

  return (
    <div className="space-y-6">
      {/* Editorial Page Header */}
      <div className="editorial-rise editorial-rise-1 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="editorial-kicker">
            <span className="editorial-marker" aria-hidden="true">
              CHRONOMETER
            </span>
            <span className="editorial-kicker-text">Deep Work</span>
          </span>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Focus
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Unpaused deep-work blocks across Pomodoro, custom timers, stopwatch, and quick 5-minute starts
          </p>
        </div>

        {isDoodle && (
          <DoodleHeaderScene
            tab={DashboardView.Focus}
            mascotOverride={
              isDoodleCelebrating || showEndBanner ? 'celebrating' : isRunning ? 'focused' : 'idle'
            }
          />
        )}
      </div>

      {/* Summary KPI Strip */}
      <section
        aria-label="Focus Metrics Summary"
        className="editorial-rise editorial-rise-2 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800"
      >
        <div className="aurora-kpi-card p-5">
          <p className="editorial-kpi-label text-xs font-medium text-slate-500 dark:text-slate-400">
            Focused Today
          </p>
          <p className="editorial-kpi-value mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {todayMinutes} min
          </p>
        </div>
        <div className="aurora-kpi-card p-5">
          <p className="editorial-kpi-label text-xs font-medium text-slate-500 dark:text-slate-400">
            Past 7 Days
          </p>
          <p className="editorial-kpi-value mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {(weeklyMinutes / 60).toFixed(1)}h
          </p>
        </div>
        <div className="aurora-kpi-card p-5">
          <p className="editorial-kpi-label text-xs font-medium text-slate-500 dark:text-slate-400">
            Completed Sessions
          </p>
          <p className="editorial-kpi-value mt-2 font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {completedCount}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Focal Chronometer */}
        <div className="lg:col-span-6 space-y-6">
          <section className="editorial-rise editorial-rise-3 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            {/* Mode Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div
                role="tablist"
                aria-label="Focus Timer Modes"
                className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg"
              >
                {MODE_OPTIONS.map((mode) => {
                  const selected = effectiveMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      disabled={isRunning}
                      onClick={() => {
                        setSelectedMode(mode.id);
                        if (mode.id !== 'pomodoro') setSelectedPhase('work');
                        setGiveUpMessage(null);
                      }}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                        selected
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              {!isRunning && effectiveMode !== 'just-5' && (
                <button
                  type="button"
                  onClick={() => handleStartCurrent('just-5', 'work')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Just 5 minutes</span>
                </button>
              )}
            </div>

            {/* Mode-Specific Controls (Idle) */}
            {!isRunning && effectiveMode === 'pomodoro' && (
              <div className="mb-5 pb-4 border-b border-slate-100 dark:border-slate-800/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        {
                          id: 'work' as const,
                          label: `Work · ${focusSettings.pomodoroWorkMinutes}m`,
                        },
                        {
                          id: 'short-break' as const,
                          label: `Short Break · ${focusSettings.pomodoroShortBreakMinutes}m`,
                        },
                        {
                          id: 'long-break' as const,
                          label: `Long Break · ${focusSettings.pomodoroLongBreakMinutes}m`,
                        },
                      ]
                    ).map((ph) => (
                      <button
                        key={ph.id}
                        type="button"
                        onClick={() => setSelectedPhase(ph.id)}
                        className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border transition-colors whitespace-nowrap ${
                          selectedPhase === ph.id
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700 font-semibold'
                            : 'bg-slate-50 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {ph.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowPomodoroConfig((v) => !v)}
                    aria-expanded={showPomodoroConfig}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Intervals</span>
                  </button>
                </div>

                {/* Cycle progress strip */}
                <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-1.5" aria-label="Pomodoro cycle progress">
                    {Array.from({ length: cycleInterval }).map((_, idx) => (
                      <span
                        key={idx}
                        className={`h-1.5 w-4 rounded-sm transition-colors ${
                          idx < cycleCountMod
                            ? 'bg-blue-600 dark:bg-blue-400'
                            : 'bg-slate-200 dark:bg-slate-800'
                        }`}
                      />
                    ))}
                    <span className="ml-1 font-mono tabular-nums">
                      {cycleCountMod}/{cycleInterval} before long break
                    </span>
                  </div>
                  <span className="font-mono tabular-nums">
                    {focusSettings.pomodoroAutoStartNext ? 'Auto-start on' : 'Manual next'}
                  </span>
                </div>

                {/* Editable Pomodoro Configuration */}
                {showPomodoroConfig && (
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Work (min)
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={focusSettings.pomodoroWorkMinutes}
                          onChange={(e) =>
                            handlePatchSettings({
                              pomodoroWorkMinutes: Number(e.target.value) || 25,
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Short break
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={focusSettings.pomodoroShortBreakMinutes}
                          onChange={(e) =>
                            handlePatchSettings({
                              pomodoroShortBreakMinutes: Number(e.target.value) || 5,
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Long break
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={90}
                          value={focusSettings.pomodoroLongBreakMinutes}
                          onChange={(e) =>
                            handlePatchSettings({
                              pomodoroLongBreakMinutes: Number(e.target.value) || 15,
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Every N work
                        </span>
                        <input
                          type="number"
                          min={2}
                          max={12}
                          value={focusSettings.pomodoroLongBreakInterval}
                          onChange={(e) =>
                            handlePatchSettings({
                              pomodoroLongBreakInterval: Number(e.target.value) || 4,
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                        />
                      </label>
                    </div>
                    <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
                      <span className="text-xs text-slate-700 dark:text-slate-300">
                        Auto-start next phase when timer finishes
                      </span>
                      <input
                        type="checkbox"
                        checked={focusSettings.pomodoroAutoStartNext}
                        onChange={(e) =>
                          handlePatchSettings({ pomodoroAutoStartNext: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}

            {!isRunning && effectiveMode === 'custom' && (
              <div className="mb-5 pb-4 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {CUSTOM_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => handlePatchSettings({ customMinutes: mins })}
                      className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border transition-colors ${
                        focusSettings.customMinutes === mins
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700 font-semibold'
                          : 'bg-slate-50 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span>Minutes</span>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    aria-label="Custom focus minutes"
                    value={focusSettings.customMinutes}
                    onChange={(e) =>
                      handlePatchSettings({
                        customMinutes: Number(e.target.value) || 25,
                      })
                    }
                    className="w-20 px-2.5 py-1 rounded-md text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>
            )}

            {/* Main Clock Display */}
            <div className="py-3">
              {style === 'celestial' ? (
                (() => {
                  const size = 216;
                  const center = size / 2;
                  const orbitRadius = 92;
                  const orbDiameter = 134;
                  const circumference = 2 * Math.PI * orbitRadius;
                  const dashOffset =
                    circumference * (1 - Math.min(1, Math.max(0, progress)));
                  const progressAngle = progress * Math.PI * 2 - Math.PI / 2;
                  const moteX = center + orbitRadius * Math.cos(progressAngle);
                  const moteY = center + orbitRadius * Math.sin(progressAngle);

                  return (
                    <div className="celestial-orb-stage mb-5">
                      <div
                        className="celestial-orb-ring-wrap"
                        style={{ width: size, height: size }}
                      >
                        <div
                          aria-hidden="true"
                          className={`celestial-orb-core ${
                            isRunning && !reducedMotion ? 'celestial-orb-pulsing' : ''
                          }`}
                          style={{ width: orbDiameter, height: orbDiameter }}
                        />
                        <svg
                          width={size}
                          height={size}
                          viewBox={`0 0 ${size} ${size}`}
                          className="relative z-10 overflow-visible"
                          aria-hidden="true"
                        >
                          <defs>
                            <filter
                              id="celestial-focus-orb-glow"
                              x="-40%"
                              y="-40%"
                              width="180%"
                              height="180%"
                            >
                              <feGaussianBlur stdDeviation="3.2" result="blur" />
                              <feMerge>
                                <feMergeNode in="blur" />
                                <feMergeNode in="SourceGraphic" />
                              </feMerge>
                            </filter>
                          </defs>
                          <circle
                            cx={center}
                            cy={center}
                            r={orbitRadius}
                            fill="none"
                            stroke="rgba(186, 210, 255, 0.16)"
                            strokeWidth="1.25"
                          />
                          <g
                            className="celestial-orbit-sweep"
                            data-paused={isRunning && !reducedMotion ? 'false' : 'true'}
                          >
                            <circle
                              cx={center}
                              cy={center}
                              r={orbitRadius + 7}
                              fill="none"
                              stroke="color-mix(in srgb, var(--color-blue-300) 45%, transparent)"
                              strokeWidth="1"
                              strokeDasharray="24 14 6 42"
                              strokeLinecap="round"
                            />
                            <circle
                              cx={center}
                              cy={center - (orbitRadius + 7)}
                              r="2.2"
                              fill="var(--color-blue-200)"
                              opacity={isRunning ? 0.9 : 0.45}
                            />
                          </g>
                          <circle
                            cx={center}
                            cy={center}
                            r={orbitRadius}
                            fill="none"
                            stroke="var(--color-blue-400)"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeDasharray={circumference}
                            strokeDashoffset={dashOffset}
                            transform={`rotate(-90 ${center} ${center})`}
                            filter="url(#celestial-focus-orb-glow)"
                            style={{ transition: 'stroke-dashoffset 450ms ease' }}
                          />
                          <circle
                            cx={moteX}
                            cy={moteY}
                            r="4.2"
                            fill="#f8faff"
                            filter="url(#celestial-focus-orb-glow)"
                          />
                        </svg>
                        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center pointer-events-none">
                          <span className="text-[11px] font-medium text-slate-300 mb-1">
                            {formatPhaseTitle(effectiveMode, effectivePhase)}
                          </span>
                          <div className="editorial-timer-display font-mono tabular-nums font-semibold tracking-tight text-slate-100 text-4xl">
                            {displayClock}
                          </div>
                          <span className="mt-1 text-[11px] font-mono tabular-nums text-slate-400">
                            {effectiveMode === 'stopwatch'
                              ? isRunning
                                ? 'Counting up'
                                : 'Stopwatch ready'
                              : `${Math.round(progress * 100)}% elapsed`}
                          </span>
                        </div>
                      </div>
                      <div className="flex justify-center mt-2 mb-4">
                        {(effectivePhase === 'work' || recentWiltedPlant !== null) && (
                          <FocusLivePlant
                            sessionId={
                              activeSession?.id ??
                              recentWiltedPlant?.sessionId ??
                              (lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break'
                                ? lastOutcome.session.id
                                : 'focus-preview-seed')
                            }
                            elapsedSeconds={
                              activeSession
                                ? activeSnapshot?.elapsedSeconds ?? 0
                                : recentWiltedPlant
                                  ? recentWiltedPlant.elapsedSeconds
                                  : lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break'
                                    ? lastOutcome.session.minutes * 60
                                    : 0
                            }
                            targetDurationSeconds={
                              activeSession
                                ? activeSession.targetDurationSeconds
                                : recentWiltedPlant
                                  ? recentWiltedPlant.targetDurationSeconds
                                  : lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break'
                                    ? lastOutcome.session.minutes * 60
                                    : idleDurationMinutes * 60
                            }
                            isRunning={
                              Boolean(activeSession) ||
                              Boolean(lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break')
                            }
                            isWilted={Boolean(recentWiltedPlant) && !activeSession}
                            reducedMotion={reducedMotion}
                          />
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <>
                  <div className="flex items-center justify-between gap-4 mb-3">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          {formatPhaseTitle(effectiveMode, effectivePhase)}
                        </span>
                        {effectivePhase !== 'work' && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            <Coffee className="w-3 h-3" aria-hidden="true" />
                            <span>Excluded from focus totals</span>
                          </span>
                        )}
                        {activeSession?.extendSessionId && (
                          <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                            +{FOCUS_EXTEND_MINUTES}m extension
                          </span>
                        )}
                      </div>
                      <div
                        data-testid="focus-clock-display"
                        className="editorial-timer-display font-mono tabular-nums font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-5xl sm:text-6xl"
                      >
                        {displayClock}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {isRunning && startTimeFormatted ? (
                          <>
                            <span>Started {startTimeFormatted}</span>
                            {endTimeFormatted && <span>Ends {endTimeFormatted}</span>}
                            {effectiveMode === 'stopwatch' && <span>Counting up</span>}
                          </>
                        ) : effectiveMode === 'stopwatch' ? (
                          <span>Count-up from zero · stop to complete</span>
                        ) : effectiveMode === 'just-5' ? (
                          <span>5-minute quick start · asks whether to keep going</span>
                        ) : (
                          <span>{idleDurationMinutes} min scheduled · no pause</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {(effectivePhase === 'work' || recentWiltedPlant !== null) && (
                        <FocusLivePlant
                          sessionId={
                            activeSession?.id ??
                            recentWiltedPlant?.sessionId ??
                            (lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break'
                              ? lastOutcome.session.id
                              : 'focus-preview-seed')
                          }
                          elapsedSeconds={
                            activeSession
                              ? activeSnapshot?.elapsedSeconds ?? 0
                              : recentWiltedPlant
                                ? recentWiltedPlant.elapsedSeconds
                                : lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break'
                                  ? lastOutcome.session.minutes * 60
                                  : 0
                          }
                          targetDurationSeconds={
                            activeSession
                              ? activeSession.targetDurationSeconds
                              : recentWiltedPlant
                                ? recentWiltedPlant.targetDurationSeconds
                                : lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break'
                                  ? lastOutcome.session.minutes * 60
                                  : idleDurationMinutes * 60
                          }
                          isRunning={
                            Boolean(activeSession) ||
                            Boolean(lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break')
                          }
                          isWilted={Boolean(recentWiltedPlant) && !activeSession}
                          reducedMotion={reducedMotion}
                        />
                      )}

                      {isDoodle && (
                        <div className="shrink-0">
                          <DoodleMascot
                            state={
                              isRunning
                                ? 'focused'
                                : showEndBanner
                                  ? 'celebrating'
                                  : 'idle'
                            }
                            size={74}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Progress Track */}
                  <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mb-5">
                    <div
                      className={`h-full transition-[width] duration-300 ${
                        effectivePhase === 'work'
                          ? 'bg-blue-600 dark:bg-blue-500'
                          : 'bg-emerald-600 dark:bg-emerald-500'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.max(isRunning ? 2 : 0, progress * 100))}%`,
                      }}
                    />
                  </div>
                </>
              )}

              {/* Intention Input */}
              <div className="mb-4">
                <label htmlFor="focus-intention-input" className="sr-only">
                  Session intention
                </label>
                <input
                  id="focus-intention-input"
                  type="text"
                  maxLength={200}
                  value={isRunning ? activeSession?.intention ?? intentionDraft : intentionDraft}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setIntentionDraft(nextVal);
                    if (isRunning) {
                      onUpdateActiveIntention?.(nextVal);
                    }
                  }}
                  placeholder={
                    effectivePhase === 'work'
                      ? 'What are you focusing on?'
                      : 'Optional break intention (stretch, water, walk)...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
                />
              </div>

              {/* Action Controls — STRICTLY NO PAUSE BUTTON IN ANY MODE */}
              {!isRunning ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleStartCurrent()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {effectiveMode === 'stopwatch'
                        ? 'Start Stopwatch'
                        : effectiveMode === 'just-5'
                          ? 'Start 5m Quick Focus'
                          : effectivePhase === 'short-break'
                            ? `Start Short Break (${idleDurationMinutes}m)`
                            : effectivePhase === 'long-break'
                              ? `Start Long Break (${idleDurationMinutes}m)`
                              : `Start Focus (${idleDurationMinutes}m)`}
                    </span>
                  </button>

                  {effectiveMode === 'pomodoro' && effectivePhase !== 'work' && (
                    <button
                      type="button"
                      onClick={() => setSelectedPhase('work')}
                      className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 underline-offset-2 hover:underline"
                    >
                      Back to Work ({focusSettings.pomodoroWorkMinutes}m)
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {activeSession?.mode === 'stopwatch' && (
                      <button
                        type="button"
                        onClick={() => onStopStopwatchComplete?.()}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Square className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Stop & Complete</span>
                      </button>
                    )}

                    {!confirmingGiveUp ? (
                      <button
                        type="button"
                        onClick={() => setConfirmingGiveUp(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Flag className="w-4 h-4" aria-hidden="true" />
                        <span>Give up</span>
                      </button>
                    ) : (
                      <div className="w-full p-3.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-rose-900 dark:text-rose-200">
                            Give up this running session?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleConfirmGiveUp}
                              className="px-3 py-1.5 rounded-md text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 transition-colors"
                            >
                              Confirm Give Up
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmingGiveUp(false)}
                              className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                            >
                              Keep Focusing
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] text-rose-800/90 dark:text-rose-300/90">
                          {(activeSnapshot?.elapsedSeconds ?? 0) < FOCUS_GIVE_UP_MIN_LOG_SECONDS
                            ? `Under 60s elapsed (${activeSnapshot?.elapsedSeconds ?? 0}s) — nothing will be logged.`
                            : `After 60s, elapsed minutes (~${Math.max(
                                1,
                                Math.round((activeSnapshot?.elapsedSeconds ?? 60) / 60)
                              )} min) still count in focus totals as cancelled.`}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Give-up Feedback Message */}
              {giveUpMessage && !isRunning && (
                <p
                  role="status"
                  className="mt-3 text-xs text-slate-600 dark:text-slate-300 font-medium"
                >
                  {giveUpMessage}
                </p>
              )}

              {/* End of Session Card: Auto-log + "+5 min" extend + "Just 5 min" keep going + Pomodoro Next */}
              {showEndBanner && lastOutcome && (
                <div
                  role="status"
                  className="mt-4 p-4 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/25 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                        {lastOutcome.session.type === 'break'
                          ? `Break complete · ${lastOutcome.session.minutes} min logged`
                          : `Auto-logged ${lastOutcome.session.minutes} min · ${lastOutcome.session.label}`}
                      </p>
                      <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                        {lastOutcome.caughtUpOffline
                          ? 'Session ended while Cadence was closed and was caught up automatically.'
                          : lastOutcome.session.type === 'break'
                            ? 'Breaks are saved in your log and never counted toward focus totals.'
                            : lastOutcome.mode === 'just-5'
                              ? 'Your first 5 minutes are logged. Want to keep going?'
                              : 'Counted toward your focus totals and completed sessions.'}
                      </p>
                    </div>
                    {onDismissLastOutcome && (
                      <button
                        type="button"
                        onClick={onDismissLastOutcome}
                        className="text-xs text-emerald-800 dark:text-emerald-300 hover:underline shrink-0"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {lastOutcome.mode !== 'stopwatch' && onExtendLastOutcome && (
                      <button
                        type="button"
                        onClick={onExtendLastOutcome}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>+5 min extend</span>
                      </button>
                    )}

                    {lastOutcome.mode === 'just-5' && onContinueFromJustFive && (
                      <>
                        <button
                          type="button"
                          onClick={() => onContinueFromJustFive('work-20')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-emerald-900 dark:text-emerald-100 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors"
                        >
                          <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Continue 20 min</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onContinueFromJustFive('stopwatch')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-emerald-900 dark:text-emerald-100 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors"
                        >
                          <span>Keep going (Stopwatch)</span>
                        </button>
                      </>
                    )}

                    {nextPomodoroSuggestion && !focusSettings.pomodoroAutoStartNext && (
                      <button
                        type="button"
                        onClick={() =>
                          handleStartCurrent('pomodoro', nextPomodoroSuggestion.phase)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-emerald-900 dark:text-emerald-100 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{nextPomodoroSuggestion.label}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Chime Volume & Desktop Notification Controls */}
            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                {focusSettings.chimeVolume > 0 ? (
                  <Volume2 className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-400" aria-hidden="true" />
                )}
                <label htmlFor="focus-chime-volume" className="text-xs text-slate-600 dark:text-slate-300">
                  Chime
                </label>
                <input
                  id="focus-chime-volume"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(focusSettings.chimeVolume * 100)}
                  onChange={(e) =>
                    handlePatchSettings({ chimeVolume: Number(e.target.value) / 100 })
                  }
                  className="w-24 accent-blue-600 dark:accent-blue-400 cursor-pointer"
                />
                <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 w-8">
                  {Math.round(focusSettings.chimeVolume * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => playFocusChime(focusSettings.chimeVolume, effectivePhase)}
                  className="px-2 py-1 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Test
                </button>
              </div>

              <div className="flex items-center gap-2">
                {notificationPermission === 'granted' ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                    <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Desktop alerts on</span>
                  </span>
                ) : notificationPermission === 'denied' ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Alerts blocked in browser</span>
                  </span>
                ) : notificationPermission === 'unsupported' ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                    <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Notifications unsupported</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRequestNotificationPermission?.()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                  >
                    <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Enable desktop alerts</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* 7-Day Focus Output Chart (Work only; breaks excluded) */}
          <section className="editorial-rise editorial-rise-4 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <span className="editorial-kicker">
                  <span className="editorial-marker" aria-hidden="true">
                    02
                  </span>
                  <span className="editorial-kicker-text">Cadence Log</span>
                </span>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  7-Day Focus Output
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Daily work minutes logged (breaks excluded)
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-300">
                {weeklyMinutes} min
              </span>
            </div>

            <div className="grid grid-cols-7 gap-2.5 items-end h-36 pt-3">
              {weeklyChartData.map((day) => {
                const heightPct = Math.max(
                  6,
                  Math.round((day.minutes / maxChartMinutes) * 100)
                );
                const isToday = day.dateKey === todayKey;
                return (
                  <div
                    key={day.dateKey}
                    className="flex flex-col items-center h-full justify-end gap-1.5"
                  >
                    <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                      {day.minutes}m
                    </span>
                    <div className="w-full max-w-[30px] flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-md ${
                          isToday
                            ? 'bg-blue-600 dark:bg-blue-500'
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                        style={{ height: `${heightPct}%` }}
                        title={`${day.label}: ${day.minutes} min`}
                      />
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
          </section>
        </div>

        {/* Right: Session Log */}
        <section className="editorial-rise editorial-rise-3 lg:col-span-6 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="editorial-kicker">
                <span className="editorial-marker" aria-hidden="true">
                  03
                </span>
                <span className="editorial-kicker-text">Archive</span>
              </span>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Session Log
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {completedCount} completed · {focusSessions.filter((s) => s.type === 'break').length} breaks · {focusSessions.filter((s) => isFocusWorkSession(s) && s.status === 'cancelled').length} cancelled
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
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
                logFilter === 'all'
                  ? 'No focus sessions recorded yet'
                  : `No ${logFilter} sessions yet`
              }
              description="Start a Pomodoro, custom block, stopwatch, or 5-minute sprint on the left to begin tracking."
            />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredSessions.map((session) => {
                const isBreak = session.type === 'break';
                const isCancelled = session.status === 'cancelled';
                const isEditingNote = editingNoteId === session.id;
                const isConfirmDelete = confirmDeleteId === session.id;

                return (
                  <li
                    key={session.id}
                    className="px-6 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {session.label}
                          </p>
                          {isBreak && (
                            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30">
                              Break
                            </span>
                          )}
                          {isCancelled && (
                            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30">
                              Cancelled
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                          {session.dateKey}
                          {session.completedAt ? ` · ${formatClockTime(session.completedAt)}` : ''}
                          {session.mode ? ` · ${formatModeBadge(session.mode)}` : ''}
                        </p>

                        {!isEditingNote && session.note && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">
                            {session.note}
                          </p>
                        )}

                        {isEditingNote && (
                          <div className="mt-2 flex items-center gap-2">
                            <input
                              type="text"
                              maxLength={1000}
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              placeholder="Optional session note..."
                              className="flex-1 px-2.5 py-1 rounded text-xs bg-white dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateSessionNote?.(session.id, noteDraft);
                                setEditingNoteId(null);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-white bg-blue-600 hover:bg-blue-700"
                            >
                              <Check className="w-3 h-3" />
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              className="px-2 py-1 rounded text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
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
                              setNoteDraft(session.note ?? '');
                              setConfirmDeleteId(null);
                            }}
                            className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 px-1.5 py-0.5 rounded"
                          >
                            {session.note ? 'Edit' : 'Note'}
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
                                className="px-2 py-0.5 rounded text-[11px] font-medium text-white bg-rose-600 hover:bg-rose-700"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-0.5 rounded text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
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
        </section>
      </div>
    </div>
  );
}
