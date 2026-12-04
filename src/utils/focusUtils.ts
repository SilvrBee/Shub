import { formatDateKey } from '../data/initialData';
import {
  ActiveFocusSession,
  DEFAULT_FOCUS_SETTINGS,
  FocusPhase,
  FocusSession,
  FocusSessionStatus,
  FocusSessionType,
  FocusSettings,
  FocusTimerMode,
} from '../types/dashboard';

export const FOCUS_GIVE_UP_MIN_LOG_SECONDS = 60;
export const FOCUS_EXTEND_MINUTES = 5;
export const FOCUS_JUST_5_MINUTES = 5;

const VALID_MODES = new Set<FocusTimerMode>(['pomodoro', 'custom', 'stopwatch', 'just-5']);
const VALID_PHASES = new Set<FocusPhase>(['work', 'short-break', 'long-break']);
const VALID_SESSION_TYPES = new Set<FocusSessionType>(['work', 'break']);
const VALID_SESSION_STATUSES = new Set<FocusSessionStatus>(['completed', 'cancelled']);
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function isFocusWorkSession(session: Pick<FocusSession, 'type'>): boolean {
  return session.type !== 'break';
}

export function isCompletedWorkSession(
  session: Pick<FocusSession, 'type' | 'status'>
): boolean {
  return session.type !== 'break' && session.status !== 'cancelled';
}

export function getFocusTotalMinutes(sessions: ReadonlyArray<FocusSession>): number {
  return sessions.reduce(
    (sum, s) => (isFocusWorkSession(s) ? sum + Math.max(0, Math.round(s.minutes || 0)) : sum),
    0
  );
}

export function getCompletedFocusCount(sessions: ReadonlyArray<FocusSession>): number {
  return sessions.reduce((count, s) => (isCompletedWorkSession(s) ? count + 1 : count), 0);
}

export function sanitizeActiveFocusSession(raw: unknown): ActiveFocusSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;

  const rawId = typeof rec.id === 'string' ? rec.id.trim() : '';
  if (!rawId || !VALID_ID_REGEX.test(rawId)) return null;

  const mode = typeof rec.mode === 'string' && VALID_MODES.has(rec.mode as FocusTimerMode)
    ? (rec.mode as FocusTimerMode)
    : null;
  if (!mode) return null;

  const phase = typeof rec.phase === 'string' && VALID_PHASES.has(rec.phase as FocusPhase)
    ? (rec.phase as FocusPhase)
    : 'work';

  if (
    typeof rec.startTimestampMs !== 'number' ||
    !Number.isFinite(rec.startTimestampMs) ||
    rec.startTimestampMs < 1_000_000_000_000 ||
    rec.startTimestampMs > 4_102_444_800_000
  ) {
    return null;
  }

  let targetDurationSeconds: number | null = null;
  if (mode !== 'stopwatch') {
    if (
      typeof rec.targetDurationSeconds !== 'number' ||
      !Number.isFinite(rec.targetDurationSeconds) ||
      rec.targetDurationSeconds < 60 ||
      rec.targetDurationSeconds > 21_600
    ) {
      return null;
    }
    targetDurationSeconds = Math.round(rec.targetDurationSeconds);
  }

  const intention =
    typeof rec.intention === 'string' ? rec.intention.slice(0, 200) : '';

  const extendSessionId =
    typeof rec.extendSessionId === 'string' && VALID_ID_REGEX.test(rec.extendSessionId.trim())
      ? rec.extendSessionId.trim()
      : undefined;

  const extendBaseMinutes =
    extendSessionId &&
    typeof rec.extendBaseMinutes === 'number' &&
    Number.isFinite(rec.extendBaseMinutes) &&
    rec.extendBaseMinutes >= 1 &&
    rec.extendBaseMinutes <= 600
      ? Math.round(rec.extendBaseMinutes)
      : undefined;

  return {
    id: rawId,
    mode,
    phase,
    startTimestampMs: Math.round(rec.startTimestampMs),
    targetDurationSeconds,
    intention,
    ...(extendSessionId && extendBaseMinutes !== undefined
      ? { extendSessionId, extendBaseMinutes }
      : {}),
  };
}

