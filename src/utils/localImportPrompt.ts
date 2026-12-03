import {
  INITIAL_FOCUS_SESSIONS,
  INITIAL_HABITS,
  INITIAL_TASKS,
} from '../data/initialData';
import {
  AppSettings,
  AreaSettings,
  BodyLogEntry,
  BodySettings,
  ChapterItem,
  DEFAULT_APP_SETTINGS,
  DEFAULT_AREA_SETTINGS,
  DEFAULT_BODY_SETTINGS,
  DEFAULT_CHAPTER_COLOR,
  DEFAULT_LIFE_CHAPTER,
  DEFAULT_LIFE_PROFILE,
  DEFAULT_MONEY_SETTINGS,
  FocusSession,
  HabitItem,
  JournalDocConnection,
  JournalDayStat,
  LifeProfileSettings,
  MoneySettings,
  MoodRatingRecord,
  SubtaskItem,
  TaskItem,
  YearlyTheme,
} from '../types/dashboard';
import { extractSyncedAppSettings } from './appSettingsSync';
import {
  BACKUP_SCHEMA_VERSION,
  BackupArrayCollectionKey,
  BackupSingletonKey,
  CadenceBackupPayload,
  CadenceWorkspaceSnapshot,
  buildWorkspaceBackupPayload,
} from './backupUtils';
import { validateAreaSettings, validateBodySettings, validateLifeProfile } from './lifeUtils';
import { validateMoneySettings } from './moneyUtils';

export const LOCAL_IMPORT_DECISION_KEY_PREFIX = 'cadence_local_import_decision_';

export type LocalImportDecisionRecord =
  | {
      status: 'imported';
      decidedAt: string;
    }
  | {
      status: 'dismissed';
      fingerprint: string;
      decidedAt: string;
    };

export interface LocalImportCountItem {
  key: BackupArrayCollectionKey | BackupSingletonKey;
  label: string;
  count: number;
}

export interface LocalImportDetectionResult {
  hasData: boolean;
  totalCount: number;
  breakdown: LocalImportCountItem[];
  summaryText: string;
  importPayload: Partial<CadenceBackupPayload>;
  fingerprint: string;
}

export interface DetectLocalImportInput {
  localSnapshot: CadenceWorkspaceSnapshot;
  cloudSnapshot?: CadenceWorkspaceSnapshot;
  cloudSingletons?: Partial<Record<BackupSingletonKey, boolean>>;
  localSettingsOwnerUid?: string | null;
  uid?: string | null;
  now?: Date;
}

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || 'id_empty';
}

function resolveDocId(key: BackupArrayCollectionKey, item: { id: string }): string {
  if (key === 'moodRatings') {
    return (item as MoodRatingRecord).dateKey.slice(0, 10);
  }
  if (key === 'bodyLogs') {
    return (item as BodyLogEntry).dateKey.slice(0, 10);
  }
  if (key === 'journalStats') {
    return (item as JournalDayStat).dateKey.slice(0, 10);
  }
  if (key === 'journalDocs') {
    return String(Math.round((item as JournalDocConnection).year));
  }
  if (key === 'yearlyThemes') {
    return String(Math.round((item as YearlyTheme).year));
  }
  return /^[a-zA-Z0-9_-]{1,128}$/.test(item.id) ? item.id : sanitizeDocId(item.id);
}

const STARTER_TASKS_BY_ID = new Map<string, TaskItem>(INITIAL_TASKS.map((t) => [t.id, t]));
const STARTER_HABITS_BY_ID = new Map<string, HabitItem>(INITIAL_HABITS.map((h) => [h.id, h]));
const STARTER_FOCUS_BY_ID = new Map<string, FocusSession>(INITIAL_FOCUS_SESSIONS.map((f) => [f.id, f]));

function normalizeSubtasksForCompare(subtasks: SubtaskItem[] | undefined): string {
  if (!subtasks || subtasks.length === 0) return '[]';
  return JSON.stringify(
    subtasks.map((st) => ({
      id: st.id,
      title: st.title,
      completed: Boolean(st.completed),
    }))
  );
}

function normalizeWeekdaysForCompare(days: number[] | undefined): string {
  if (!days || days.length === 0) return '[]';
  return JSON.stringify([...days]);
}

