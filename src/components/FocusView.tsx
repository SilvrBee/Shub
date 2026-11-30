import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  Eye,
  Flag,
  Keyboard,
  Maximize2,
  Play,
  Plus,
  SlidersHorizontal,
  Square,
  Star,
  Target,
  Timer,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { getTodayKey } from '../data/initialData';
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
  computeFocusRhythmInsights,
  formatFocusSessionNote,
  parseFocusSessionNote,
} from '../utils/focusAnalyticsUtils';
import {
  AMBIENT_SOUNDSCAPES,
  AmbientSoundscapeId,
  setAmbientSoundscapeVolume,
  startAmbientSoundscape,
  stopAmbientSoundscape,
} from '../utils/focusAudio';
import {
  FOCUS_EXTEND_MINUTES,
  FOCUS_GIVE_UP_MIN_LOG_SECONDS,
  FOCUS_JUST_5_MINUTES,
  computeTimerSnapshot,
  defaultLabelForPhase,
  formatTimerClock,
  getPhaseDurationMinutes,
  resolveNextPomodoroPhase,
} from '../utils/focusUtils';
import { playFocusChime } from '../utils/notificationSound';
import { DoodleHeaderScene, DoodleMascot } from './DoodleKit';
import { FocusLivePlant } from './FocusLivePlant';
import { FocusBreathingPacer } from './focus/FocusBreathingPacer';
import { FocusChecklist, FocusMicroStep } from './focus/FocusChecklist';
import { FocusChronometerDial } from './focus/FocusChronometerDial';
import { FocusStudioDeck, SecondaryDrawerTab } from './focus/FocusStudioDeck';
import { FocusZenOverlay } from './focus/FocusZenOverlay';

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
const DAILY_GOAL_OPTIONS = [60, 90, 120, 180, 240];
const SUBJECT_PRESETS = [
  'Deep Reading',
  'Problem Sets',
  'Active Recall',
  'Revision',
  'Mock Practice',
  'Writing',
];

const STORAGE_GOAL_KEY = 'cadence:focus-daily-goal-min:v1';
const STORAGE_STEPS_KEY = 'cadence:focus-microsteps:v1';
const STORAGE_DRIFT_KEY = 'cadence:focus-distractions:v1';
const STORAGE_AUDIO_VOL_KEY = 'cadence:focus-ambient-vol:v1';

function readStoredNumber(key: string, fallback: number, min: number, max: number): number {
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  } catch {
    return fallback;
  }
}

function readStoredSteps(): FocusMicroStep[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_STEPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is FocusMicroStep =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.text === 'string' &&
          typeof item.done === 'boolean'
      )
      .slice(0, 8);
  } catch {
    return [];
  }
}