export function validateFocusSettings(raw: unknown): FocusSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_FOCUS_SETTINGS };
  }
  const rec = raw as Record<string, unknown>;
  const rawVolume =
    typeof rec.chimeVolume === 'number' && Number.isFinite(rec.chimeVolume)
      ? Math.max(0, Math.min(1, Math.round(rec.chimeVolume * 100) / 100))
      : DEFAULT_FOCUS_SETTINGS.chimeVolume;

  return {
    pomodoroWorkMinutes: clampInt(
      rec.pomodoroWorkMinutes,
      1,
      180,
      DEFAULT_FOCUS_SETTINGS.pomodoroWorkMinutes
    ),
    pomodoroShortBreakMinutes: clampInt(
      rec.pomodoroShortBreakMinutes,
      1,
      60,
      DEFAULT_FOCUS_SETTINGS.pomodoroShortBreakMinutes
    ),
    pomodoroLongBreakMinutes: clampInt(
      rec.pomodoroLongBreakMinutes,
      1,
      90,
      DEFAULT_FOCUS_SETTINGS.pomodoroLongBreakMinutes
    ),
    pomodoroLongBreakInterval: clampInt(
      rec.pomodoroLongBreakInterval,
      2,
      12,
      DEFAULT_FOCUS_SETTINGS.pomodoroLongBreakInterval
    ),
    pomodoroAutoStartNext:
      typeof rec.pomodoroAutoStartNext === 'boolean'
        ? rec.pomodoroAutoStartNext
        : DEFAULT_FOCUS_SETTINGS.pomodoroAutoStartNext,
    customMinutes: clampInt(rec.customMinutes, 1, 240, DEFAULT_FOCUS_SETTINGS.customMinutes),
    chimeVolume: rawVolume,
    pomodoroCompletedInCycle: clampInt(
      rec.pomodoroCompletedInCycle,
      0,
      10_000,
      DEFAULT_FOCUS_SETTINGS.pomodoroCompletedInCycle
    ),
    activeSession: sanitizeActiveFocusSession(rec.activeSession),
  };
}

export const DAILY_GOAL_STORAGE_KEY = 'cadence_focus_daily_goal';
export const DEFAULT_FOCUS_DAILY_GOAL = 120;

export function validateFocusDailyGoal(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(15, Math.min(600, Math.round(raw)));
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Number(raw.trim());
    if (Number.isFinite(parsed)) {
      return Math.max(15, Math.min(600, Math.round(parsed)));
    }
  }
  return DEFAULT_FOCUS_DAILY_GOAL;
}

export function readSavedDailyGoal(): number {
  if (typeof window === 'undefined') return DEFAULT_FOCUS_DAILY_GOAL;
  try {
    const raw = window.localStorage.getItem(DAILY_GOAL_STORAGE_KEY);
    if (!raw) return DEFAULT_FOCUS_DAILY_GOAL;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 15 && parsed <= 600) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_FOCUS_DAILY_GOAL;
}

export function writeSavedDailyGoal(minutes: number): number {
  const clamped = validateFocusDailyGoal(minutes);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DAILY_GOAL_STORAGE_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
  }
  return clamped;
}

export interface TimerSnapshot {
  elapsedSeconds: number;
  remainingSeconds: number | null;
  progress: number; // 0..1 (for stopwatch, cycles gently per 60 min)
  isExpired: boolean;
  endTimestampMs: number | null;
}

export function computeTimerSnapshot(
  active: ActiveFocusSession,
  nowMs: number = Date.now()
): TimerSnapshot {
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - active.startTimestampMs) / 1000));
  if (active.targetDurationSeconds === null || active.mode === 'stopwatch') {
    return {
      elapsedSeconds,
      remainingSeconds: null,
      progress: ((elapsedSeconds % 3600) / 3600),
      isExpired: false,
      endTimestampMs: null,
    };
  }

  const endTimestampMs = active.startTimestampMs + active.targetDurationSeconds * 1000;
  const remainingMs = Math.max(0, endTimestampMs - nowMs);
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const progress = Math.min(
    1,
    Math.max(0, (nowMs - active.startTimestampMs) / (active.targetDurationSeconds * 1000))
  );

  return {
    elapsedSeconds,
    remainingSeconds,
    progress,
    isExpired: nowMs >= endTimestampMs,
    endTimestampMs,
  };
}