function isStarterTaskUnchanged(task: TaskItem): boolean {
  const starter = STARTER_TASKS_BY_ID.get(task.id);
  if (!starter) return false;
  return (
    task.title === starter.title &&
    (task.category ?? undefined) === (starter.category ?? undefined) &&
    task.priority === starter.priority &&
    Boolean(task.completed) === Boolean(starter.completed) &&
    (task.details ?? task.notes ?? undefined) === (starter.details ?? starter.notes ?? undefined) &&
    normalizeSubtasksForCompare(task.subtasks) === normalizeSubtasksForCompare(starter.subtasks) &&
    (task.durationMinutes ?? undefined) === (starter.durationMinutes ?? undefined) &&
    (task.repeat ?? 'none') === (starter.repeat ?? 'none') &&
    normalizeWeekdaysForCompare(task.repeatWeekdays) ===
      normalizeWeekdaysForCompare(starter.repeatWeekdays) &&
    Boolean(task.pinned) === Boolean(starter.pinned) &&
    (task.dueTime ?? undefined) === (starter.dueTime ?? undefined) &&
    (task.deadlineTime ?? undefined) === (starter.deadlineTime ?? undefined) &&
    (task.reminderOffset ?? undefined) === (starter.reminderOffset ?? undefined) &&
    (task.recurrenceChildId ?? undefined) === (starter.recurrenceChildId ?? undefined)
  );
}

function isStarterHabitUnchanged(habit: HabitItem): boolean {
  const starter = STARTER_HABITS_BY_ID.get(habit.id);
  if (!starter) return false;
  if (
    habit.name !== starter.name ||
    habit.category !== starter.category ||
    habit.targetDaysPerWeek !== starter.targetDaysPerWeek
  ) {
    return false;
  }
  const actualDays = (habit.completedDays ?? []).slice(0, 7).map((d) => Boolean(d));
  const starterDays = starter.completedDays.slice(0, 7).map((d) => Boolean(d));
  if (actualDays.length !== starterDays.length) return false;
  return actualDays.every((val, idx) => val === starterDays[idx]);
}

function isStarterFocusUnchanged(session: FocusSession): boolean {
  const starter = STARTER_FOCUS_BY_ID.get(session.id);
  if (!starter) return false;
  return (
    session.label === starter.label &&
    session.minutes === starter.minutes &&
    (session.type ?? undefined) === (starter.type ?? undefined) &&
    (session.status ?? undefined) === (starter.status ?? undefined) &&
    (session.mode ?? undefined) === (starter.mode ?? undefined) &&
    (session.plannedMinutes ?? undefined) === (starter.plannedMinutes ?? undefined) &&
    (session.note ?? undefined) === (starter.note ?? undefined)
  );
}

function isStarterChapterUnchanged(chapter: ChapterItem): boolean {
  if (chapter.id !== 'drop_year') return false;
  return (
    chapter.name === DEFAULT_LIFE_CHAPTER.name &&
    chapter.theme === DEFAULT_LIFE_CHAPTER.theme &&
    chapter.startDate === DEFAULT_LIFE_CHAPTER.startDate &&
    chapter.endDate === DEFAULT_LIFE_CHAPTER.endDate &&
    chapter.color === DEFAULT_CHAPTER_COLOR &&
    JSON.stringify(chapter.goals ?? []) === JSON.stringify(DEFAULT_LIFE_CHAPTER.goals)
  );
}

function isDefaultLifeProfile(profile: LifeProfileSettings): boolean {
  const a = validateLifeProfile(profile);
  const b = validateLifeProfile(DEFAULT_LIFE_PROFILE);
  return a.birthDate === b.birthDate && a.lifeExpectancy === b.lifeExpectancy;
}

function isDefaultAreaSettings(settings: AreaSettings): boolean {
  const a = validateAreaSettings(settings);
  const b = validateAreaSettings(DEFAULT_AREA_SETTINGS);
  const mapEntries = (map: Record<string, string>) =>
    Object.entries(map).sort(([ka], [kb]) => ka.localeCompare(kb));
  return (
    a.studyWeeklyGoalHours === b.studyWeeklyGoalHours &&
    JSON.stringify(mapEntries(a.categoryAreaMap)) ===
      JSON.stringify(mapEntries(b.categoryAreaMap)) &&
    JSON.stringify(a.journalOpenedDates) === JSON.stringify(b.journalOpenedDates)
  );
}