function readStoredDistractionMap(): Record<string, number> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_DRIFT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeStoredJson(key: string, value: unknown): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function formatPhaseTitle(mode: FocusTimerMode, phase: FocusPhase): string {
  if (phase === 'short-break') return 'Short Break';
  if (phase === 'long-break') return 'Long Break';
  if (mode === 'stopwatch') return 'Stopwatch Focus';
  if (mode === 'just-5') return 'Just 5 Minutes';
  if (mode === 'custom') return 'Custom Focus';
  return 'Pomodoro Work';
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
  const [showGoalPicker, setShowGoalPicker] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [zenOpen, setZenOpen] = useState(false);
  const [confirmingGiveUp, setConfirmingGiveUp] = useState(false);
  const [giveUpMessage, setGiveUpMessage] = useState<string | null>(null);
  const [recentWiltedPlant, setRecentWiltedPlant] = useState<{
    sessionId: string;
    elapsedSeconds: number;
    targetDurationSeconds: number | null;
  } | null>(null);

  const [drawerTab, setDrawerTab] = useState<SecondaryDrawerTab | null>('stats');

  // Local studio conveniences (zero Firestore schema changes)
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<number>(() =>
    readStoredNumber(STORAGE_GOAL_KEY, 120, 15, 720)
  );
  const [microSteps, setMicroSteps] = useState<FocusMicroStep[]>(() => readStoredSteps());
  const [distractionMap, setDistractionMap] = useState<Record<string, number>>(() =>
    readStoredDistractionMap()
  );

  // Ambient soundscape state (off by default, tears down cleanly on unmount)
  const [ambientPreset, setAmbientPreset] = useState<AmbientSoundscapeId>('off');
  const [ambientVolume, setAmbientVolume] = useState<number>(() =>
    readStoredNumber(STORAGE_AUDIO_VOL_KEY, 0.35, 0.05, 1)
  );
  const [lastNonOffPreset, setLastNonOffPreset] = useState<AmbientSoundscapeId>('rain');

  // End-of-session outcome rating & reflection
  const [outcomeRating, setOutcomeRating] = useState<number | null>(null);
  const [outcomeReflection, setOutcomeReflection] = useState('');
  const [outcomeSavedNotice, setOutcomeSavedNotice] = useState(false);

  // Sync draft intention from quick-start prefill when idle
  useEffect(() => {
    if (!isRunning && defaultFocusLabel) {
      setIntentionDraft(defaultFocusLabel);
    }
  }, [defaultFocusLabel, isRunning]);

  // Reflect active session mode/phase & clear give-up confirmation when session changes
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

  // Suggest next Pomodoro phase automatically when the previous phase finishes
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

  // Reset end-of-session rating editor when a new outcome arrives
  useEffect(() => {
    if (!lastOutcome) return;
    const parsed = parseFocusSessionNote(lastOutcome.session.note);
    setOutcomeRating(parsed.rating);
    setOutcomeReflection(parsed.text);
    setOutcomeSavedNotice(false);
  }, [lastOutcome?.session.id]);

  // Clean up ambient sound when leaving Focus tab
  useEffect(() => {
    return () => {
      stopAmbientSoundscape();
    };
  }, []);

  const handleSelectAmbient = useCallback(
    (preset: AmbientSoundscapeId) => {
      setAmbientPreset(preset);
      if (preset !== 'off') {
        setLastNonOffPreset(preset);
      }
      startAmbientSoundscape(preset, ambientVolume);
    },
    [ambientVolume]
  );

  const handleAmbientVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0.05, Math.min(1, nextVol));
    setAmbientVolume(clamped);
    writeStoredJson(STORAGE_AUDIO_VOL_KEY, clamped);
    setAmbientSoundscapeVolume(clamped);
  };

  const activeDistractionCount = activeSession ? distractionMap[activeSession.id] ?? 0 : 0;

  const handleTapDistraction = useCallback(() => {
    if (!activeSession) return;
    setDistractionMap((prev) => {
      const next = {
        ...prev,
        [activeSession.id]: (prev[activeSession.id] ?? 0) + 1,
      };
      // Keep storage bounded to latest 15 session keys
      const keys = Object.keys(next);
      if (keys.length > 15) {
        delete next[keys[0]];
      }
      writeStoredJson(STORAGE_DRIFT_KEY, next);
      return next;
    });
  }, [activeSession]);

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

  const insights = useMemo(
    () => computeFocusRhythmInsights(focusSessions, todayKey),
    [focusSessions, todayKey]
  );

  const dailyGoalPct = Math.min(
    100,
    Math.round((insights.todayMinutes / Math.max(15, dailyGoalMinutes)) * 100)
  );

  const cycleInterval = Math.max(2, Math.min(12, focusSettings.pomodoroLongBreakInterval));
  const cycleCountMod =
    focusSettings.pomodoroCompletedInCycle > 0 &&
    focusSettings.pomodoroCompletedInCycle % cycleInterval === 0 &&
    effectivePhase === 'long-break'
      ? cycleInterval
      : focusSettings.pomodoroCompletedInCycle % cycleInterval;

  const handleStartCurrent = useCallback(
    (overrideMode?: FocusTimerMode, overridePhase?: FocusPhase) => {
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
    },
    [
      defaultFocusMinutes,
      focusSettings,
      intentionDraft,
      onCompleteFocusSession,
      onStartFocusSession,
      selectedMode,
      selectedPhase,
    ]
  );

  // Studio keyboard shortcuts (Space start when idle, F Zen mode, M soundscape mute, D drift tap)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setZenOpen((prev) => !prev);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        if (ambientPreset === 'off') {
          handleSelectAmbient(lastNonOffPreset);
        } else {
          handleSelectAmbient('off');
        }
      } else if ((e.key === 'd' || e.key === 'D') && isRunning) {
        e.preventDefault();
        handleTapDistraction();
      } else if (e.key === ' ' && !isRunning && !zenOpen) {
        e.preventDefault();
        handleStartCurrent();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    ambientPreset,
    handleSelectAmbient,
    handleStartCurrent,
    handleTapDistraction,
    isRunning,
    lastNonOffPreset,
    zenOpen,
  ]);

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

  const handleUpdateDailyGoal = (minutes: number) => {
    const clean = Math.max(15, Math.min(720, Math.round(minutes)));
    setDailyGoalMinutes(clean);
    writeStoredJson(STORAGE_GOAL_KEY, clean);
    setShowGoalPicker(false);
  };

  const handleAddMicroStep = (text: string) => {
    setMicroSteps((prev) => {
      const next = [
        ...prev,
        { id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, done: false },
      ].slice(0, 8);
      writeStoredJson(STORAGE_STEPS_KEY, next);
      return next;
    });
  };

  const handleToggleMicroStep = (id: string) => {
    setMicroSteps((prev) => {
      const next = prev.map((item) => (item.id === id ? { ...item, done: !item.done } : item));
      writeStoredJson(STORAGE_STEPS_KEY, next);
      return next;
    });
  };

  const handleRemoveMicroStep = (id: string) => {
    setMicroSteps((prev) => {
      const next = prev.filter((item) => item.id !== id);
      writeStoredJson(STORAGE_STEPS_KEY, next);
      return next;
    });
  };

  const handleClearDoneSteps = () => {
    setMicroSteps((prev) => {
      const next = prev.filter((item) => !item.done);
      writeStoredJson(STORAGE_STEPS_KEY, next);
      return next;
    });
  };

  const showEndBanner = lastOutcome && !lastOutcome.dismissed && !isRunning;

  const outcomeDistractionCount = lastOutcome
    ? distractionMap[lastOutcome.session.id] ?? null
    : null;

  const saveOutcomeFeedback = (nextRating: number | null, nextReflection: string) => {
    if (!lastOutcome || !onUpdateSessionNote) return;
    const formatted = formatFocusSessionNote(
      nextReflection,
      nextRating,
      outcomeDistractionCount
    );
    onUpdateSessionNote(lastOutcome.session.id, formatted);
    setOutcomeSavedNotice(true);
  };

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

  const startCtaLabel =
    effectiveMode === 'stopwatch'
      ? 'Start Stopwatch'
      : effectiveMode === 'just-5'
        ? 'Start 5m Quick Focus'
        : effectivePhase === 'short-break'
          ? `Start Short Break (${idleDurationMinutes}m)`
          : effectivePhase === 'long-break'
            ? `Start Long Break (${idleDurationMinutes}m)`
            : `Start Focus (${idleDurationMinutes}m)`;

  const dialSubtitle =
    effectiveMode === 'stopwatch'
      ? isRunning
        ? 'Counting up'
        : 'Open stopwatch'
      : isRunning
        ? `${Math.round(progress * 100)}% elapsed`
        : `${idleDurationMinutes} min block`;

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

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Studio Header Strip */}
      <header className="editorial-rise editorial-rise-1 flex flex-wrap items-center justify-between gap-3 px-0.5">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Focus
          </h1>
          <p
            aria-label="Focus summary"
            className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400"
          >
            <span>
              {insights.todayMinutes}/{dailyGoalMinutes}m today
            </span>
            <span aria-hidden="true" className="mx-1.5 opacity-45">·</span>
            <span>{insights.streak.currentStreakDays}d streak</span>
            <span aria-hidden="true" className="mx-1.5 opacity-45">·</span>
            <span>{insights.completedCount} completed</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDoodle && (
            <DoodleHeaderScene
              tab={DashboardView.Focus}
              mascotOverride={
                isDoodleCelebrating || showEndBanner ? 'celebrating' : isRunning ? 'focused' : 'idle'
              }
            />
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowShortcuts((v) => !v)}
              aria-expanded={showShortcuts}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 border border-[var(--cadence-border-color)] bg-[var(--cadence-bg-card)] hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Shortcuts</span>
            </button>

            {showShortcuts && (
              <div
                role="dialog"
                aria-label="Focus keyboard shortcuts"
                className="absolute right-0 mt-2 w-60 p-3.5 rounded-xl border border-[var(--cadence-border-color)] bg-[var(--cadence-bg-popover)] text-[var(--cadence-popover-text)] shadow-lg z-30 space-y-2 text-xs"
              >
                <p className="font-semibold">Studio shortcuts</p>
                <div className="space-y-1.5 text-[11px] font-mono tabular-nums text-[var(--cadence-popover-muted)]">
                  <div className="flex justify-between">
                    <span>Start session</span>
                    <span className="font-semibold text-[var(--cadence-popover-text)]">Space</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Zen sanctuary</span>
                    <span className="font-semibold text-[var(--cadence-popover-text)]">F</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Toggle ambience</span>
                    <span className="font-semibold text-[var(--cadence-popover-text)]">M</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Mind wandered</span>
                    <span className="font-semibold text-[var(--cadence-popover-text)]">D</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setZenOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 border border-[var(--cadence-border-color)] bg-[var(--cadence-bg-card)] hover:border-blue-500/60 hover:text-blue-700 dark:hover:text-blue-300 transition-colors whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Zen mode</span>
          </button>
        </div>
      </header>

      {/* Main Asymmetric Studio Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Primary Chronometer Stage */}
        <section
          aria-label="Focus Timer"
          className="lg:col-span-8 editorial-rise editorial-rise-2 cadence-card bg-[var(--cadence-bg-card)] border border-[var(--cadence-border-color)] rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-5"
        >
          {/* Mode Tabs + Contextual Duration Controls */}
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
                {CUSTOM_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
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
                    className="w-14 px-2 py-1 rounded-md text-xs font-mono tabular-nums bg-[var(--cadence-bg-input)] border border-[var(--cadence-border-color)] text-slate-900 dark:text-slate-100"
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
                    className={`h-1.5 w-3 rounded-sm transition-colors ${
                      idx < cycleCountMod
                        ? 'bg-blue-600 dark:bg-blue-400'
                        : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                ))}
                <span className="ml-1">
                  {cycleCountMod}/{cycleInterval}
                </span>
              </div>
            )}
          </div>

          {/* Collapsible Pomodoro Intervals Config (flat surface, no nested card border) */}
          {!isRunning && effectiveMode === 'pomodoro' && showPomodoroConfig && (
            <div className="p-4 rounded-lg bg-slate-50/80 dark:bg-slate-900/50 border-y border-[var(--cadence-border-subtle)] space-y-3">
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
                    className="w-full px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums bg-[var(--cadence-bg-input)] border border-[var(--cadence-border-color)] text-slate-900 dark:text-slate-100"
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
                    className="w-full px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums bg-[var(--cadence-bg-input)] border border-[var(--cadence-border-color)] text-slate-900 dark:text-slate-100"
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
                    className="w-full px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums bg-[var(--cadence-bg-input)] border border-[var(--cadence-border-color)] text-slate-900 dark:text-slate-100"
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
                    className="w-full px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums bg-[var(--cadence-bg-input)] border border-[var(--cadence-border-color)] text-slate-900 dark:text-slate-100"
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

          {/* Hero Chronometer + Botanical Companion */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6 sm:gap-10 py-2">
            <FocusChronometerDial
              style={style}
              mode={effectiveMode}
              phase={effectivePhase}
              displayClock={displayClock}
              progress={progress}
              isRunning={isRunning}
              reducedMotion={reducedMotion}
              phaseTitle={formatPhaseTitle(effectiveMode, effectivePhase)}
              subtitle={dialSubtitle}
            />

            <div className="flex flex-col items-center sm:items-start gap-3 text-center sm:text-left">
              <div className="flex items-center gap-4">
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
                  <DoodleMascot
                    state={
                      isRunning ? 'focused' : showEndBanner ? 'celebrating' : 'idle'
                    }
                    size={76}
                  />
                )}
              </div>

              {/* Quiet Unboxed Session Clock Metadata */}
              <div className="space-y-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {isRunning && startTimeFormatted ? (
                  <p>
                    Started {startTimeFormatted}
                    {endTimeFormatted ? ` · Ends ${endTimeFormatted}` : ' · Open stopwatch'}
                  </p>
                ) : effectiveMode === 'stopwatch' ? (
                  <p>Count-up from 00:00 · Stop anytime to log</p>
                ) : effectiveMode === 'just-5' ? (
                  <p>5-minute frictionless launch</p>
                ) : (
                  <p>{idleDurationMinutes} min uninterrupted</p>
                )}

                {effectivePhase !== 'work' && (
                  <p className="text-emerald-700 dark:text-emerald-400">
                    Break phase · Excluded from focus totals
                  </p>
                )}

                {activeSession?.extendSessionId && (
                  <p className="text-blue-600 dark:text-blue-400">
                    +{FOCUS_EXTEND_MINUTES}m extension active
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Intention Input + Subject Presets + Strict Zero-Pause Actions */}
          <div className="space-y-3">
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
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-[var(--cadence-bg-input)] border border-[var(--cadence-border-color)] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
              />
            </div>

            {!isRunning && effectivePhase === 'work' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400 mr-1">Quick focus:</span>
                {SUBJECT_PRESETS.map((preset) => {
                  const active = intentionDraft.trim().toLowerCase() === preset.toLowerCase();
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setIntentionDraft(preset)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            )}

            {!isRunning ? (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleStartCurrent()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4" aria-hidden="true" />
                    <span>{startCtaLabel}</span>
                  </button>

                  {effectiveMode !== 'just-5' && (
                    <button
                      type="button"
                      onClick={() => handleStartCurrent('just-5', 'work')}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap shrink-0"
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
                    className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 underline-offset-2 hover:underline whitespace-nowrap"
                  >
                    Back to Work ({focusSettings.pomodoroWorkMinutes}m)
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  {activeSession?.mode === 'stopwatch' && (
                    <button
                      type="button"
                      onClick={() => onStopStopwatchComplete?.()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Square className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Stop &amp; Complete</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleTapDistraction}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 border border-[var(--cadence-border-color)] bg-slate-50/80 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Eye className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <span>My mind wandered</span>
                    {activeDistractionCount > 0 && (
                      <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                        ({activeDistractionCount})
                      </span>
                    )}
                  </button>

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
                    <div className="w-full p-3.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-rose-900 dark:text-rose-200">
                          Give up this running session?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleConfirmGiveUp}
                            className="px-3 py-1.5 rounded-md text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 transition-colors whitespace-nowrap"
                          >
                            Confirm Give Up
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmingGiveUp(false)}
                            className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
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
                className="text-xs text-slate-600 dark:text-slate-300 font-medium"
              >
                {giveUpMessage}
              </p>
            )}

            {/* End-of-Session Outcome & Quick Rating/Note */}
            {showEndBanner && lastOutcome && (
              <div
                role="status"
                className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/25 space-y-3"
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
                      {outcomeDistractionCount !== null && outcomeDistractionCount > 0 && (
                        <span> · {outcomeDistractionCount} mind drifts tapped</span>
                      )}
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

                {/* Skippable 1-5 Rating + One-Line Note */}
                {onUpdateSessionNote && lastOutcome.session.type !== 'break' && (
                  <div className="pt-2 border-t border-emerald-200/70 dark:border-emerald-800/50 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-emerald-900 dark:text-emerald-200">
                        Rate focus quality (optional)
                      </span>
                      <div className="flex items-center gap-1" role="group" aria-label="Focus rating">
                        {[1, 2, 3, 4, 5].map((star) => {
                          const active = outcomeRating !== null && star <= outcomeRating;
                          return (
                            <button
                              key={star}
                              type="button"
                              aria-label={`Rate ${star} out of 5`}
                              onClick={() => {
                                const next = outcomeRating === star ? null : star;
                                setOutcomeRating(next);
                                saveOutcomeFeedback(next, outcomeReflection);
                              }}
                              className={`p-1 rounded transition-colors ${
                                active
                                  ? 'text-amber-500 dark:text-amber-400'
                                  : 'text-emerald-700/40 dark:text-emerald-400/35 hover:text-amber-500'
                              }`}
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${active ? 'fill-current' : ''}`}
                                aria-hidden="true"
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={900}
                        value={outcomeReflection}
                        onChange={(e) => {
                          setOutcomeReflection(e.target.value);
                          setOutcomeSavedNotice(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            saveOutcomeFeedback(outcomeRating, outcomeReflection);
                          }
                        }}
                        placeholder="Quick one-line reflection note (optional)..."
                        aria-label="End of session reflection note"
                        className="flex-1 px-2.5 py-1.5 rounded-md text-xs bg-white/90 dark:bg-[#0B0F17]/90 border border-emerald-200 dark:border-emerald-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
                      />
                      <button
                        type="button"
                        onClick={() => saveOutcomeFeedback(outcomeRating, outcomeReflection)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-emerald-900 dark:text-emerald-100 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Check className="w-3 h-3" aria-hidden="true" />
                        <span>{outcomeSavedNotice ? 'Saved' : 'Save note'}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {lastOutcome.mode !== 'stopwatch' && onExtendLastOutcome && (
                    <button
                      type="button"
                      onClick={onExtendLastOutcome}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap"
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-emerald-900 dark:text-emerald-100 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors whitespace-nowrap"
                      >
                        <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Continue 20 min</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onContinueFromJustFive('stopwatch')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-emerald-900 dark:text-emerald-100 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors whitespace-nowrap"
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-emerald-900 dark:text-emerald-100 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{nextPomodoroSuggestion.label}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Inline Micro-Steps Checklist */}
          <FocusChecklist
            items={microSteps}
            onAdd={handleAddMicroStep}
            onToggle={handleToggleMicroStep}
            onRemove={handleRemoveMicroStep}
            onClearDone={handleClearDoneSteps}
          />
        </section>

        {/* Right: Studio Companion Rail */}
        <aside
          aria-label="Focus Studio Controls"
          className="lg:col-span-4 editorial-rise editorial-rise-2 cadence-card bg-[var(--cadence-bg-card)] border border-[var(--cadence-border-color)] rounded-xl p-5 flex flex-col justify-between space-y-5"
        >
          {/* 1. Daily Goal Progress & Rhythm Metrics */}
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                <Target className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span>Daily Focus Target</span>
              </div>
              <button
                type="button"
                onClick={() => setShowGoalPicker((v) => !v)}
                className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap"
              >
                {dailyGoalMinutes}m goal · Edit
              </button>
            </div>

            {showGoalPicker && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {DAILY_GOAL_OPTIONS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => handleUpdateDailyGoal(mins)}
                    className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums transition-colors ${
                      dailyGoalMinutes === mins
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between font-mono tabular-nums text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {insights.todayMinutes} min
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {dailyGoalPct}% of {dailyGoalMinutes}m
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${dailyGoalPct}%`,
                    backgroundColor:
                      dailyGoalPct >= 100
                        ? 'var(--cadence-area-body)'
                        : 'var(--cadence-area-study)',
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--cadence-border-subtle)]">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Streak</p>
                <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {insights.streak.currentStreakDays}d
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">7d Avg</p>
                <p className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {insights.dailyAverageMinutes}m
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Peak</p>
                <p className="font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {insights.peakWindowLabel ?? '—'}
                </p>
              </div>
            </div>
          </div>

          {/* 2. Ambient Soundscape Mixer */}
          <div className="pt-4 border-t border-[var(--cadence-border-subtle)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Ambient Soundscape
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                {ambientPreset === 'off'
                  ? 'Off'
                  : `${Math.round(ambientVolume * 100)}%`}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {AMBIENT_SOUNDSCAPES.map((sound) => {
                const selected = ambientPreset === sound.id;
                return (
                  <button
                    key={sound.id}
                    type="button"
                    title={sound.hint}
                    onClick={() => handleSelectAmbient(sound.id)}
                    className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap truncate ${
                      selected
                        ? 'bg-blue-600 text-white dark:bg-blue-500'
                        : 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {sound.label}
                  </button>
                );
              })}
            </div>

            {ambientPreset !== 'off' && (
              <label className="flex items-center gap-2.5 pt-1">
                <Volume2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={5}
                  aria-label="Ambient soundscape volume"
                  value={Math.round(ambientVolume * 100)}
                  onChange={(e) => handleAmbientVolumeChange(Number(e.target.value) / 100)}
                  className="flex-1 accent-blue-600 dark:accent-blue-400 cursor-pointer"
                />
              </label>
            )}
          </div>

          {/* 3. Chime & Desktop Alerts */}
          <div className="pt-4 border-t border-[var(--cadence-border-subtle)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {focusSettings.chimeVolume > 0 ? (
                  <Volume2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                )}
                <label
                  htmlFor="focus-chime-volume"
                  className="text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  End Chime
                </label>
              </div>
              <button
                type="button"
                onClick={() => playFocusChime(focusSettings.chimeVolume, effectivePhase)}
                className="px-2 py-0.5 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Test chime
              </button>
            </div>

            <div className="flex items-center gap-2.5">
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
                className="flex-1 accent-blue-600 dark:accent-blue-400 cursor-pointer"
              />
              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 w-9 text-right">
                {Math.round(focusSettings.chimeVolume * 100)}%
              </span>
            </div>

            <div className="pt-1">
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
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Enable desktop alerts</span>
                </button>
              )}
            </div>
          </div>

          {/* 4. Optional 4-4-6 Breathing Reset */}
          <FocusBreathingPacer reducedMotion={reducedMotion} />
        </aside>
      </div>

      {/* Secondary Studio Discovery Deck (7-Day Stats · Session Log · Forest) */}
      <FocusStudioDeck
        focusSessions={focusSessions}
        todayKey={todayKey}
        insights={insights}
        drawerTab={drawerTab}
        onChangeDrawerTab={setDrawerTab}
        reducedMotion={reducedMotion}
        onUpdateSessionNote={onUpdateSessionNote}
        onDeleteFocusSession={onDeleteFocusSession}
      />

      {/* Fullscreen Zen Sanctuary Overlay */}
      <FocusZenOverlay
        open={zenOpen}
        onClose={() => setZenOpen(false)}
        style={style}
        mode={effectiveMode}
        phase={effectivePhase}
        displayClock={displayClock}
        progress={progress}
        isRunning={isRunning}
        reducedMotion={reducedMotion}
        phaseTitle={formatPhaseTitle(effectiveMode, effectivePhase)}
        dialSubtitle={dialSubtitle}
        intention={isRunning ? activeSession?.intention ?? intentionDraft : intentionDraft}
        onChangeIntention={(val) => {
          setIntentionDraft(val);
          if (isRunning) {
            onUpdateActiveIntention?.(val);
          }
        }}
        distractionCount={activeDistractionCount}
        onTapDistraction={handleTapDistraction}
        ambientPreset={ambientPreset}
        onChangeAmbientPreset={handleSelectAmbient}
        elapsedSeconds={activeSnapshot?.elapsedSeconds ?? 0}
        confirmingGiveUp={confirmingGiveUp}
        onRequestGiveUp={() => setConfirmingGiveUp(true)}
        onCancelGiveUp={() => setConfirmingGiveUp(false)}
        onConfirmGiveUp={handleConfirmGiveUp}
        onStopStopwatchComplete={onStopStopwatchComplete}
        onStartQuickDefault={() => handleStartCurrent()}
        startCtaLabel={startCtaLabel}
        plantSessionId={livePlantSessionId}
        plantElapsedSeconds={livePlantElapsedSeconds}
        plantTargetSeconds={livePlantTargetSeconds}
        plantRunning={livePlantRunning}
        plantWilted={livePlantWilted}
      />
    </div>
  );
}