export function getPhaseDurationMinutes(
  mode: FocusTimerMode,
  phase: FocusPhase,
  settings: FocusSettings
): number {
  if (mode === 'just-5') return FOCUS_JUST_5_MINUTES;
  if (mode === 'custom') return clampInt(settings.customMinutes, 1, 240, 45);
  if (phase === 'short-break') return clampInt(settings.pomodoroShortBreakMinutes, 1, 60, 5);
  if (phase === 'long-break') return clampInt(settings.pomodoroLongBreakMinutes, 1, 90, 15);
  return clampInt(settings.pomodoroWorkMinutes, 1, 180, 25);
}

export function resolveNextPomodoroPhase(
  completedPhase: FocusPhase,
  completedWorkInCycleAfterThis: number,
  longBreakInterval: number
): FocusPhase {
  if (completedPhase !== 'work') return 'work';
  const interval = Math.max(2, Math.min(12, Math.round(longBreakInterval)));
  if (completedWorkInCycleAfterThis > 0 && completedWorkInCycleAfterThis % interval === 0) {
    return 'long-break';
  }
  return 'short-break';
}

export function defaultLabelForPhase(mode: FocusTimerMode, phase: FocusPhase): string {
  if (phase === 'short-break') return 'Short break';
  if (phase === 'long-break') return 'Long break';
  if (mode === 'just-5') return 'Just 5 minutes';
  if (mode === 'stopwatch') return 'Open focus stopwatch';
  return 'Focus session';
}

export type GiveUpOutcome =
  | { shouldLog: false; elapsedSeconds: number }
  | { shouldLog: true; elapsedSeconds: number; session: FocusSession };

export function evaluateGiveUp(
  active: ActiveFocusSession,
  nowMs: number = Date.now()
): GiveUpOutcome {
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - active.startTimestampMs) / 1000));
  if (elapsedSeconds < FOCUS_GIVE_UP_MIN_LOG_SECONDS) {
    return { shouldLog: false, elapsedSeconds };
  }

  const minutes = Math.max(1, Math.min(600, Math.round(elapsedSeconds / 60)));
  const endDate = new Date(nowMs);
  const startDate = new Date(active.startTimestampMs);
  const type: FocusSessionType = active.phase === 'work' ? 'work' : 'break';
  const plannedMinutes =
    active.targetDurationSeconds !== null
      ? Math.max(1, Math.min(600, Math.round(active.targetDurationSeconds / 60)))
      : undefined;

  return {
    shouldLog: true,
    elapsedSeconds,
    session: {
      id: active.id,
      label: active.intention.trim().slice(0, 200) || defaultLabelForPhase(active.mode, active.phase),
      minutes,
      dateKey: formatDateKey(endDate),
      completedAt: endDate.toISOString(),
      startedAt: startDate.toISOString(),
      type,
      status: 'cancelled',
      mode: active.mode,
      ...(plannedMinutes !== undefined ? { plannedMinutes } : {}),
    },
  };
}

export function buildCompletedFocusSession(
  active: ActiveFocusSession,
  endTimestampMs: number
): FocusSession {
  const elapsedSeconds = Math.max(0, Math.floor((endTimestampMs - active.startTimestampMs) / 1000));
  const durationMinutes =
    active.targetDurationSeconds !== null
      ? Math.max(1, Math.min(600, Math.round(active.targetDurationSeconds / 60)))
      : Math.max(1, Math.min(600, Math.round(elapsedSeconds / 60)));

  const endDate = new Date(endTimestampMs);
  const startDate = new Date(active.startTimestampMs);
  const type: FocusSessionType = active.phase === 'work' ? 'work' : 'break';

  return {
    id: active.id,
    label: active.intention.trim().slice(0, 200) || defaultLabelForPhase(active.mode, active.phase),
    minutes: durationMinutes,
    dateKey: formatDateKey(endDate),
    completedAt: endDate.toISOString(),
    startedAt: startDate.toISOString(),
    type,
    status: 'completed',
    mode: active.mode,
    ...(active.targetDurationSeconds !== null
      ? { plannedMinutes: durationMinutes }
      : {}),
  };
}