function isDefaultBodySettings(settings: BodySettings): boolean {
  const a = validateBodySettings(settings);
  const b = validateBodySettings(DEFAULT_BODY_SETTINGS);
  return a.dailyStepsGoal === b.dailyStepsGoal;
}

function isDefaultMoneySettings(settings: MoneySettings): boolean {
  const a = validateMoneySettings(settings);
  const b = validateMoneySettings(DEFAULT_MONEY_SETTINGS);
  const sortedBudgets = (budgets: Record<string, number>) =>
    Object.entries(budgets).sort(([ka], [kb]) => ka.localeCompare(kb));
  return (
    a.currencySymbol === b.currencySymbol &&
    JSON.stringify(a.categories) === JSON.stringify(b.categories) &&
    a.monthlyOverallLimit === b.monthlyOverallLimit &&
    JSON.stringify(sortedBudgets(a.categoryBudgets)) ===
      JSON.stringify(sortedBudgets(b.categoryBudgets)) &&
    a.coolingOffDays === b.coolingOffDays
  );
}

function isDefaultSyncedAppSettings(settings: AppSettings): boolean {
  return (
    JSON.stringify(extractSyncedAppSettings(settings)) ===
    JSON.stringify(extractSyncedAppSettings(DEFAULT_APP_SETTINGS))
  );
}

