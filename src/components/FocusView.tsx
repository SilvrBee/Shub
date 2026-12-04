import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  Coffee,
  Flag,
  Headphones,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Square,
  Target,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { formatDateKey, getTodayKey } from '../data/initialData';
import { useDoodleCelebratePulse, useIsDoodleTheme } from '../hooks/useCadenceStyle';
import { useDialogA11y } from '../hooks/useDialogA11y';
import {
  AppStyleId,
  DEFAULT_FOCUS_SETTINGS,
  DashboardView,
  FocusPhase,
  FocusSession,
  FocusSettings,
  FocusTimerMode,
  TaskItem,
  TaskPriority,
} from '../types/dashboard';
import {
  AMBIENT_SOUND_OPTIONS,
  AmbientSoundId,
  setAmbientSoundVolume,
  startAmbientSound,
  stopAmbientSound,
} from '../utils/ambientAudio';
import {
  DEFAULT_FOCUS_DAILY_GOAL,
  FOCUS_EXTEND_MINUTES,
  FOCUS_GIVE_UP_MIN_LOG_SECONDS,
  FOCUS_JUST_5_MINUTES,
  computeFocusInsights,
  computeTimerSnapshot,
  defaultLabelForPhase,
  formatTimerClock,
  getCompletedFocusCount,
  getFocusTotalMinutes,
  getPhaseDurationMinutes,
  isCompletedWorkSession,
  isFocusWorkSession,
  readSavedDailyGoal,
  resolveNextPomodoroPhase,
  validateFocusDailyGoal,
  writeSavedDailyGoal,
} from '../utils/focusUtils';
import { deriveForestPlants } from '../utils/forestUtils';
import { playFocusChime } from '../utils/notificationSound';
import { DoodleHeaderScene } from './DoodleKit';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import { FocusChronometerDial } from './FocusChronometerDial';
import { StatsForest } from './StatsForest';
import { PortalPopover } from './ui/PortalPopover';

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
  tasks?: TaskItem[];
  nowMs?: number;
  lastOutcome?: LastFocusOutcome | null;
  notificationPermission?: FocusNotificationPermission;
  defaultFocusMinutes?: 15 | 25 | 50;
  defaultFocusLabel?: string;
  dailyGoalMinutes?: number;
  style?: AppStyleId;
  reducedMotion?: boolean;
  onUpdateFocusSettings?: (patch: Partial<FocusSettings>) => void;
  onUpdateDailyGoal?: (minutes: number) => void;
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
const DAILY_GOAL_PRESETS = [60, 90, 120, 180, 240];

type SessionLogFilter = 'all' | 'work' | 'breaks' | 'cancelled';
type StudioPanelTab = 'stats' | 'log' | 'forest';