export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFocusTabTitle(
  active: ActiveFocusSession | null,
  nowMs: number,
  unreadReminderCount: number,
  baseTitle: string,
  viewLabel?: string
): string {
  const reminderPrefix = unreadReminderCount > 0 ? `(${unreadReminderCount}) ` : '';
  const cleanView = viewLabel?.trim();
  if (!active) {
    if (cleanView) {
      return `${reminderPrefix}${cleanView} · Cadence`;
    }
    return `${reminderPrefix}${baseTitle}`;
  }

  const snap = computeTimerSnapshot(active, nowMs);
  const clock =
    snap.remainingSeconds !== null
      ? formatTimerClock(snap.remainingSeconds)
      : `${formatTimerClock(snap.elapsedSeconds)} ↑`;

  const phaseText =
    active.phase === 'short-break'
      ? 'Short break'
      : active.phase === 'long-break'
        ? 'Long break'
        : active.intention.trim().slice(0, 32) || 'Focus';

  if (cleanView) {
    const viewSuffix =
      phaseText.toLowerCase() === cleanView.toLowerCase() ? '' : ` · ${cleanView}`;
    return `${reminderPrefix}${clock} · ${phaseText}${viewSuffix} · Cadence`;
  }

  return `${reminderPrefix}${clock} · ${phaseText} — Cadence`;
}

export function sanitizeFocusSessionOptionalFields(rec: Record<string, unknown>): {
  type?: FocusSessionType;
  status?: FocusSessionStatus;
  mode?: FocusTimerMode;
  startedAt?: string;
  plannedMinutes?: number;
  note?: string;
} {
  const type =
    typeof rec.type === 'string' && VALID_SESSION_TYPES.has(rec.type as FocusSessionType)
      ? (rec.type as FocusSessionType)
      : undefined;
  const status =
    typeof rec.status === 'string' && VALID_SESSION_STATUSES.has(rec.status as FocusSessionStatus)
      ? (rec.status as FocusSessionStatus)
      : undefined;
  const mode =
    typeof rec.mode === 'string' && VALID_MODES.has(rec.mode as FocusTimerMode)
      ? (rec.mode as FocusTimerMode)
      : undefined;
  const startedAt =
    typeof rec.startedAt === 'string' && !Number.isNaN(Date.parse(rec.startedAt))
      ? rec.startedAt.slice(0, 64)
      : undefined;
  const plannedMinutes =
    typeof rec.plannedMinutes === 'number' &&
    Number.isFinite(rec.plannedMinutes) &&
    rec.plannedMinutes >= 1 &&
    rec.plannedMinutes <= 600
      ? Math.round(rec.plannedMinutes)
      : undefined;
  const note =
    typeof rec.note === 'string' && rec.note.trim()
      ? rec.note.trim().slice(0, 1000)
      : undefined;

  return {
    ...(type ? { type } : {}),
    ...(status ? { status } : {}),
    ...(mode ? { mode } : {}),
    ...(startedAt ? { startedAt } : {}),
    ...(plannedMinutes !== undefined ? { plannedMinutes } : {}),
    ...(note ? { note } : {}),
  };
}

export interface FocusModeBreakdownItem {
  mode: FocusTimerMode;
  label: string;
  minutes: number;
  count: number;
  sharePct: number;
}

export interface FocusInsights {
  streakDays: number;
  avgSessionMinutes: number;
  longestSessionMinutes: number;
  completionRatePct: number;
  peakWindowLabel: string;
  modeBreakdown: FocusModeBreakdownItem[];
  recentIntentions: string[];
  todaySessions: FocusSession[];
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const parts = dateKey.split('-').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateKey;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return formatDateKey(dt);
}

export function computeFocusStreak(
  sessions: ReadonlyArray<FocusSession>,
  todayKey: string
): number {
  const activeDays = new Set<string>();
  for (const s of sessions) {
    if (isCompletedWorkSession(s) && s.dateKey) {
      activeDays.add(s.dateKey);
    }
  }
  if (activeDays.size === 0) return 0;

  let cursor = activeDays.has(todayKey) ? todayKey : shiftDateKey(todayKey, -1);
  if (!activeDays.has(cursor)) return 0;

  let streak = 0;
  while (activeDays.has(cursor)) {
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }
  return streak;
}

const MODE_LABELS: Record<FocusTimerMode, string> = {
  pomodoro: 'Pomodoro',
  custom: 'Custom',
  stopwatch: 'Stopwatch',
  'just-5': 'Just 5m',
};