function fnv1aHex(str: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (c + i) & 0xff;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

const COLLECTION_SUMMARY_LABELS: Record<
  BackupArrayCollectionKey,
  { singular: string; plural: string }
> = {
  tasks: { singular: 'task', plural: 'tasks' },
  habits: { singular: 'habit', plural: 'habits' },
  focusSessions: { singular: 'focus session', plural: 'focus sessions' },
  moodRatings: { singular: 'mood rating', plural: 'mood ratings' },
  chapters: { singular: 'life chapter', plural: 'life chapters' },
  countdowns: { singular: 'countdown', plural: 'countdowns' },
  bodyLogs: { singular: 'body log', plural: 'body logs' },
  journalDocs: { singular: 'journal doc', plural: 'journal docs' },
  journalStats: { singular: 'journal stat', plural: 'journal stats' },
  yearlyThemes: { singular: 'yearly theme', plural: 'yearly themes' },
  visionGoals: { singular: 'vision goal', plural: 'vision goals' },
  moneyTransactions: { singular: 'transaction', plural: 'transactions' },
  moneySavingsGoals: { singular: 'savings goal', plural: 'savings goals' },
  moneySavingsEntries: { singular: 'savings entry', plural: 'savings entries' },
  moneyDues: { singular: 'money due', plural: 'money dues' },
  moneyWishlist: { singular: 'wishlist item', plural: 'wishlist items' },
};

const SINGLETON_SUMMARY_LABELS: Record<BackupSingletonKey, string> = {
  focusSettings: 'focus settings',
  focusDailyGoal: 'focus daily goal',
  lifeProfile: 'life profile',
  areaSettings: 'area settings',
  bodySettings: 'body settings',
  moneySettings: 'money settings',
  settings: 'app settings',
};

export function formatLocalImportSummary(breakdown: LocalImportCountItem[]): string {
  if (breakdown.length === 0) return '';
  return breakdown
    .map((item) => {
      if (item.key in SINGLETON_SUMMARY_LABELS) {
        return SINGLETON_SUMMARY_LABELS[item.key as BackupSingletonKey];
      }
      const meta = COLLECTION_SUMMARY_LABELS[item.key as BackupArrayCollectionKey];
      const word = item.count === 1 ? meta.singular : meta.plural;
      return `${item.count} ${word}`;
    })
    .join(', ');
}

/**
 * Inspects localStorage workspace data after sign-in + initial cloud load.
 * Filters out built-in starter/sample data (INITIAL_* defaults and default singletons),
 * empty collections, and records whose doc IDs already exist in the user's cloud account.
 */
export function detectLocalUserDataForImport({
  localSnapshot,
  cloudSnapshot,
  cloudSingletons,
  localSettingsOwnerUid = null,
  uid = null,
  now = new Date(),
}: DetectLocalImportInput): LocalImportDetectionResult {
  // Normalize local workspace cleanly via buildWorkspaceBackupPayload so every record
  // matches backup validator expectations (e.g. guaranteed createdAt / clean shapes).
  const normalizedBackup = buildWorkspaceBackupPayload(localSnapshot, now);

  const cloudIdSets: Record<BackupArrayCollectionKey, Set<string>> = {
    tasks: new Set((cloudSnapshot?.tasks ?? []).map((x) => resolveDocId('tasks', x))),
    habits: new Set((cloudSnapshot?.habits ?? []).map((x) => resolveDocId('habits', x))),
    focusSessions: new Set(
      (cloudSnapshot?.focusSessions ?? []).map((x) => resolveDocId('focusSessions', x))
    ),
    moodRatings: new Set(
      (cloudSnapshot?.moodRatings ?? []).map((x) => resolveDocId('moodRatings', x))
    ),
    chapters: new Set((cloudSnapshot?.chapters ?? []).map((x) => resolveDocId('chapters', x))),
    countdowns: new Set(
      (cloudSnapshot?.countdowns ?? []).map((x) => resolveDocId('countdowns', x))
    ),
    bodyLogs: new Set((cloudSnapshot?.bodyLogs ?? []).map((x) => resolveDocId('bodyLogs', x))),
    journalDocs: new Set(
      (cloudSnapshot?.journalDocs ?? []).map((x) => resolveDocId('journalDocs', x))
    ),
    journalStats: new Set(
      (cloudSnapshot?.journalStats ?? []).map((x) => resolveDocId('journalStats', x))
    ),
    yearlyThemes: new Set(
      (cloudSnapshot?.yearlyThemes ?? []).map((x) => resolveDocId('yearlyThemes', x))
    ),
    visionGoals: new Set(
      (cloudSnapshot?.visionGoals ?? []).map((x) => resolveDocId('visionGoals', x))
    ),
    moneyTransactions: new Set(
      (cloudSnapshot?.moneyTransactions ?? []).map((x) => resolveDocId('moneyTransactions', x))
    ),
    moneySavingsGoals: new Set(
      (cloudSnapshot?.moneySavingsGoals ?? []).map((x) => resolveDocId('moneySavingsGoals', x))
    ),
    moneySavingsEntries: new Set(
      (cloudSnapshot?.moneySavingsEntries ?? []).map((x) =>
        resolveDocId('moneySavingsEntries', x)
      )
    ),
    moneyDues: new Set((cloudSnapshot?.moneyDues ?? []).map((x) => resolveDocId('moneyDues', x))),
    moneyWishlist: new Set(
      (cloudSnapshot?.moneyWishlist ?? []).map((x) => resolveDocId('moneyWishlist', x))
    ),
  };

  // Identify real user-created/modified local items (before subtracting cloud IDs for stable fingerprinting)
  const realLocalTasks = normalizedBackup.tasks.filter((t) => !isStarterTaskUnchanged(t));
  const realLocalHabits = normalizedBackup.habits.filter((h) => !isStarterHabitUnchanged(h));
  const realLocalFocus = normalizedBackup.focusSessions.filter((f) => !isStarterFocusUnchanged(f));
  const realLocalChapters = normalizedBackup.chapters.filter((c) => !isStarterChapterUnchanged(c));

  const realByCollection: Record<BackupArrayCollectionKey, Array<{ id: string }>> = {
    tasks: realLocalTasks,
    habits: realLocalHabits,
    focusSessions: realLocalFocus,
    moodRatings: normalizedBackup.moodRatings,
    chapters: realLocalChapters,
    countdowns: normalizedBackup.countdowns,
    bodyLogs: normalizedBackup.bodyLogs,
    journalDocs: normalizedBackup.journalDocs,
    journalStats: normalizedBackup.journalStats,
    yearlyThemes: normalizedBackup.yearlyThemes,
    visionGoals: normalizedBackup.visionGoals,
    moneyTransactions: normalizedBackup.moneyTransactions,
    moneySavingsGoals: normalizedBackup.moneySavingsGoals,
    moneySavingsEntries: normalizedBackup.moneySavingsEntries,
    moneyDues: normalizedBackup.moneyDues,
    moneyWishlist: normalizedBackup.moneyWishlist,
  };

  const unimportedByCollection: Partial<Record<BackupArrayCollectionKey, unknown[]>> = {};
  const breakdown: LocalImportCountItem[] = [];

  const collectionOrder: BackupArrayCollectionKey[] = [
    'tasks',
    'habits',
    'focusSessions',
    'moodRatings',
    'chapters',
    'countdowns',
    'bodyLogs',
    'journalDocs',
    'journalStats',
    'yearlyThemes',
    'visionGoals',
    'moneyTransactions',
    'moneySavingsGoals',
    'moneySavingsEntries',
    'moneyDues',
    'moneyWishlist',
  ];

  // Track available goal IDs for moneySavingsEntries foreign-key consistency with importWorkspaceBackupToFirestore
  const unimportedGoalIds = new Set<string>();

  for (const key of collectionOrder) {
    const cloudSet = cloudIdSets[key];
    let candidates = realByCollection[key].filter((item) => !cloudSet.has(resolveDocId(key, item)));

    if (key === 'moneySavingsGoals') {
      for (const item of candidates) {
        unimportedGoalIds.add(resolveDocId('moneySavingsGoals', item));
      }
    }

    if (key === 'moneySavingsEntries') {
      const validGoalIds = new Set<string>([
        ...cloudIdSets.moneySavingsGoals,
        ...unimportedGoalIds,
      ]);
      candidates = candidates.filter((item) => {
        const entry = item as { id: string; goalId?: string };
        const goalId = typeof entry.goalId === 'string' ? entry.goalId : '';
        if (!goalId) return false;
        const safeGoalId = /^[a-zA-Z0-9_-]{1,128}$/.test(goalId) ? goalId : sanitizeDocId(goalId);
        return validGoalIds.has(safeGoalId);
      });
    }

    if (candidates.length > 0) {
      unimportedByCollection[key] = candidates;
      const meta = COLLECTION_SUMMARY_LABELS[key];
      breakdown.push({
        key,
        label: candidates.length === 1 ? meta.singular : meta.plural,
        count: candidates.length,
      });
    }
  }

  // Real local singletons
  const lifeProfileChanged = !isDefaultLifeProfile(normalizedBackup.lifeProfile);
  const areaSettingsChanged = !isDefaultAreaSettings(normalizedBackup.areaSettings);
  const bodySettingsChanged = !isDefaultBodySettings(normalizedBackup.bodySettings);
  const moneySettingsChanged = !isDefaultMoneySettings(normalizedBackup.moneySettings);
  const settingsChangedForAnonymousLocal =
    (!localSettingsOwnerUid || (uid !== null && localSettingsOwnerUid === uid)) &&
    !isDefaultSyncedAppSettings(normalizedBackup.settings);

  const cloudHasLifeProfile = cloudSingletons?.lifeProfile ?? false;
  const cloudHasAreaSettings = cloudSingletons?.areaSettings ?? false;
  const cloudHasBodySettings = cloudSingletons?.bodySettings ?? false;
  const cloudHasMoneySettings = cloudSingletons?.moneySettings ?? false;
  const cloudHasSettings = cloudSingletons?.settings ?? false;

  const importPayload: Partial<CadenceBackupPayload> = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
  };

  for (const key of collectionOrder) {
    const list = unimportedByCollection[key];
    if (list && list.length > 0) {
      (importPayload as Record<string, unknown>)[key] = list;
    }
  }

  if (lifeProfileChanged && !cloudHasLifeProfile) {
    importPayload.lifeProfile = normalizedBackup.lifeProfile;
    breakdown.push({ key: 'lifeProfile', label: 'life profile', count: 1 });
  }
  if (areaSettingsChanged && !cloudHasAreaSettings) {
    importPayload.areaSettings = normalizedBackup.areaSettings;
    breakdown.push({ key: 'areaSettings', label: 'area settings', count: 1 });
  }
  if (bodySettingsChanged && !cloudHasBodySettings) {
    importPayload.bodySettings = normalizedBackup.bodySettings;
    breakdown.push({ key: 'bodySettings', label: 'body settings', count: 1 });
  }
  if (moneySettingsChanged && !cloudHasMoneySettings) {
    importPayload.moneySettings = normalizedBackup.moneySettings;
    breakdown.push({ key: 'moneySettings', label: 'money settings', count: 1 });
  }
  if (settingsChangedForAnonymousLocal && !cloudHasSettings) {
    importPayload.settings = normalizedBackup.settings;
    breakdown.push({ key: 'settings', label: 'app settings', count: 1 });
  }

  const totalCount = breakdown.reduce((sum, item) => sum + item.count, 0);
  const hasData = totalCount > 0;
  const summaryText = formatLocalImportSummary(breakdown);

  // Build deterministic fingerprint from all real local user data (independent of exportedAt or cloud writes)
  const fingerprintSource = {
    collections: Object.fromEntries(
      collectionOrder.map((key) => [
        key,
        [...realByCollection[key]]
          .map((item) => ({
            ...item,
            docId: resolveDocId(key, item),
          }))
          .sort((a, b) => a.docId.localeCompare(b.docId)),
      ])
    ),
    singletons: {
      lifeProfile: lifeProfileChanged ? normalizedBackup.lifeProfile : null,
      areaSettings: areaSettingsChanged ? normalizedBackup.areaSettings : null,
      bodySettings: bodySettingsChanged ? normalizedBackup.bodySettings : null,
      moneySettings: moneySettingsChanged ? normalizedBackup.moneySettings : null,
      settings: settingsChangedForAnonymousLocal
        ? extractSyncedAppSettings(normalizedBackup.settings)
        : null,
    },
  };
  const fingerprint = hasData ? fnv1aHex(JSON.stringify(fingerprintSource)) : '';

  return {
    hasData,
    totalCount,
    breakdown,
    summaryText,
    importPayload,
    fingerprint,
  };
}