function formatModeLabel(mode?: FocusTimerMode): string {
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
  tasks = [],
  nowMs: externalNowMs,
  lastOutcome = null,
  notificationPermission = 'default',
  defaultFocusMinutes = 25,
  defaultFocusLabel = 'Deep work sprint',
  dailyGoalMinutes: externalDailyGoalMinutes,
  style = 'classic',
  reducedMotion = false,
  onUpdateFocusSettings,
  onUpdateDailyGoal,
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

  const [studioTab, setStudioTab] = useState<StudioPanelTab>('stats');
  const [zenMode, setZenMode] = useState(false);
  const enteredFullscreenRef = useRef(false);
  const zenDialogRef = useRef<HTMLDivElement | null>(null);
  const zenExitButtonRef = useRef<HTMLButtonElement | null>(null);
  const zenTriggerRef = useRef<HTMLButtonElement | null>(null);
  const dailyGoalTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [internalDailyGoalMinutes, setInternalDailyGoalMinutes] = useState<number>(() =>
    readSavedDailyGoal()
  );
  const dailyGoalMinutes =
    externalDailyGoalMinutes !== undefined
      ? validateFocusDailyGoal(externalDailyGoalMinutes)
      : internalDailyGoalMinutes;
  const [editingGoal, setEditingGoal] = useState(false);

  const [ambientPreset, setAmbientPreset] = useState<AmbientSoundId>('off');
  const [ambientVolume, setAmbientVolume] = useState<number>(0.35);

  const [logFilter, setLogFilter] = useState<SessionLogFilter>('all');
  const [logQuery, setLogQuery] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const enterZenMode = () => {
    setZenMode(true);
    if (typeof document !== 'undefined' && !document.fullscreenElement) {
      const rootEl = document.documentElement;
      if (typeof rootEl.requestFullscreen === 'function') {
        void rootEl
          .requestFullscreen()
          .then(() => {
            enteredFullscreenRef.current = true;
          })
          .catch(() => {
            // Iframe or browser policy may block OS fullscreen; full-window fixed overlay remains active
          });
      }
    }
  };

  const exitZenMode = () => {
    setZenMode(false);
    enteredFullscreenRef.current = false;
    if (
      typeof document !== 'undefined' &&
      document.fullscreenElement &&
      typeof document.exitFullscreen === 'function'
    ) {
      void document.exitFullscreen().catch(() => {});
    }
  };

  useDialogA11y({
    isOpen: zenMode,
    containerRef: zenDialogRef,
    initialFocusRef: zenExitButtonRef,
    restoreFocusToRef: zenTriggerRef,
    onClose: exitZenMode,
  });

  useEffect(() => {
    if (!zenMode || typeof document === 'undefined') return;
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        enteredFullscreenRef.current = true;
      } else if (enteredFullscreenRef.current) {
        enteredFullscreenRef.current = false;
        setZenMode(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [zenMode]);

  // Clean up ambient sound & fullscreen when leaving Focus tab
  useEffect(() => {
    return () => {
      stopAmbientSound();
      if (
        typeof document !== 'undefined' &&
        enteredFullscreenRef.current &&
        document.fullscreenElement &&
        typeof document.exitFullscreen === 'function'
      ) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  // Persist daily goal locally
  const handleUpdateDailyGoal = (minutes: number) => {
    const clamped = validateFocusDailyGoal(minutes || DEFAULT_FOCUS_DAILY_GOAL);
    if (onUpdateDailyGoal) {
      onUpdateDailyGoal(clamped);
    } else {
      setInternalDailyGoalMinutes(writeSavedDailyGoal(clamped));
    }
  };

  const handleSelectAmbient = (preset: AmbientSoundId) => {
    setAmbientPreset(preset);
    if (preset === 'off') {
      stopAmbientSound();
    } else {
      startAmbientSound(preset, ambientVolume);
    }
  };

  const handleAmbientVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setAmbientVolume(clamped);
    if (ambientPreset !== 'off') {
      setAmbientSoundVolume(clamped);
    }
  };

  // Sync draft intention from quick-start prefill when idle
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
      setShowPomodoroConfig(false);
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

  const forestPlantCount = useMemo(
    () => deriveForestPlants(focusSessions).length,
    [focusSessions]
  );

  const insights = useMemo(
    () => computeFocusInsights(focusSessions, todayKey),
    [focusSessions, todayKey]
  );

  const goalPct =
    dailyGoalMinutes > 0
      ? Math.min(100, Math.round((todayMinutes / dailyGoalMinutes) * 100))
      : 0;
  const maxChartMinutes = Math.max(
    dailyGoalMinutes,
    60,
    ...weeklyChartData.map((d) => d.minutes)
  );
  const goalLineBottomPct = Math.min(
    96,
    Math.max(8, Math.round((dailyGoalMinutes / maxChartMinutes) * 100))
  );

  // Quick-pick task suggestions from incomplete tasks
  const suggestedTasks = useMemo(() => {
    if (!tasks || tasks.length === 0) return [];
    const priorityRank: Record<TaskPriority, number> = {
      [TaskPriority.High]: 0,
      [TaskPriority.Medium]: 1,
      [TaskPriority.Low]: 2,
      [TaskPriority.None]: 3,
    };
    return tasks
      .filter((t) => !t.completed && t.title.trim())
      .slice()
      .sort((a, b) => {
        const aDueToday = a.dueDate === todayKey ? 0 : 1;
        const bDueToday = b.dueDate === todayKey ? 0 : 1;
        if (aDueToday !== bDueToday) return aDueToday - bDueToday;
        return priorityRank[a.priority] - priorityRank[b.priority];
      })
      .slice(0, 3);
  }, [tasks, todayKey]);

  const quickIntentionChips = useMemo(() => {
    const items: Array<{ key: string; label: string; source: 'task' | 'recent' }> = [];
    const seen = new Set<string>();
    for (const t of suggestedTasks) {
      const clean = t.title.trim();
      const lower = clean.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        items.push({ key: `task-${t.id}`, label: clean, source: 'task' });
      }
    }
    for (const label of insights.recentIntentions) {
      const lower = label.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        items.push({ key: `recent-${lower}`, label, source: 'recent' });
      }
      if (items.length >= 5) break;
    }
    return items;
  }, [suggestedTasks, insights.recentIntentions]);

  const filteredSessions = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    const sorted = [...focusSessions].sort((a, b) =>
      b.completedAt.localeCompare(a.completedAt)
    );
    return sorted
      .filter((s) => {
        if (logFilter === 'work' && !isCompletedWorkSession(s)) return false;
        if (logFilter === 'breaks' && s.type !== 'break') return false;
        if (logFilter === 'cancelled' && s.status !== 'cancelled') return false;
        if (q) {
          const hay = `${s.label} ${s.note ?? ''} ${s.dateKey}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, 40);
  }, [focusSessions, logFilter, logQuery]);

  const cycleInterval = Math.max(2, Math.min(12, focusSettings.pomodoroLongBreakInterval));
  const cycleCountMod =
    focusSettings.pomodoroCompletedInCycle > 0 &&
    focusSettings.pomodoroCompletedInCycle % cycleInterval === 0 &&
    effectivePhase === 'long-break'
      ? cycleInterval
      : focusSettings.pomodoroCompletedInCycle % cycleInterval;

  const handleStartCurrent = (
    overrideMode?: FocusTimerMode,
    overridePhase?: FocusPhase,
    overrideIntention?: string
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

    const cleanIntention =
      (overrideIntention ?? intentionDraft).trim() || defaultLabelForPhase(m, p);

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

  const handleRerunSession = (session: FocusSession) => {
    if (isRunning) return;
    const nextMode: FocusTimerMode = session.mode ?? 'custom';
    setIntentionDraft(session.label);
    setSelectedMode(nextMode);
    setSelectedPhase('work');
    if (nextMode === 'custom' && session.minutes >= 1 && session.minutes <= 240) {
      onUpdateFocusSettings?.({ customMinutes: session.minutes });
    }
    setGiveUpMessage(null);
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

  const showEndBanner = Boolean(lastOutcome && !lastOutcome.dismissed && !isRunning);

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

  if (zenMode) {
    return (
      <div
        ref={zenDialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="zen-focus-dialog-title"
        className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 sm:p-10 overflow-y-auto bg-slate-50 dark:bg-[#0B0F17]"
        style={{
          backgroundColor: 'var(--cadence-bg-canvas)',
          backgroundImage: 'var(--cadence-bg-layer)',
        }}
      >
        <h2 id="zen-focus-dialog-title" className="sr-only">
          Zen Focus Sanctuary
        </h2>
        <button
          ref={zenExitButtonRef}
          type="button"
          onClick={exitZenMode}
          className="fixed top-5 right-5 z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/85 dark:bg-[#121927]/85 backdrop-blur-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap"
        >
          <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Exit Zen</span>
        </button>

        <div className="w-full max-w-lg mx-auto flex flex-col items-center gap-7">
          <FocusChronometerDial
            style={style}
            mode={effectiveMode}
            phase={effectivePhase}
            displayClock={displayClock}
            progress={progress}
            isRunning={isRunning}
            isBreak={effectivePhase !== 'work'}
            isDoodle={isDoodle}
            showEndCelebration={showEndBanner}
            reducedMotion={reducedMotion}
            zenMode={true}
            idleDurationMinutes={idleDurationMinutes}
            startTimeFormatted={startTimeFormatted}
            endTimeFormatted={endTimeFormatted}
            isExtendSession={Boolean(activeSession?.extendSessionId)}
            livePlantSessionId={livePlantSessionId}
            livePlantElapsedSeconds={livePlantElapsedSeconds}
            livePlantTargetSeconds={livePlantTargetSeconds}
            livePlantRunning={livePlantRunning}
            livePlantWilted={livePlantWilted}
            recentWiltedPlant={recentWiltedPlant !== null}
          />

          {/* Minimal Intention Line */}
          <div className="w-full max-w-sm text-center">
            <label htmlFor="focus-zen-intention" className="sr-only">
              Session intention
            </label>
            <input
              id="focus-zen-intention"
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
                  : 'Break intention...'
              }
              className="w-full px-3 py-2 rounded-lg text-center text-sm bg-transparent border border-transparent hover:border-slate-200/80 dark:hover:border-slate-800/80 focus:bg-white/70 dark:focus:bg-[#121927]/70 text-slate-900 dark:text-slate-100 placeholder:text-[color:var(--cadence-text-muted)] transition-colors"
            />
          </div>

          {/* Minimal Action Controls — STRICTLY NO PAUSE */}
          {!isRunning ? (
            <button
              type="button"
              onClick={() => handleStartCurrent()}
              className="cadence-btn-primary inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap"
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
          ) : (
            <div className="flex flex-col items-center gap-3 w-full">
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {activeSession?.mode === 'stopwatch' && (
                  <button
                    type="button"
                    onClick={() => onStopStopwatchComplete?.()}
                    className="cadence-btn-success inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Stop &amp; Complete</span>
                  </button>
                )}

                {!confirmingGiveUp && (
                  <button
                    type="button"
                    onClick={() => setConfirmingGiveUp(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors whitespace-nowrap"
                  >
                    <Flag className="w-4 h-4" aria-hidden="true" />
                    <span>Give up</span>
                  </button>
                )}
              </div>

              {confirmingGiveUp && (
                <div
                  role="alert"
                  className="w-full max-w-sm p-3.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/40 space-y-2.5 text-center"
                >
                  <p className="text-xs font-medium text-rose-900 dark:text-rose-200">
                    Give up this running session?
                  </p>
                  <div className="flex items-center justify-center gap-2">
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
              )}
            </div>
          )}

          {showEndBanner && lastOutcome && (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-center justify-center gap-2 text-xs"
            >
              <span className="text-emerald-700 dark:text-emerald-300 font-medium">
                {lastOutcome.session.minutes}m logged
              </span>
              {lastOutcome.mode !== 'stopwatch' && onExtendLastOutcome && (
                <button
                  type="button"
                  onClick={onExtendLastOutcome}
                  className="cadence-btn-success px-2.5 py-1 rounded-md text-xs font-medium transition-colors"
                >
                  +5 min extend
                </button>
              )}
              {nextPomodoroSuggestion && !focusSettings.pomodoroAutoStartNext && (
                <button
                  type="button"
                  onClick={() =>
                    handleStartCurrent('pomodoro', nextPomodoroSuggestion.phase)
                  }
                  className="px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {nextPomodoroSuggestion.label}
                </button>
              )}
              {onDismissLastOutcome && (
                <button
                  type="button"
                  onClick={onDismissLastOutcome}
                  className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-1.5 py-1"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Studio Header Bar */}
      <div className="editorial-rise editorial-rise-1 flex flex-wrap items-center justify-between gap-4 px-0.5">
        <div className="min-w-0">
          <span className="editorial-kicker">
            <span className="editorial-marker" aria-hidden="true">
              06
            </span>
            <span className="editorial-kicker-text">Chronometer Studio</span>
          </span>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Focus
            </h1>
            <p
              aria-label="Focus summary"
              className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400"
            >
              <span>{todayMinutes}m today</span>
              <span aria-hidden="true" className="mx-1.5 opacity-45">·</span>
              <span>{(weeklyMinutes / 60).toFixed(1)}h past 7d</span>
              <span aria-hidden="true" className="mx-1.5 opacity-45">·</span>
              <span>{completedCount} completed</span>
              {insights.streakDays > 0 && (
                <>
                  <span aria-hidden="true" className="mx-1.5 opacity-45">·</span>
                  <span className="text-blue-600 dark:text-blue-400 font-medium">
                    {insights.streakDays}d streak
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Daily Goal Trigger */}
          <div className="relative">
            <button
              ref={dailyGoalTriggerRef}
              type="button"
              onClick={() => setEditingGoal((v) => !v)}
              aria-haspopup="dialog"
              aria-expanded={editingGoal}
              className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121927] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Target className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span className="font-mono tabular-nums">
                {todayMinutes}/{dailyGoalMinutes}m
              </span>
              <span
                aria-hidden="true"
                className="w-12 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden hidden sm:inline-block"
              >
                <span
                  className="block h-full transition-[width] duration-300"
                  style={{ width: `${goalPct}%`, backgroundColor: 'var(--cadence-accent-solid)' }}
                />
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                {goalPct}%
              </span>
            </button>

            <PortalPopover
              open={editingGoal}
              anchorEl={dailyGoalTriggerRef.current}
              onClose={() => setEditingGoal(false)}
              align="end"
              minWidth={256}
              maxWidth={272}
              maxHeight={260}
              role="dialog"
              ariaLabelledBy="daily-focus-target-title"
              trapFocus
              autoFocus
              restoreFocusOnClose
              className="p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span
                  id="daily-focus-target-title"
                  className="text-xs font-medium text-slate-800 dark:text-slate-100"
                >
                  Daily Focus Target
                </span>
                <button
                  type="button"
                  onClick={() => setEditingGoal(false)}
                  className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  Done
                </button>
              </div>
              <div
                role="group"
                aria-label="Daily focus target presets"
                className="grid grid-cols-5 gap-1"
              >
                {DAILY_GOAL_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={dailyGoalMinutes === mins}
                    onClick={() => handleUpdateDailyGoal(mins)}
                    className={`py-1 rounded text-[11px] font-mono tabular-nums transition-colors ${
                      dailyGoalMinutes === mins
                        ? 'cadence-btn-primary font-medium'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
              <label className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>Custom (min)</span>
                <input
                  type="number"
                  min={15}
                  max={600}
                  step={15}
                  value={dailyGoalMinutes}
                  onChange={(e) => handleUpdateDailyGoal(Number(e.target.value))}
                  className="w-20 px-2 py-1 rounded text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </label>
            </PortalPopover>
          </div>

          {/* Zen Sanctuary Toggle */}
          <button
            ref={zenTriggerRef}
            type="button"
            onClick={enterZenMode}
            aria-pressed={zenMode}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 bg-white dark:bg-[#121927] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Zen View</span>
          </button>

          {isDoodle && (
            <DoodleHeaderScene
              tab={DashboardView.Focus}
              mascotOverride={
                isDoodleCelebrating || showEndBanner ? 'celebrating' : isRunning ? 'focused' : 'idle'
              }
            />
          )}
        </div>
      </div>

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Primary Focal Chronometer Sanctuary */}
        <section
          aria-label="Focus Timer"
          className="lg:col-span-7 editorial-rise editorial-rise-2 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-7 space-y-6"
        >
          {/* Mode Switcher & Contextual Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Focus Timer Modes"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/80 rounded-lg"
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

            {!isRunning && effectiveMode === 'pomodoro' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  role="group"
                  aria-label="Pomodoro phase"
                  className="flex flex-wrap items-center gap-1.5"
                >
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
                  ).map((ph) => (
                    <button
                      key={ph.id}
                      type="button"
                      aria-pressed={selectedPhase === ph.id}
                      onClick={() => setSelectedPhase(ph.id)}
                      className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        selectedPhase === ph.id
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Intervals</span>
                </button>
              </div>
            )}

            {!isRunning && effectiveMode === 'custom' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  role="group"
                  aria-label="Custom focus duration presets"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {CUSTOM_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      aria-pressed={focusSettings.customMinutes === mins}
                      onClick={() => handlePatchSettings({ customMinutes: mins })}
                      className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        focusSettings.customMinutes === mins
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
                <label className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 ml-1">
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
                    className="w-14 px-2 py-1 rounded-md text-xs font-mono tabular-nums bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <span>min</span>
                </label>
              </div>
            )}

            {isRunning && effectiveMode === 'pomodoro' && (
              <div
                className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400"
                aria-label="Pomodoro cycle progress"
              >
                {Array.from({ length: cycleInterval }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`h-1.5 w-3.5 rounded-sm transition-colors ${
                      idx < cycleCountMod
                        ? ''
                        : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                    style={
                      idx < cycleCountMod
                        ? { backgroundColor: 'var(--cadence-accent-solid)' }
                        : undefined
                    }
                  />
                ))}
                <span className="ml-1">
                  {cycleCountMod}/{cycleInterval}
                </span>
              </div>
            )}
          </div>

          {/* Collapsible Pomodoro Intervals Config */}
          {!isRunning && effectiveMode === 'pomodoro' && showPomodoroConfig && (
            <div className="p-4 rounded-lg bg-slate-50/80 dark:bg-[#0B0F17]/80 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Cycle {cycleCountMod}/{cycleInterval} before long break
                </span>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    Auto-start next phase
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
            </div>
          )}

          {/* Focal Precision Chronometer Dial + Botanical Specimen */}
          <div className="border-y border-slate-100 dark:border-slate-800/80 py-5">
            <FocusChronometerDial
              style={style}
              mode={effectiveMode}
              phase={effectivePhase}
              displayClock={displayClock}
              progress={progress}
              isRunning={isRunning}
              isBreak={effectivePhase !== 'work'}
              isDoodle={isDoodle}
              showEndCelebration={showEndBanner}
              reducedMotion={reducedMotion}
              zenMode={false}
              idleDurationMinutes={idleDurationMinutes}
              startTimeFormatted={startTimeFormatted}
              endTimeFormatted={endTimeFormatted}
              isExtendSession={Boolean(activeSession?.extendSessionId)}
              livePlantSessionId={livePlantSessionId}
              livePlantElapsedSeconds={livePlantElapsedSeconds}
              livePlantTargetSeconds={livePlantTargetSeconds}
              livePlantRunning={livePlantRunning}
              livePlantWilted={livePlantWilted}
              recentWiltedPlant={recentWiltedPlant !== null}
            />
          </div>

          {/* Intention Input, Quick Picks & Action Deck — STRICTLY NO PAUSE */}
          <div className="space-y-4">
            <div className="space-y-2">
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
                    ? 'What are you committing to right now?'
                    : 'Optional break intention (stretch, water, walk)...'
                }
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-[color:var(--cadence-text-muted)]"
              />

              {!isRunning && effectivePhase === 'work' && quickIntentionChips.length > 0 && (
                <div
                  role="group"
                  aria-label="Quick pick session intentions"
                  className="flex flex-wrap items-center gap-1.5 pt-0.5"
                >
                  <span className="text-[11px] cadence-text-muted mr-1">
                    Quick pick:
                  </span>
                  {quickIntentionChips.map((item) => {
                    const active =
                      intentionDraft.trim().toLowerCase() === item.label.toLowerCase();
                    return (
                      <button
                        key={item.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setIntentionDraft(item.label)}
                        className={`px-2 py-1 rounded-md text-[11px] transition-colors max-w-[190px] truncate border ${
                          active
                            ? 'border-blue-500/60 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                        title={
                          item.source === 'task'
                            ? `Task: ${item.label}`
                            : `Recent: ${item.label}`
                        }
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {!isRunning ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleStartCurrent()}
                    className="cadence-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0"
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
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap shrink-0"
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
                    className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 underline-offset-2 hover:underline"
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
                      className="cadence-btn-success inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                    >
                      <Square className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Stop &amp; Complete</span>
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
                    <div
                      role="alert"
                      className="w-full p-3.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 space-y-2"
                    >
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
                          ? 'Under 60 seconds elapsed — giving up logs nothing.'
                          : activeSession?.phase === 'work'
                            ? 'Over 60 seconds elapsed — elapsed minutes still count toward totals as a cancelled session.'
                            : 'Over 60 seconds elapsed — break will be logged as cancelled.'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Give-up Feedback */}
            {giveUpMessage && !isRunning && (
              <div
                role="status"
                aria-live="polite"
                className="px-3.5 py-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 flex items-center justify-between gap-3"
              >
                <p className="text-xs text-amber-900 dark:text-amber-200">{giveUpMessage}</p>
                <button
                  type="button"
                  onClick={() => setGiveUpMessage(null)}
                  className="text-[11px] text-amber-800 dark:text-amber-300 hover:underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* End-of-Session Outcome & Quick Continuations */}
            {showEndBanner && lastOutcome && (
              <div
                role="status"
                aria-live="polite"
                className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                      {lastOutcome.phase === 'work'
                        ? `Session complete — ${lastOutcome.session.minutes}m logged`
                        : `Break complete — ${lastOutcome.session.minutes}m`}
                    </p>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                      {lastOutcome.caughtUpOffline
                        ? 'Finished while away and auto-logged at the original end time.'
                        : lastOutcome.autoStartedNext
                          ? `Logged "${lastOutcome.session.label}". Next phase started automatically.`
                          : `Logged "${lastOutcome.session.label}".`}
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
                      className="cadence-btn-success inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors"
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

          {/* Audio, Soundscapes & Alert Studio Footer */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
            {/* Ambient Soundscapes */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Soundscape</span>
                </span>
                <div
                  role="group"
                  aria-label="Ambient soundscape"
                  className="inline-flex flex-wrap items-center gap-1 p-0.5 bg-slate-100/90 dark:bg-slate-800/80 rounded-lg"
                >
                  {AMBIENT_SOUND_OPTIONS.map((opt) => {
                    const active = ambientPreset === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSelectAmbient(opt.id)}
                        title={opt.hint}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {ambientPreset !== 'off' && (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="focus-ambient-volume"
                    className="text-[11px] text-slate-500 dark:text-slate-400"
                  >
                    Ambience
                  </label>
                  <input
                    id="focus-ambient-volume"
                    type="range"
                    min={5}
                    max={100}
                    step={5}
                    value={Math.round(ambientVolume * 100)}
                    onChange={(e) => handleAmbientVolumeChange(Number(e.target.value) / 100)}
                    className="w-20 accent-blue-600 dark:accent-blue-400 cursor-pointer"
                  />
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 w-8">
                    {Math.round(ambientVolume * 100)}%
                  </span>
                </div>
              )}
            </div>

            {/* Chime & Notifications */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                {focusSettings.chimeVolume > 0 ? (
                  <Volume2 className="w-3.5 h-3.5 cadence-text-muted" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 cadence-text-muted" aria-hidden="true" />
                )}
                <label
                  htmlFor="focus-chime-volume"
                  className="text-xs text-slate-500 dark:text-slate-400"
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
                  className="w-20 accent-blue-600 dark:accent-blue-400 cursor-pointer"
                />
                <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 w-8">
                  {Math.round(focusSettings.chimeVolume * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => playFocusChime(focusSettings.chimeVolume, effectivePhase)}
                  className="px-2 py-0.5 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Test
                </button>
              </div>

              <div className="flex items-center gap-2">
                {notificationPermission === 'granted' ? (
                  <span className="inline-flex items-center gap-1.5 text-xs cadence-status-success">
                    <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Desktop alerts on</span>
                  </span>
                ) : notificationPermission === 'denied' ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Alerts blocked in browser</span>
                  </span>
                ) : notificationPermission === 'unsupported' ? (
                  <span className="inline-flex items-center gap-1.5 text-xs cadence-text-muted">
                    <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Notifications unsupported</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRequestNotificationPermission?.()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
                  >
                    <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Enable desktop alerts</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT: Studio Companion Panel (7-Day Stats · Session Log · Forest) */}
        <section
          aria-label="Focus activity shelf"
          className="lg:col-span-5 editorial-rise editorial-rise-3 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
        >
            {/* Segmented Studio Panel Switcher */}
            <div className="px-4 sm:px-5 py-3 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/60 dark:bg-[#0B0F17]/40">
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
                      meta: `${(weeklyMinutes / 60).toFixed(1)}h`,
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
                  const active = studioTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setStudioTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white dark:bg-[#121927] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="font-mono tabular-nums text-[11px] opacity-70">
                        {tab.meta}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Panel 1: 7-Day Stats & Focus Insights */}
            {studioTab === 'stats' && (
              <div className="p-5 space-y-5">
                {/* Daily Target Progress */}
                <div className="space-y-2 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Today&apos;s Focus Goal
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {todayMinutes >= dailyGoalMinutes
                        ? `Target reached (+${todayMinutes - dailyGoalMinutes}m)`
                        : `${dailyGoalMinutes - todayMinutes}m remaining`}
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Today's focus goal progress"
                    aria-valuenow={goalPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden"
                  >
                    <div
                      className="h-full transition-[width] duration-300"
                      style={{
                        width: `${goalPct}%`,
                        backgroundColor:
                          todayMinutes >= dailyGoalMinutes
                            ? 'var(--cadence-success-solid)'
                            : 'var(--cadence-accent-solid)',
                      }}
                    />
                  </div>
                </div>

                {/* 3-Column Quantitative Snapshot */}
                <div className="grid grid-cols-3 gap-3 pb-4 border-b border-slate-100 dark:border-slate-800/80">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Avg Session</p>
                    <p className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                      {insights.avgSessionMinutes}m
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Completion</p>
                    <p className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                      {insights.completionRatePct}%
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Peak Window</p>
                    <p className="mt-1 font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {insights.peakWindowLabel}
                    </p>
                  </div>
                </div>

                {/* 7-Day Focus Output Bar Chart */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      7-Day Focus Output
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      Goal {dailyGoalMinutes}m/day
                    </p>
                  </div>
                  <div className="relative pt-2">
                    {/* Goal hairline */}
                    <div
                      aria-hidden="true"
                      className="absolute left-0 right-0 border-t border-dashed border-slate-300/80 dark:border-slate-700/80 pointer-events-none"
                      style={{ bottom: `calc(20px + ${goalLineBottomPct * 0.72}%)` }}
                    />
                    <div className="grid grid-cols-7 gap-2 items-end h-32 relative z-10">
                      {weeklyChartData.map((day) => {
                        const heightPct = Math.max(
                          6,
                          Math.round((day.minutes / maxChartMinutes) * 100)
                        );
                        const isToday = day.dateKey === todayKey;
                        const hitGoal = day.minutes >= dailyGoalMinutes;
                        return (
                          <div
                            key={day.dateKey}
                            className="flex flex-col items-center h-full justify-end gap-1.5"
                          >
                            <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                              {day.minutes}m
                            </span>
                            <div className="w-full max-w-[28px] flex-1 flex items-end">
                              <div
                                className="w-full rounded-t-md transition-[height] duration-300"
                                style={{
                                  height: `${heightPct}%`,
                                  backgroundColor: isToday
                                    ? 'var(--cadence-accent-solid)'
                                    : hitGoal
                                      ? 'var(--cadence-success-solid)'
                                      : 'var(--cadence-svg-gridline)',
                                }}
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
                  </div>
                </div>

                {/* Mode Distribution */}
                {insights.modeBreakdown.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Mode Mix
                      </p>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Best {insights.longestSessionMinutes}m
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800">
                      {insights.modeBreakdown.map((item, idx) => {
                        const colors = [
                          'var(--cadence-accent-solid)',
                          'var(--cadence-success-solid)',
                          'var(--cadence-area-people)',
                          'var(--cadence-area-muted)',
                        ];
                        return (
                          <div
                            key={item.mode}
                            style={{
                              width: `${Math.max(4, item.sharePct)}%`,
                              backgroundColor: colors[idx % colors.length],
                            }}
                            title={`${item.label}: ${item.minutes}m (${item.sharePct}%)`}
                          />
                        );
                      })}
                    </div>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {insights.modeBreakdown.map((item, idx) => (
                        <span key={item.mode}>
                          {idx > 0 && <span className="mx-1.5 opacity-45">·</span>}
                          <span>
                            {item.label} {item.sharePct}%
                          </span>
                        </span>
                      ))}
                    </p>
                  </div>
                )}

                {/* Today's Chronological Rhythm */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Today&apos;s Sessions
                    </p>
                    <button
                      type="button"
                      onClick={() => setStudioTab('log')}
                      className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      View all
                    </button>
                  </div>

                  {insights.todaySessions.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-1">
                      No sessions logged today yet. Start a block to build momentum.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800/70 max-h-40 overflow-y-auto">
                      {insights.todaySessions.map((s) => (
                        <li
                          key={s.id}
                          className="py-1.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="font-mono tabular-nums text-[11px] cadence-text-muted shrink-0">
                              {formatClockTime(s.completedAt) || 'Today'}
                            </span>
                            <span className="text-slate-800 dark:text-slate-200 truncate">
                              {s.label}
                            </span>
                            {s.type === 'break' && (
                              <span className="text-[10px] cadence-status-success shrink-0">
                                Break
                              </span>
                            )}
                            {s.status === 'cancelled' && (
                              <span className="text-[10px] cadence-status-warning shrink-0">
                                Cancelled
                              </span>
                            )}
                          </div>
                          <span className="font-mono tabular-nums text-[11px] font-medium text-slate-600 dark:text-slate-300 shrink-0">
                            {s.minutes}m
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {/* Panel 2: Session Log */}
            {studioTab === 'log' && (
              <div>
                <div className="px-4 sm:px-5 py-3.5 space-y-3 border-b border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {completedCount} completed ·{' '}
                      {focusSessions.filter((s) => s.type === 'break').length} breaks ·{' '}
                      {
                        focusSessions.filter(
                          (s) => isFocusWorkSession(s) && s.status === 'cancelled'
                        ).length
                      }{' '}
                      cancelled
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[140px]">
                      <Search
                        className="w-3.5 h-3.5 cadence-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={logQuery}
                        onChange={(e) => setLogQuery(e.target.value)}
                        placeholder="Filter log..."
                        aria-label="Search focus session log"
                        className="w-full pl-8 pr-2.5 py-1.5 rounded-md text-xs bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-[color:var(--cadence-text-muted)]"
                      />
                    </div>

                    <div
                      role="group"
                      aria-label="Filter focus session log"
                      className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800/80 rounded-lg"
                    >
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
                          aria-pressed={logFilter === tab.id}
                          onClick={() => setLogFilter(tab.id)}
                          className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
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
                </div>

                {filteredSessions.length === 0 ? (
                  <EmptyStateIllustration
                    kind="focus"
                    title={
                      logQuery.trim()
                        ? 'No matching sessions'
                        : logFilter === 'all'
                          ? 'No focus sessions recorded yet'
                          : `No ${logFilter} sessions yet`
                    }
                    description="Start a Pomodoro, custom block, stopwatch, or 5-minute sprint to begin tracking."
                  />
                ) : (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[460px] overflow-y-auto">
                    {filteredSessions.map((session) => {
                      const isBreak = session.type === 'break';
                      const isCancelled = session.status === 'cancelled';
                      const isEditingNote = editingNoteId === session.id;
                      const isConfirmDelete = confirmDeleteId === session.id;

                      return (
                        <li
                          key={session.id}
                          className="px-4 sm:px-5 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-sm">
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
                              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                                {session.dateKey}
                                {session.completedAt
                                  ? ` · ${formatClockTime(session.completedAt)}`
                                  : ''}
                                {session.mode ? ` · ${formatModeLabel(session.mode)}` : ''}
                              </p>

                              {!isEditingNote && session.note && (
                                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                                  {session.note}
                                </p>
                              )}

                              {isEditingNote && (
                                <div className="mt-2 flex items-center gap-1.5">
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
                                    className="cadence-btn-primary inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium"
                                  >
                                    <Check className="w-3 h-3" aria-hidden="true" />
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

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`font-mono tabular-nums text-xs font-semibold mr-1 ${
                                  isBreak
                                    ? 'cadence-status-success'
                                    : isCancelled
                                      ? 'cadence-status-warning'
                                      : 'text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {session.minutes}m
                              </span>

                              {!isRunning && !isBreak && (
                                <button
                                  type="button"
                                  title="Load this session intention"
                                  aria-label={`Load ${session.label}`}
                                  onClick={() => handleRerunSession(session)}
                                  className="p-1 rounded cadence-text-muted hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}

                              {onUpdateSessionNote && !isEditingNote && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingNoteId(session.id);
                                    setNoteDraft(session.note ?? '');
                                    setConfirmDeleteId(null);
                                  }}
                                  className="text-[11px] cadence-text-muted hover:text-slate-700 dark:hover:text-slate-200 px-1.5 py-0.5 rounded"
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
                                    className="p-1 rounded cadence-text-muted hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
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
              </div>
            )}

            {/* Panel 3: Focus Forest (Lazy-mounted when selected) */}
            {studioTab === 'forest' && (
              <div className="p-4 sm:p-5">
                <StatsForest
                  embedded
                  focusSessions={focusSessions}
                  reducedMotion={reducedMotion}
                />
              </div>
            )}
        </section>
      </div>
    </div>
  );
}