export function computeFocusInsights(
  sessions: ReadonlyArray<FocusSession>,
  todayKey: string
): FocusInsights {
  const streakDays = computeFocusStreak(sessions, todayKey);
  const workSessions = sessions.filter((s) => isFocusWorkSession(s));
  const completedWork = workSessions.filter((s) => isCompletedWorkSession(s));

  const totalCompletedMinutes = completedWork.reduce(
    (sum, s) => sum + Math.max(0, Math.round(s.minutes || 0)),
    0
  );
  const avgSessionMinutes =
    completedWork.length > 0 ? Math.round(totalCompletedMinutes / completedWork.length) : 0;

  const longestSessionMinutes = completedWork.reduce(
    (best, s) => Math.max(best, Math.round(s.minutes || 0)),
    0
  );

  const completionRatePct =
    workSessions.length > 0
      ? Math.round((completedWork.length / workSessions.length) * 100)
      : 100;

  // Peak time-of-day window weighted by focus minutes
  const windowTotals: Record<'Morning' | 'Afternoon' | 'Evening' | 'Night', number> = {
    Morning: 0,
    Afternoon: 0,
    Evening: 0,
    Night: 0,
  };
  for (const s of workSessions) {
    if (!s.completedAt) continue;
    const dt = new Date(s.completedAt);
    if (Number.isNaN(dt.getTime())) continue;
    const hour = dt.getHours();
    const mins = Math.max(1, Math.round(s.minutes || 0));
    if (hour >= 5 && hour < 12) windowTotals.Morning += mins;
    else if (hour >= 12 && hour < 17) windowTotals.Afternoon += mins;
    else if (hour >= 17 && hour < 22) windowTotals.Evening += mins;
    else windowTotals.Night += mins;
  }

  let peakWindowLabel = 'No data yet';
  let peakWindowMinutes = 0;
  const windowRanges: Record<keyof typeof windowTotals, string> = {
    Morning: 'Morning · 05–12',
    Afternoon: 'Afternoon · 12–17',
    Evening: 'Evening · 17–22',
    Night: 'Night · 22–05',
  };
  (Object.keys(windowTotals) as Array<keyof typeof windowTotals>).forEach((key) => {
    if (windowTotals[key] > peakWindowMinutes) {
      peakWindowMinutes = windowTotals[key];
      peakWindowLabel = windowRanges[key];
    }
  });

  // Mode breakdown
  const modeBuckets = new Map<FocusTimerMode, { minutes: number; count: number }>();
  let totalWorkMinutes = 0;
  for (const s of workSessions) {
    const mode: FocusTimerMode = s.mode ?? 'pomodoro';
    const mins = Math.max(0, Math.round(s.minutes || 0));
    totalWorkMinutes += mins;
    const prev = modeBuckets.get(mode) ?? { minutes: 0, count: 0 };
    modeBuckets.set(mode, { minutes: prev.minutes + mins, count: prev.count + 1 });
  }

  const modeBreakdown: FocusModeBreakdownItem[] = (
    ['pomodoro', 'custom', 'stopwatch', 'just-5'] as FocusTimerMode[]
  )
    .map((mode) => {
      const bucket = modeBuckets.get(mode);
      if (!bucket || bucket.minutes === 0) return null;
      return {
        mode,
        label: MODE_LABELS[mode],
        minutes: bucket.minutes,
        count: bucket.count,
        sharePct: totalWorkMinutes > 0 ? Math.round((bucket.minutes / totalWorkMinutes) * 100) : 0,
      };
    })
    .filter((item): item is FocusModeBreakdownItem => item !== null)
    .sort((a, b) => b.minutes - a.minutes);

  // Recent unique meaningful work intentions
  const defaultLabels = new Set([
    'focus session',
    'open focus stopwatch',
    'just 5 minutes',
    'short break',
    'long break',
  ]);
  const seen = new Set<string>();
  const recentIntentions: string[] = [];
  const sortedByRecency = [...workSessions].sort((a, b) =>
    (b.completedAt || '').localeCompare(a.completedAt || '')
  );
  for (const s of sortedByRecency) {
    const clean = (s.label || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (defaultLabels.has(key) || seen.has(key)) continue;
    seen.add(key);
    recentIntentions.push(clean);
    if (recentIntentions.length >= 4) break;
  }

  const todaySessions = sessions
    .filter((s) => s.dateKey === todayKey)
    .sort((a, b) => (a.completedAt || '').localeCompare(b.completedAt || ''));

  return {
    streakDays,
    avgSessionMinutes,
    longestSessionMinutes,
    completionRatePct,
    peakWindowLabel,
    modeBreakdown,
    recentIntentions,
    todaySessions,
  };
}