export function getLocalImportDecisionStorageKey(uid: string): string {
  return `${LOCAL_IMPORT_DECISION_KEY_PREFIX}${uid}`;
}

export function readLocalImportDecision(
  uid: string,
  storage?: Pick<Storage, 'getItem'> | null
): LocalImportDecisionRecord | null {
  if (!uid) return null;
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!store) return null;
    const raw = store.getItem(getLocalImportDecisionStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalImportDecisionRecord> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.status === 'imported' && typeof parsed.decidedAt === 'string') {
      return { status: 'imported', decidedAt: parsed.decidedAt };
    }
    if (
      parsed.status === 'dismissed' &&
      typeof parsed.fingerprint === 'string' &&
      typeof parsed.decidedAt === 'string'
    ) {
      return {
        status: 'dismissed',
        fingerprint: parsed.fingerprint,
        decidedAt: parsed.decidedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function markLocalImportCompleted(
  uid: string,
  storage?: Pick<Storage, 'setItem'> | null,
  now = new Date()
): void {
  if (!uid) return;
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!store) return;
    const record: LocalImportDecisionRecord = {
      status: 'imported',
      decidedAt: now.toISOString(),
    };
    store.setItem(getLocalImportDecisionStorageKey(uid), JSON.stringify(record));
  } catch {
    // Ignore storage errors
  }
}

export function markLocalImportDismissed(
  uid: string,
  fingerprint: string,
  storage?: Pick<Storage, 'setItem'> | null,
  now = new Date()
): void {
  if (!uid) return;
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!store) return;
    const record: LocalImportDecisionRecord = {
      status: 'dismissed',
      fingerprint,
      decidedAt: now.toISOString(),
    };
    store.setItem(getLocalImportDecisionStorageKey(uid), JSON.stringify(record));
  } catch {
    // Ignore storage errors
  }
}

export function shouldPromptLocalImport(
  uid: string | null | undefined,
  detection: Pick<LocalImportDetectionResult, 'hasData' | 'fingerprint'>,
  storage?: Pick<Storage, 'getItem'> | null
): boolean {
  if (!uid || !detection.hasData) return false;
  const decision = readLocalImportDecision(uid, storage);
  if (!decision) return true;
  if (decision.status === 'imported') return false;
  return decision.fingerprint !== detection.fingerprint;
}
