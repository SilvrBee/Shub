import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronUp,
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
import { deriveForestPlants } from '../utils/forestUtils';
import { playFocusChime } from '../utils/notificationSound';
import { DoodleHeaderScene, DoodleMascot } from './DoodleKit';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import { FocusLivePlant } from './FocusLivePlant';
import { StatsForest } from './StatsForest';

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
type SecondaryDrawerTab = 'log' | 'stats' | 'forest';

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

  const [drawerTab, setDrawerTab] = useState<SecondaryDrawerTab | null>(null);
  const [logFilter, setLogFilter] = useState<SessionLogFilter>('all');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!isRunning && defaultFocusLabel) {
      setIntentionDraft(defaultFocusLabel);
    }
  }, [defaultFocusLabel, isRunning]);

  useEffect(() => {
    if (activeSession) {
      setSelectedMode(activeSession.mode);
      setSelectedPhase(activeSession.phase);
      setIntentionDraft(activeSession.intention);
      setGiveUpMessage(null);
      setRecentWiltedPlant(null);
      setShowPomodoroConfig(false);
    } else {
      setConfirmingGiveUp(false);
    }
  }, [activeSession?.id]);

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

  const forestPlantCount = useMemo(
    () => deriveForestPlants(focusSessions).length,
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

  const livePlantSessionId =
    activeSession?.id ??
    recentWiltedPlant?.sessionId ??
    (lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break'
      ? lastOutcome.session.id
      : 'focus-preview-seed');
  const livePlantElapsedSeconds = activeSession
    ? activeSnapshot?.elapsedSeconds ?? 0
    : recentWiltedPlant
      ? recentWiltedPlant.elapsedSeconds
      : lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break'
        ? lastOutcome.session.minutes * 60
        : 0;
  const livePlantTargetSeconds = activeSession
    ? activeSession.targetDurationSeconds
    : recentWiltedPlant
      ? recentWiltedPlant.targetDurationSeconds
      : lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break'
        ? lastOutcome.session.minutes * 60
        : idleDurationMinutes * 60;
  const livePlantRunning =
    Boolean(activeSession) ||
    Boolean(lastOutcome && !lastOutcome.dismissed && lastOutcome.session.type !== 'break');
  const livePlantWilted = Boolean(recentWiltedPlant) && !activeSession;

  const toggleDrawerTab = (tab: SecondaryDrawerTab) => {
    setDrawerTab((prev) => (prev === tab ? null : tab));
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Quiet Whisper Header */}
      <header className="editorial-rise editorial-rise-1 flex flex-wrap items-baseline justify-between gap-3 px-0.5">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1
            className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.02em]"
            style={{ color: 'var(--cadence-text-primary)' }}
          >
            Focus
          </h1>
          <p
            aria-label="Focus summary"
            className="text-xs font-mono tabular-nums"
            style={{ color: 'var(--cadence-text-muted)' }}
          >
            <span>{todayMinutes}m today</span>
            <span aria-hidden="true" className="mx-1.5 opacity-45">·</span>
            <span>{(weeklyMinutes / 60).toFixed(1)}h past 7d</span>
            <span aria-hidden="true" className="mx-1.5 opacity-45">·</span>
            <span>{completedCount} completed</span>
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
      </header>

      {/* Hero Chronometer Sanctuary */}
      <section
        aria-label="Focus Timer"
        className="editorial-rise editorial-rise-2 cadence-card p-5 sm:p-7 space-y-6"
      >
        {/* Mode Switcher + Contextual Presets */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Focus Timer Modes"
            className="cadence-segmented inline-flex flex-wrap items-center gap-0.5"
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
                  className="cadence-segmented-item px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-55"
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          {!isRunning && effectiveMode === 'pomodoro' && (
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'work' as const, label: `Work ${focusSettings.pomodoroWorkMinutes}m` },
                  {
                    id: 'short-break' as const,
                    label: `Break ${focusSettings.pomodoroShortBreakMinutes}m`,
                  },
                  {
                    id: 'long-break' as const,
                    label: `Long ${focusSettings.pomodoroLongBreakMinutes}m`,
                  },
                ]
              ).map((ph) => {
                const active = selectedPhase === ph.id;
                return (
                  <button
                    key={ph.id}
                    type="button"
                    onClick={() => setSelectedPhase(ph.id)}
                    className="px-2.5 py-1 text-xs font-mono tabular-nums rounded-[var(--cadence-radius-sm)] transition-colors duration-150 whitespace-nowrap"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--cadence-accent-soft)',
                            color: 'var(--cadence-accent-text)',
                            fontWeight: 600,
                          }
                        : {
                            color: 'var(--cadence-text-muted)',
                          }
                    }
                  >
                    {ph.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setShowPomodoroConfig((v) => !v)}
                aria-expanded={showPomodoroConfig}
                className="cadence-btn-ghost inline-flex items-center gap-1 px-2 py-1 text-xs font-medium whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Intervals</span>
              </button>
            </div>
          )}

          {!isRunning && effectiveMode === 'custom' && (
            <div className="flex flex-wrap items-center gap-1">
              {CUSTOM_PRESETS.map((mins) => {
                const active = focusSettings.customMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => handlePatchSettings({ customMinutes: mins })}
                    className="px-2.5 py-1 text-xs font-mono tabular-nums rounded-[var(--cadence-radius-sm)] transition-colors duration-150 whitespace-nowrap"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--cadence-accent-soft)',
                            color: 'var(--cadence-accent-text)',
                            fontWeight: 600,
                          }
                        : {
                            color: 'var(--cadence-text-muted)',
                          }
                    }
                  >
                    {mins}m
                  </button>
                );
              })}
              <label
                className="inline-flex items-center gap-1 text-xs ml-1"
                style={{ color: 'var(--cadence-text-muted)' }}
              >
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
                  className="cadence-input w-14 px-2 py-1 text-xs font-mono tabular-nums"
                />
                <span>min</span>
              </label>
            </div>
          )}

          {isRunning && effectiveMode === 'pomodoro' && (
            <div
              className="flex items-center gap-1.5 text-xs font-mono tabular-nums"
              style={{ color: 'var(--cadence-text-muted)' }}
              aria-label="Pomodoro cycle progress"
            >
              {Array.from({ length: cycleInterval }).map((_, idx) => (
                <span
                  key={idx}
                  className="h-1 w-3 rounded-full transition-colors duration-150"
                  style={{
                    backgroundColor:
                      idx < cycleCountMod
                        ? 'var(--cadence-accent)'
                        : 'var(--cadence-bg-input)',
                  }}
                />
              ))}
              <span className="ml-1">
                {cycleCountMod}/{cycleInterval}
              </span>
            </div>
          )}
        </div>

        {/* Collapsible Pomodoro Intervals Config — Hairline section, no nested box */}
        {!isRunning && effectiveMode === 'pomodoro' && showPomodoroConfig && (
          <div className="pt-4 pb-1 cadence-hairline-t cadence-hairline-b space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="block">
                <span
                  className="block text-[11px] font-medium mb-1"
                  style={{ color: 'var(--cadence-text-muted)' }}
                >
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
                  className="cadence-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                />
              </label>
              <label className="block">
                <span
                  className="block text-[11px] font-medium mb-1"
                  style={{ color: 'var(--cadence-text-muted)' }}
                >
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
                  className="cadence-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                />
              </label>
              <label className="block">
                <span
                  className="block text-[11px] font-medium mb-1"
                  style={{ color: 'var(--cadence-text-muted)' }}
                >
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
                  className="cadence-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                />
              </label>
              <label className="block">
                <span
                  className="block text-[11px] font-medium mb-1"
                  style={{ color: 'var(--cadence-text-muted)' }}
                >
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
                  className="cadence-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
              <span
                className="text-[11px] font-mono tabular-nums"
                style={{ color: 'var(--cadence-text-muted)' }}
              >
                Cycle {cycleCountMod}/{cycleInterval} before long break
              </span>
              <label className="flex items-center gap-2 cursor-pointer">
                <span
                  className="text-xs"
                  style={{ color: 'var(--cadence-text-secondary)' }}
                >
                  Auto-start next phase
                </span>
                <input
                  type="checkbox"
                  checked={focusSettings.pomodoroAutoStartNext}
                  onChange={(e) =>
                    handlePatchSettings({ pomodoroAutoStartNext: e.target.checked })
                  }
                  className="h-4 w-4 rounded"
                  style={{ accentColor: 'var(--cadence-accent)' }}
                />
              </label>
            </div>
          </div>
        )}

        {/* Focal Clock & Botanical Stage */}
        {style === 'celestial' ? (
          (() => {
            const size = 200;
            const center = size / 2;
            const orbitRadius = 84;
            const orbDiameter = 122;
            const circumference = 2 * Math.PI * orbitRadius;
            const dashOffset =
              circumference * (1 - Math.min(1, Math.max(0, progress)));
            const progressAngle = progress * Math.PI * 2 - Math.PI / 2;
            const moteX = center + orbitRadius * Math.cos(progressAngle);
            const moteY = center + orbitRadius * Math.sin(progressAngle);

            return (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-6 py-2">
                <div className="celestial-orb-stage">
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
                        r="4"
                        fill="#f8faff"
                        filter="url(#celestial-focus-orb-glow)"
                      />
                    </svg>
                    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center pointer-events-none">
                      <span className="text-[11px] font-medium text-slate-300 mb-1">
                        {formatPhaseTitle(effectiveMode, effectivePhase)}
                      </span>
                      <div
                        data-testid="focus-clock-display"
                        className="editorial-timer-display font-mono tabular-nums font-semibold tracking-tight text-slate-100 text-4xl"
                      >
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
                </div>

                {(effectivePhase === 'work' || recentWiltedPlant !== null) && (
                  <FocusLivePlant
                    sessionId={livePlantSessionId}
                    elapsedSeconds={livePlantElapsedSeconds}
                    targetDurationSeconds={livePlantTargetSeconds}
                    isRunning={livePlantRunning}
                    isWilted={livePlantWilted}
                    reducedMotion={reducedMotion}
                  />
                )}
              </div>
            );
          })()
        ) : (
          <div className="space-y-5 py-1">
            <div className="flex items-center justify-between gap-6">
              <div className="min-w-0 flex-1">
                <div
                  className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs mb-2"
                  style={{ color: 'var(--cadence-text-muted)' }}
                >
                  <span
                    className="font-medium"
                    style={{ color: 'var(--cadence-text-secondary)' }}
                  >
                    {formatPhaseTitle(effectiveMode, effectivePhase)}
                  </span>
                  <span aria-hidden="true" className="opacity-40">·</span>
                  <span className="font-mono tabular-nums">
                    {isRunning && startTimeFormatted ? (
                      <>
                        Started {startTimeFormatted}
                        {endTimeFormatted ? ` · Ends ${endTimeFormatted}` : ' · Counting up'}
                      </>
                    ) : effectiveMode === 'stopwatch' ? (
                      'Count-up from zero'
                    ) : effectiveMode === 'just-5' ? (
                      '5-minute quick start'
                    ) : (
                      `${idleDurationMinutes} min uninterrupted`
                    )}
                  </span>
                  {effectivePhase !== 'work' && (
                    <>
                      <span aria-hidden="true" className="opacity-40">·</span>
                      <span
                        className="inline-flex items-center gap-1 font-medium"
                        style={{ color: 'var(--cadence-status-success)' }}
                      >
                        <Coffee className="w-3 h-3" aria-hidden="true" />
                        <span>Excluded from focus totals</span>
                      </span>
                    </>
                  )}
                  {activeSession?.extendSessionId && (
                    <>
                      <span aria-hidden="true" className="opacity-40">·</span>
                      <span
                        className="font-mono"
                        style={{ color: 'var(--cadence-accent-text)' }}
                      >
                        +{FOCUS_EXTEND_MINUTES}m extension
                      </span>
                    </>
                  )}
                </div>

                <div
                  data-testid="focus-clock-display"
                  className="editorial-timer-display font-mono tabular-nums font-medium tracking-[-0.03em] text-6xl sm:text-[72px] leading-none"
                  style={{ color: 'var(--cadence-text-primary)' }}
                >
                  {displayClock}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {(effectivePhase === 'work' || recentWiltedPlant !== null) && (
                  <FocusLivePlant
                    sessionId={livePlantSessionId}
                    elapsedSeconds={livePlantElapsedSeconds}
                    targetDurationSeconds={livePlantTargetSeconds}
                    isRunning={livePlantRunning}
                    isWilted={livePlantWilted}
                    reducedMotion={reducedMotion}
                  />
                )}

                {isDoodle && (
                  <div className="hidden sm:block shrink-0">
                    <DoodleMascot
                      state={
                        isRunning
                          ? 'focused'
                          : showEndBanner
                            ? 'celebrating'
                            : 'idle'
                      }
                      size={72}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Precision Hairline Progress Track */}
            <div
              className="w-full h-[3px] rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--cadence-bg-input)' }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-200 ease-out"
                style={{
                  width: `${Math.min(100, Math.max(isRunning ? 2 : 0, progress * 100))}%`,
                  backgroundColor:
                    effectivePhase === 'work'
                      ? 'var(--cadence-accent)'
                      : 'var(--cadence-status-success)',
                }}
              />
            </div>
          </div>
        )}

        {/* Intention + One-Click Action Controls — STRICTLY NO PAUSE IN ANY MODE */}
        <div className="space-y-3.5">
          <div>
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
              className="cadence-input w-full px-3.5 py-2.5 text-sm placeholder:text-slate-400"
            />
          </div>

          {!isRunning ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleStartCurrent()}
                  className="cadence-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium whitespace-nowrap shrink-0"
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

                {effectiveMode !== 'just-5' && (
                  <button
                    type="button"
                    onClick={() => handleStartCurrent('just-5', 'work')}
                    className="cadence-btn-ghost inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Just 5 minutes</span>
                  </button>
                )}
              </div>

              {effectiveMode === 'pomodoro' && effectivePhase !== 'work' && (
                <button
                  type="button"
                  onClick={() => setSelectedPhase('work')}
                  className="text-xs font-medium underline-offset-2 hover:underline"
                  style={{ color: 'var(--cadence-text-muted)' }}
                >
                  Back to Work ({focusSettings.pomodoroWorkMinutes}m)
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                {activeSession?.mode === 'stopwatch' && (
                  <button
                    type="button"
                    onClick={() => onStopStopwatchComplete?.()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[var(--cadence-radius-control)] text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Stop & Complete</span>
                  </button>
                )}

                {!confirmingGiveUp ? (
                  <button
                    type="button"
                    onClick={() => setConfirmingGiveUp(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[var(--cadence-radius-control)] text-sm font-medium text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Flag className="w-4 h-4" aria-hidden="true" />
                    <span>Give up</span>
                  </button>
                ) : (
                  <div className="w-full p-3.5 rounded-[var(--cadence-radius-control)] border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-rose-900 dark:text-rose-200">
                        Give up this running session?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleConfirmGiveUp}
                          className="px-3 py-1.5 rounded-[var(--cadence-radius-sm)] text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 transition-colors"
                        >
                          Confirm Give Up
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingGiveUp(false)}
                          className="cadence-control px-3 py-1.5 text-xs font-medium"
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

          {giveUpMessage && !isRunning && (
            <p
              role="status"
              className="text-xs font-medium"
              style={{ color: 'var(--cadence-text-secondary)' }}
            >
              {giveUpMessage}
            </p>
          )}

          {showEndBanner && lastOutcome && (
            <div
              role="status"
              className="p-4 rounded-[var(--cadence-radius-control)] border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/25 space-y-3"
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--cadence-radius-sm)] text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors"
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
                      className="cadence-control inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 dark:text-emerald-100"
                    >
                      <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Continue 20 min</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onContinueFromJustFive('stopwatch')}
                      className="cadence-control inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 dark:text-emerald-100"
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
                    className="cadence-control inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 dark:text-emerald-100"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{nextPomodoroSuggestion.label}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Quiet Chime & Alert Footer */}
        <div className="pt-4 cadence-hairline-t flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {focusSettings.chimeVolume > 0 ? (
              <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--cadence-text-muted)' }} aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" style={{ color: 'var(--cadence-text-muted)' }} aria-hidden="true" />
            )}
            <label
              htmlFor="focus-chime-volume"
              className="text-xs"
              style={{ color: 'var(--cadence-text-muted)' }}
            >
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
              className="w-20 cursor-pointer"
              style={{ accentColor: 'var(--cadence-accent)' }}
            />
            <span
              className="font-mono tabular-nums text-[11px] w-8"
              style={{ color: 'var(--cadence-text-muted)' }}
            >
              {Math.round(focusSettings.chimeVolume * 100)}%
            </span>
            <button
              type="button"
              onClick={() => playFocusChime(focusSettings.chimeVolume, effectivePhase)}
              className="cadence-btn-ghost px-2 py-0.5 text-[11px] font-medium"
            >
              Test
            </button>
          </div>

          <div className="flex items-center gap-2">
            {notificationPermission === 'granted' ? (
              <span
                className="inline-flex items-center gap-1.5 text-xs"
                style={{ color: 'var(--cadence-status-success)' }}
              >
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Desktop alerts on</span>
              </span>
            ) : notificationPermission === 'denied' ? (
              <span
                className="inline-flex items-center gap-1.5 text-xs"
                style={{ color: 'var(--cadence-text-muted)' }}
              >
                <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Alerts blocked in browser</span>
              </span>
            ) : notificationPermission === 'unsupported' ? (
              <span
                className="inline-flex items-center gap-1.5 text-xs"
                style={{ color: 'var(--cadence-text-muted)' }}
              >
                <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Notifications unsupported</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onRequestNotificationPermission?.()}
                className="cadence-btn-ghost inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
              >
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Enable desktop alerts</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Secondary Discoverable Shelf (Log · 7-Day Stats · Forest) */}
      <section
        aria-label="Focus activity shelf"
        className="editorial-rise editorial-rise-3 cadence-card overflow-hidden"
      >
        <div
          className="px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2"
          style={{ backgroundColor: 'var(--cadence-bg-hover-subtle)' }}
        >
          <div
            role="tablist"
            aria-label="Secondary focus views"
            className="flex flex-wrap items-center gap-1"
          >
            {(
              [
                {
                  id: 'log' as const,
                  label: 'Session Log',
                  meta: `${focusSessions.length}`,
                },
                {
                  id: 'stats' as const,
                  label: '7-Day Stats',
                  meta: `${(weeklyMinutes / 60).toFixed(1)}h`,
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--cadence-radius-sm)] text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--cadence-bg-card)',
                          color: 'var(--cadence-text-primary)',
                          border: 'var(--cadence-border-width) solid var(--cadence-border-color)',
                        }
                      : {
                          color: 'var(--cadence-text-muted)',
                        }
                  }
                >
                  <span>{tab.label}</span>
                  <span className="font-mono tabular-nums text-[11px] opacity-70">
                    {tab.meta}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setDrawerTab((prev) => (prev ? null : 'log'))}
            aria-expanded={drawerTab !== null}
            className="cadence-btn-ghost inline-flex items-center gap-1 px-2 py-1 text-xs whitespace-nowrap shrink-0"
          >
            <span>{drawerTab ? 'Hide' : 'Open'}</span>
            {drawerTab ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Drawer Panel 1: Session Log */}
        {drawerTab === 'log' && (
          <div className="cadence-hairline-t">
            <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 cadence-hairline-b">
              <p
                className="text-xs font-mono tabular-nums"
                style={{ color: 'var(--cadence-text-muted)' }}
              >
                {completedCount} completed ·{' '}
                {focusSessions.filter((s) => s.type === 'break').length} breaks ·{' '}
                {
                  focusSessions.filter(
                    (s) => isFocusWorkSession(s) && s.status === 'cancelled'
                  ).length
                }{' '}
                cancelled
              </p>

              <div className="cadence-segmented inline-flex items-center gap-0.5">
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
                    data-active={logFilter === tab.id ? 'true' : 'false'}
                    onClick={() => setLogFilter(tab.id)}
                    className="cadence-segmented-item px-2.5 py-1 text-xs font-medium whitespace-nowrap"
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
                description="Start a Pomodoro, custom block, stopwatch, or 5-minute sprint above to begin tracking."
              />
            ) : (
              <ul className="cadence-hairline-divide max-h-[360px] overflow-y-auto">
                {filteredSessions.map((session) => {
                  const isBreak = session.type === 'break';
                  const isCancelled = session.status === 'cancelled';
                  const isEditingNote = editingNoteId === session.id;
                  const isConfirmDelete = confirmDeleteId === session.id;

                  return (
                    <li
                      key={session.id}
                      className="cadence-interactive-row px-5 py-3"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-[13px]">
                            <p
                              className="font-medium truncate"
                              style={{ color: 'var(--cadence-text-primary)' }}
                            >
                              {session.label}
                            </p>
                            {isBreak && (
                              <span
                                className="text-[11px] font-medium"
                                style={{ color: 'var(--cadence-status-success)' }}
                              >
                                · Break
                              </span>
                            )}
                            {isCancelled && (
                              <span
                                className="text-[11px] font-medium"
                                style={{ color: 'var(--cadence-status-warning)' }}
                              >
                                · Cancelled
                              </span>
                            )}
                          </div>
                          <p
                            className="text-xs font-mono tabular-nums mt-0.5"
                            style={{ color: 'var(--cadence-text-muted)' }}
                          >
                            {session.dateKey}
                            {session.completedAt ? ` · ${formatClockTime(session.completedAt)}` : ''}
                            {session.mode ? ` · ${formatModeBadge(session.mode)}` : ''}
                          </p>

                          {!isEditingNote && session.note && (
                            <p
                              className="text-xs mt-1"
                              style={{ color: 'var(--cadence-text-secondary)' }}
                            >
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
                                className="cadence-input flex-1 px-2.5 py-1 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateSessionNote?.(session.id, noteDraft);
                                  setEditingNoteId(null);
                                }}
                                className="cadence-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium"
                              >
                                <Check className="w-3 h-3" />
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingNoteId(null)}
                                className="cadence-btn-ghost px-2 py-1 text-xs"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className="font-mono tabular-nums text-xs font-semibold"
                            style={{
                              color: isBreak
                                ? 'var(--cadence-status-success)'
                                : isCancelled
                                  ? 'var(--cadence-status-warning)'
                                  : 'var(--cadence-text-secondary)',
                            }}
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
                              className="cadence-btn-ghost text-[11px] px-1.5 py-0.5"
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
                                className="p-1 rounded text-slate-400 hover:text-rose-500 transition-colors"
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
                                  className="cadence-btn-ghost px-1.5 py-0.5 text-[11px]"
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

        {/* Drawer Panel 2: 7-Day Focus Output */}
        {drawerTab === 'stats' && (
          <div className="cadence-hairline-t p-5 sm:p-6 space-y-5">
            <div className="grid grid-cols-3 gap-4 pb-4 cadence-hairline-b">
              <div>
                <p className="text-xs" style={{ color: 'var(--cadence-text-muted)' }}>
                  Focused Today
                </p>
                <p
                  className="mt-1 font-mono tabular-nums text-lg font-semibold"
                  style={{ color: 'var(--cadence-text-primary)' }}
                >
                  {todayMinutes} min
                </p>
              </div>
              <div>
                <p className="text-xs" style={{ color: 'var(--cadence-text-muted)' }}>
                  Past 7 Days
                </p>
                <p
                  className="mt-1 font-mono tabular-nums text-lg font-semibold"
                  style={{ color: 'var(--cadence-text-primary)' }}
                >
                  {(weeklyMinutes / 60).toFixed(1)}h ({weeklyMinutes}m)
                </p>
              </div>
              <div>
                <p className="text-xs" style={{ color: 'var(--cadence-text-muted)' }}>
                  Completed Sessions
                </p>
                <p
                  className="mt-1 font-mono tabular-nums text-lg font-semibold"
                  style={{ color: 'var(--cadence-text-primary)' }}
                >
                  {completedCount}
                </p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <p
                  className="text-xs font-medium"
                  style={{ color: 'var(--cadence-text-secondary)' }}
                >
                  7-Day Focus Output
                </p>
                <p className="text-[11px]" style={{ color: 'var(--cadence-text-muted)' }}>
                  Work minutes logged (breaks excluded)
                </p>
              </div>
              <div className="grid grid-cols-7 gap-2.5 items-end h-32 pt-2">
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
                      <span
                        className="font-mono tabular-nums text-[10px]"
                        style={{ color: 'var(--cadence-text-muted)' }}
                      >
                        {day.minutes}m
                      </span>
                      <div className="w-full max-w-[32px] flex-1 flex items-end">
                        <div
                          className="w-full rounded-t-[var(--cadence-radius-sm)] transition-[height] duration-200"
                          style={{
                            height: `${heightPct}%`,
                            backgroundColor: isToday
                              ? 'var(--cadence-accent)'
                              : 'var(--cadence-bg-input)',
                          }}
                          title={`${day.label}: ${day.minutes} min`}
                        />
                      </div>
                      <span
                        className="text-[11px]"
                        style={{
                          color: isToday
                            ? 'var(--cadence-accent-text)'
                            : 'var(--cadence-text-muted)',
                          fontWeight: isToday ? 600 : 400,
                        }}
                      >
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Drawer Panel 3: Focus Forest (Lazy-mounted when selected) */}
        {drawerTab === 'forest' && (
          <div className="cadence-hairline-t p-5 sm:p-6">
            <StatsForest
              embedded
              focusSessions={focusSessions}
              reducedMotion={reducedMotion}
            />
          </div>
        )}
      </section>
    </div>
  );
}
