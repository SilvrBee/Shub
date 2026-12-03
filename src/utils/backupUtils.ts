import { getTodayKey } from '../data/initialData';
import {
  AppSettings,
  AppStyleId,
  AppThemeId,
  AreaSettings,
  BodyLogEntry,
  BodySettings,
  CategoryItem,
  ChapterColorId,
  ChapterItem,
  ColorMode,
  CountdownIconId,
  CountdownItem,
  DashboardView,
  DEFAULT_APP_SETTINGS,
  DEFAULT_AREA_SETTINGS,
  DEFAULT_BODY_SETTINGS,
  DEFAULT_FOCUS_SETTINGS,
  DEFAULT_LIFE_PROFILE,
  DEFAULT_MONEY_SETTINGS,
  DefaultReminderOffset,
  FocusSession,
  FocusSettings,
  HabitItem,
  JournalDayStat,
  JournalDocConnection,
  LayoutDensity,
  LIFE_AREA_IDS,
  LifeAreaId,
  LifeProfileSettings,
  MatrixImportantRule,
  MoneyDueDirection,
  MoneyDueItem,
  MoneyDueStatus,
  MoneySavingsEntry,
  MoneySavingsEntryKind,
  MoneySavingsGoal,
  MoneySettings,
  MoneyTransaction,
  MoneyTransactionType,
  MoneyWishlistItem,
  MoneyWishlistPriority,
  MoneyWishlistStatus,
  MoodRatingRecord,
  SmartSortMode,
  SubtaskItem,
  TaskItem,
  TaskPriority,
  TaskReminderOverride,
  TaskRepeatFrequency,
  VisionGoal,
  VisionGoalStatus,
  VisionHorizon,
  VisionMilestone,
  YearlyTheme,
} from '../types/dashboard';
import { DEFAULT_FOCUS_DAILY_GOAL, validateFocusDailyGoal, validateFocusSettings } from './focusUtils';
import { VALID_CHAPTER_COLORS, VALID_COUNTDOWN_ICONS } from './lifeUtils';
import { roundMoney, sanitizeMoneyLink } from './moneyUtils';
import { isValidTimeHHMM, parseDateKeyLocal } from './taskUtils';
import { VALID_STYLES } from '../styles/stylesConfig';

export const BACKUP_SCHEMA_VERSION = 2;
export const SUPPORTED_BACKUP_SCHEMA_VERSIONS: readonly number[] = [1, 2];
export const MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_BACKUP_RECORDS_PER_COLLECTION = 10_000;
export const MAX_BACKUP_TOTAL_RECORDS = 50_000;
export const BACKUP_OVERDUE_DAYS = 30;

export type BackupArrayCollectionKey =
  | 'tasks'
  | 'habits'
  | 'focusSessions'
  | 'moodRatings'
  | 'chapters'
  | 'countdowns'
  | 'bodyLogs'
  | 'journalDocs'
  | 'journalStats'
  | 'yearlyThemes'
  | 'visionGoals'
  | 'moneyTransactions'
  | 'moneySavingsGoals'
  | 'moneySavingsEntries'
  | 'moneyDues'
  | 'moneyWishlist';

export type BackupSingletonKey =
  | 'settings'
  | 'focusSettings'
  | 'focusDailyGoal'
  | 'lifeProfile'
  | 'areaSettings'
  | 'bodySettings'
  | 'moneySettings';

export interface CadenceWorkspaceSnapshot {
  settings: AppSettings;
  focusSettings?: FocusSettings;
  focusDailyGoal?: number;
  lifeProfile: LifeProfileSettings;
  areaSettings: AreaSettings;
  bodySettings: BodySettings;
  moneySettings: MoneySettings;
  tasks: TaskItem[];
  habits: HabitItem[];
  focusSessions: FocusSession[];
  moodRatings: MoodRatingRecord[];
  chapters: ChapterItem[];
  countdowns: CountdownItem[];
  bodyLogs: BodyLogEntry[];
  journalDocs: JournalDocConnection[];
  journalStats: JournalDayStat[];
  yearlyThemes: YearlyTheme[];
  visionGoals: VisionGoal[];
  moneyTransactions: MoneyTransaction[];
  moneySavingsGoals: MoneySavingsGoal[];
  moneySavingsEntries: MoneySavingsEntry[];
  moneyDues: MoneyDueItem[];
  moneyWishlist: MoneyWishlistItem[];
}

export interface CadenceBackupPayload extends CadenceWorkspaceSnapshot {
  schemaVersion: number;
  exportedAt: string;
}

export const BACKUP_COLLECTION_META: ReadonlyArray<{
  key: BackupArrayCollectionKey;
  label: string;
}> = [
  { key: 'tasks', label: 'Tasks' },
  { key: 'habits', label: 'Habits' },
  { key: 'focusSessions', label: 'Focus sessions' },
  { key: 'moodRatings', label: 'Mood ratings' },
  { key: 'chapters', label: 'Life chapters' },
  { key: 'countdowns', label: 'Countdowns' },
  { key: 'bodyLogs', label: 'Body logs' },
  { key: 'journalDocs', label: 'Journal docs' },
  { key: 'journalStats', label: 'Journal stats' },
  { key: 'yearlyThemes', label: 'Yearly themes' },
  { key: 'visionGoals', label: 'Vision goals' },
  { key: 'moneyTransactions', label: 'Money transactions' },
  { key: 'moneySavingsGoals', label: 'Savings goals' },
  { key: 'moneySavingsEntries', label: 'Savings entries' },
  { key: 'moneyDues', label: 'Money dues' },
  { key: 'moneyWishlist', label: 'Money wishlist' },
];

export const BACKUP_SINGLETON_META: ReadonlyArray<{
  key: BackupSingletonKey;
  label: string;
}> = [
  { key: 'settings', label: 'App settings' },
  { key: 'focusSettings', label: 'Focus settings' },
  { key: 'focusDailyGoal', label: 'Focus daily goal' },
  { key: 'areaSettings', label: 'Area settings' },
  { key: 'lifeProfile', label: 'Life profile' },
  { key: 'bodySettings', label: 'Body settings' },
  { key: 'moneySettings', label: 'Money settings' },
];

export interface BackupInvalidRecord {
  index: number;
  id?: string;
  reason: string;
}

export interface BackupCollectionPreview<T = unknown> {
  key: BackupArrayCollectionKey;
  label: string;
  totalCount: number;
  validCount: number;
  newCount: number;
  existingCount: number;
  invalidCount: number;
  invalidRecords: BackupInvalidRecord[];
  validItems: T[];
  existingIds: string[];
}

export interface BackupSingletonPreview {
  key: BackupSingletonKey;
  label: string;
  present: boolean;
  valid: boolean;
  existsInWorkspace: boolean;
  reason?: string;
  value?: unknown;
}

export interface BackupImportPreview {
  schemaVersion: number;
  exportedAt: string;
  fileName?: string;
  byteSize: number;
  collections: BackupCollectionPreview[];
  singletons: BackupSingletonPreview[];
  totals: {
    parsed: number;
    valid: number;
    newRecords: number;
    existingRecords: number;
    invalidRecords: number;
  };
}

export type BackupParseResult =
  | { ok: true; preview: BackupImportPreview }
  | { ok: false; error: string };

export interface BackupImportProgress {
  phase: 'preparing' | 'clearing-overwrites' | 'writing' | 'finalizing';
  completedOps: number;
  totalOps: number;
  percent: number;
}

export interface BackupCollectionSummaryItem {
  key: BackupArrayCollectionKey | BackupSingletonKey;
  label: string;
  created: number;
  overwritten: number;
  keptExisting: number;
  skippedInvalid: number;
}

export interface BackupImportSummary {
  overwriteDuplicates: boolean;
  createdCount: number;
  overwrittenCount: number;
  keptExistingCount: number;
  skippedInvalidCount: number;
  collections: BackupCollectionSummaryItem[];
}

export interface BackupReminderStatus {
  lastBackupAt: string | null;
  daysAgo: number | null;
  isOverdue: boolean;
  label: string;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_YEAR_ID_REGEX = /^[0-9]{4}$/;
const VALID_COLOR_MODES = new Set<string>(['light', 'dark', 'system']);
const VALID_THEMES = new Set<string>(['cobalt', 'emerald', 'indigo', 'amber', 'rose', 'nord']);
const VALID_DENSITIES = new Set<string>(['comfortable', 'compact']);
const VALID_VIEWS = new Set<string>(Object.values(DashboardView));
const LEGACY_VIEWS = new Set<string>([
  'overview',
  'schedule',
  'notes',
  'workspace',
]);
const VALID_TIME_FORMATS = new Set<string>(['24h', '12h']);
const VALID_FOCUS_MINUTES = new Set<number>([15, 25, 50]);
const VALID_PRIORITIES = new Set<string>(Object.values(TaskPriority));
const VALID_PRIORITY_SOURCES = new Set<string>(['user', 'auto']);
const VALID_REPEATS = new Set<string>(['none', 'daily', 'weekly', 'monthly', 'custom']);
const VALID_REMINDER_OVERRIDES = new Set<string>(['default', 'none', '0', '10', '30', '60', '1440']);
const VALID_DEFAULT_OFFSETS = new Set<string>(['0', '10', '30', '60', '1440']);
const VALID_SORT_MODES = new Set<string>(['balanced', 'priority', 'deadline', 'quick-wins']);
const VALID_MATRIX_RULES = new Set<string>(['high-medium', 'high-only']);
const VALID_AREA_SET = new Set<string>(LIFE_AREA_IDS);
const VALID_COLOR_SET = new Set<string>(VALID_CHAPTER_COLORS);
const VALID_COUNTDOWN_ICON_SET = new Set<string>(VALID_COUNTDOWN_ICONS);
const VALID_VISION_STATUS = new Set<string>(['not-started', 'in-progress', 'done']);
const VALID_VISION_HORIZON = new Set<string>(['this-year', '5-years', '10-years', 'someday']);
const VALID_MONEY_TX_TYPES = new Set<string>(['expense', 'income']);
const VALID_SAVINGS_KINDS = new Set<string>(['add', 'withdraw']);
const VALID_DUE_DIRECTIONS = new Set<string>(['lent', 'borrowed']);
const VALID_DUE_STATUS = new Set<string>(['pending', 'settled']);
const VALID_WISHLIST_PRIORITY = new Set<string>(['low', 'medium', 'high']);
const VALID_WISHLIST_STATUS = new Set<string>(['wanted', 'saving', 'bought', 'dropped']);
const VALID_BODY_SOURCES = new Set<string>(['manual', 'sync']);

const ROOT_ALLOWED_KEYS = new Set<string>([
  'schemaVersion',
  'exportedAt',
  'settings',
  'focusSettings',
  'focusDailyGoal',
  'lifeProfile',
  'areaSettings',
  'bodySettings',
  'moneySettings',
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
]);

// Older backup files may still include these removed top-level keys; accept and ignore them.
const LEGACY_IGNORED_ROOT_KEYS = new Set<string>([
  'scratchpad',
  'schedule',
  'notes',
]);

const FORBIDDEN_EXPORT_OR_IMPORT_KEYS = new Set<string>([
  'accessToken',
  'refreshToken',
  'idToken',
  'token',
  'apiKey',
  'secret',
  'journalLiveEntries',
  'journalEntries',
  'entryText',
  'snippet',
  'entrySnippet',
  'excerpt',
]);

const SETTINGS_ALLOWED_KEYS = new Set<string>(Object.keys(DEFAULT_APP_SETTINGS));
const FOCUS_SETTINGS_KEYS = new Set<string>(Object.keys(DEFAULT_FOCUS_SETTINGS));
const CATEGORY_ITEM_KEYS = new Set<string>(['id', 'name', 'icon', 'color']);
const LIFE_PROFILE_KEYS = new Set<string>(['id', 'birthDate', 'lifeExpectancy']);
const AREA_SETTINGS_KEYS = new Set<string>([
  'id',
  'studyWeeklyGoalHours',
  'categoryAreaMap',
  'journalOpenedDates',
]);
const BODY_SETTINGS_KEYS = new Set<string>(['id', 'dailyStepsGoal']);
const MONEY_SETTINGS_KEYS = new Set<string>([
  'id',
  'currencySymbol',
  'categories',
  'monthlyOverallLimit',
  'categoryBudgets',
  'coolingOffDays',
]);
const TASK_ALLOWED_KEYS = new Set<string>([
  'id',
  'title',
  'category',
  'priority',
  'prioritySource',
  'priorityAutoPrev',
  'priorityAutoReason',
  'priorityAutoLocked',
  'dueDate',
  'dueTime',
  'deadlineDate',
  'deadlineTime',
  'completed',
  'details',
  'notes',
  'subtasks',
  'repeat',
  'repeatWeekdays',
  'recurrenceChildId',
  'durationMinutes',
  'reminderOffset',
  'pinned',
  'createdAt',
]);
const SUBTASK_KEYS = new Set<string>(['id', 'title', 'completed']);
const HABIT_KEYS = new Set<string>([
  'id',
  'name',
  'category',
  'targetDaysPerWeek',
  'completedDays',
  'completedDates',
]);
const FOCUS_KEYS = new Set<string>([
  'id',
  'label',
  'minutes',
  'completedAt',
  'dateKey',
  'type',
  'status',
  'mode',
  'startedAt',
  'plannedMinutes',
  'note',
]);
const MOOD_KEYS = new Set<string>(['id', 'dateKey', 'rating', 'updatedAt']);
const CHAPTER_KEYS = new Set<string>([
  'id',
  'name',
  'theme',
  'startDate',
  'endDate',
  'color',
  'goals',
  'createdAt',
  'updatedAt',
]);
const COUNTDOWN_KEYS = new Set<string>([
  'id',
  'title',
  'targetDate',
  'icon',
  'pinned',
  'createdAt',
  'updatedAt',
]);
const BODY_LOG_KEYS = new Set<string>([
  'id',
  'dateKey',
  'source',
  'steps',
  'walkMinutes',
  'sleepHours',
  'weight',
  'waterGlasses',
  'updatedAt',
]);
const JOURNAL_DOC_KEYS = new Set<string>([
  'id',
  'year',
  'docId',
  'docUrl',
  'docTitle',
  'lastSyncedAt',
  'createdAt',
  'updatedAt',
]);
const JOURNAL_STAT_KEYS = new Set<string>([
  'id',
  'dateKey',
  'year',
  'words',
  'letters',
  'characters',
  'paragraphs',
  'docId',
  'tabId',
  'headingId',
  'updatedAt',
]);
const YEARLY_THEME_KEYS = new Set<string>([
  'id',
  'year',
  'phrase',
  'description',
  'color',
  'createdAt',
  'updatedAt',
]);
const VISION_GOAL_KEYS = new Set<string>([
  'id',
  'title',
  'note',
  'areaId',
  'emoji',
  'status',
  'horizon',
  'order',
  'milestones',
  'completedAt',
  'createdAt',
  'updatedAt',
]);
const VISION_MILESTONE_KEYS = new Set<string>(['id', 'title', 'completed']);
const MONEY_TX_KEYS = new Set<string>([
  'id',
  'type',
  'amount',
  'category',
  'note',
  'dateKey',
  'wishlistItemId',
  'createdAt',
  'updatedAt',
]);
const MONEY_GOAL_KEYS = new Set<string>([
  'id',
  'title',
  'targetAmount',
  'savedAmount',
  'targetDate',
  'monthlySavingAmount',
  'wishlistItemId',
  'createdAt',
  'updatedAt',
]);
const MONEY_ENTRY_KEYS = new Set<string>([
  'id',
  'goalId',
  'kind',
  'amount',
  'dateKey',
  'note',
  'createdAt',
]);
const MONEY_DUE_KEYS = new Set<string>([
  'id',
  'personName',
  'direction',
  'amount',
  'dateKey',
  'note',
  'status',
  'settledDate',
  'createdAt',
  'updatedAt',
]);
const MONEY_WISHLIST_KEYS = new Set<string>([
  'id',
  'name',
  'estimatedPrice',
  'link',
  'category',
  'priority',
  'notes',
  'status',
  'dateAdded',
  'boughtDate',
  'savingsGoalId',
  'expenseTxId',
  'createdAt',
  'updatedAt',
]);

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function findDisallowedKey(
  rec: Record<string, unknown>,
  allowed: Set<string>,
  ignored?: Set<string>
): string | null {
  for (const key of Object.keys(rec)) {
    if (FORBIDDEN_EXPORT_OR_IMPORT_KEYS.has(key)) {
      return key;
    }
    if (ignored?.has(key)) continue;
    if (!allowed.has(key)) {
      return key;
    }
  }
  return null;
}

function isValidIsoTimestamp(val: unknown, maxLen = 64): val is string {
  return (
    typeof val === 'string' &&
    val.trim().length > 0 &&
    val.length <= maxLen &&
    !Number.isNaN(Date.parse(val))
  );
}

function isValidFirestoreId(val: unknown): val is string {
  return typeof val === 'string' && VALID_ID_REGEX.test(val);
}

function isValidDateKeyStrict(val: unknown): val is string {
  return typeof val === 'string' && parseDateKeyLocal(val) !== null;
}

function isValidYearInt(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 1900 && val <= 2200;
}

function isIntInRange(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= min && val <= max;
}

function isNumInRange(val: unknown, min: number, max: number, strictGreaterMin = false): val is number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return false;
  if (strictGreaterMin ? val <= min : val < min) return false;
  return val <= max;
}

function sanitizeOptionalTimestamp(val: unknown): string | undefined {
  if (typeof val === 'string' && val.trim() && !Number.isNaN(Date.parse(val))) {
    return val.slice(0, 64);
  }
  return undefined;
}

export function buildBackupFilename(dateKey = getTodayKey()): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : getTodayKey();
  return `cadence-backup-${safeDate}.json`;
}

export function buildPreImportBackupFilename(now = new Date()): string {
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `cadence-pre-import-${yyyy}-${mm}-${dd}-${hh}${min}.json`;
}

export function buildPreResetBackupFilename(now = new Date()): string {
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `cadence-pre-reset-${yyyy}-${mm}-${dd}-${hh}${min}.json`;
}

/**
 * Builds a clean, schema-versioned export payload from the user's current workspace.
 * Explicitly whitelists domain fields so journal entry text, OAuth tokens, API keys,
 * internal Firestore refs, or shadow fields are never included.
 */
export function buildWorkspaceBackupPayload(
  snapshot: CadenceWorkspaceSnapshot,
  now = new Date()
): CadenceBackupPayload {
  const cleanSettings: AppSettings = {
    colorMode: snapshot.settings.colorMode,
    style: snapshot.settings.style,
    theme: snapshot.settings.theme,
    highContrast: Boolean(snapshot.settings.highContrast),
    density: snapshot.settings.density,
    reducedMotion: Boolean(snapshot.settings.reducedMotion),
    defaultView: snapshot.settings.defaultView,
    timeFormat: snapshot.settings.timeFormat,
    defaultFocusMinutes: snapshot.settings.defaultFocusMinutes,
    defaultFocusLabel: snapshot.settings.defaultFocusLabel,
    defaultTaskCategory: snapshot.settings.defaultTaskCategory,
    defaultTaskPriority: snapshot.settings.defaultTaskPriority,
    smartSortMode: snapshot.settings.smartSortMode,
    quickWinMinutes: snapshot.settings.quickWinMinutes,
    matrixImportantRule: snapshot.settings.matrixImportantRule,
    matrixUrgentDays: snapshot.settings.matrixUrgentDays,
    categories: (snapshot.settings.categories ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      icon: c.icon,
      color: c.color,
    })),
    showFocusChart: Boolean(snapshot.settings.showFocusChart),
    showFocusTimer: Boolean(snapshot.settings.showFocusTimer),
    showScratchpad: Boolean(snapshot.settings.showScratchpad),
    showGoogleCard: Boolean(snapshot.settings.showGoogleCard),
    notificationsEnabled: Boolean(snapshot.settings.notificationsEnabled),
    defaultReminderOffset: snapshot.settings.defaultReminderOffset,
    morningReminderTime: snapshot.settings.morningReminderTime,
    deadlineHeadsUpEnabled: Boolean(snapshot.settings.deadlineHeadsUpEnabled),
    notificationSoundEnabled: Boolean(snapshot.settings.notificationSoundEnabled),
    autoRaisePriorityEnabled: Boolean(snapshot.settings.autoRaisePriorityEnabled),
    autoRaiseHighDays: snapshot.settings.autoRaiseHighDays,
    autoRaiseMediumDays: snapshot.settings.autoRaiseMediumDays,
    defaultDurationEstimateMinutes: snapshot.settings.defaultDurationEstimateMinutes,
    plannerDayStart: snapshot.settings.plannerDayStart ?? DEFAULT_APP_SETTINGS.plannerDayStart,
    plannerDayEnd: snapshot.settings.plannerDayEnd ?? DEFAULT_APP_SETTINGS.plannerDayEnd,
  };

  const cleanFocusSettings: FocusSettings = {
    ...validateFocusSettings(snapshot.focusSettings ?? DEFAULT_FOCUS_SETTINGS),
    activeSession: null,
  };
  const cleanFocusDailyGoal = validateFocusDailyGoal(
    snapshot.focusDailyGoal ?? DEFAULT_FOCUS_DAILY_GOAL
  );

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    settings: cleanSettings,
    focusSettings: cleanFocusSettings,
    focusDailyGoal: cleanFocusDailyGoal,
    lifeProfile: {
      birthDate: snapshot.lifeProfile.birthDate,
      lifeExpectancy: snapshot.lifeProfile.lifeExpectancy,
    },
    areaSettings: {
      studyWeeklyGoalHours: snapshot.areaSettings.studyWeeklyGoalHours,
      categoryAreaMap: { ...(snapshot.areaSettings.categoryAreaMap ?? {}) },
      journalOpenedDates: [...(snapshot.areaSettings.journalOpenedDates ?? [])],
    },
    bodySettings: {
      dailyStepsGoal: snapshot.bodySettings.dailyStepsGoal,
    },
    moneySettings: {
      currencySymbol: snapshot.moneySettings.currencySymbol,
      categories: [...(snapshot.moneySettings.categories ?? [])],
      monthlyOverallLimit: snapshot.moneySettings.monthlyOverallLimit,
      categoryBudgets: { ...(snapshot.moneySettings.categoryBudgets ?? {}) },
      coolingOffDays: snapshot.moneySettings.coolingOffDays,
    },
    tasks: (snapshot.tasks ?? []).map((t) => ({
      id: t.id,
      title: t.title,
      ...(t.category !== undefined ? { category: t.category } : {}),
      priority: t.priority,
      ...(t.prioritySource !== undefined ? { prioritySource: t.prioritySource } : {}),
      ...(t.priorityAutoPrev !== undefined ? { priorityAutoPrev: t.priorityAutoPrev } : {}),
      ...(t.priorityAutoReason !== undefined ? { priorityAutoReason: t.priorityAutoReason } : {}),
      ...(t.priorityAutoLocked ? { priorityAutoLocked: true } : {}),
      ...(t.dueDate !== undefined ? { dueDate: t.dueDate } : {}),
      ...(t.dueTime !== undefined ? { dueTime: t.dueTime } : {}),
      ...(t.deadlineDate !== undefined ? { deadlineDate: t.deadlineDate } : {}),
      ...(t.deadlineTime !== undefined ? { deadlineTime: t.deadlineTime } : {}),
      completed: Boolean(t.completed),
      ...(t.details !== undefined ? { details: t.details } : {}),
      ...(t.subtasks && t.subtasks.length > 0
        ? {
            subtasks: t.subtasks.map((st) => ({
              id: st.id,
              title: st.title,
              completed: Boolean(st.completed),
            })),
          }
        : {}),
      ...(t.repeat !== undefined ? { repeat: t.repeat } : {}),
      ...(t.repeatWeekdays !== undefined ? { repeatWeekdays: [...t.repeatWeekdays] } : {}),
      ...(t.recurrenceChildId !== undefined ? { recurrenceChildId: t.recurrenceChildId } : {}),
      ...(t.durationMinutes !== undefined ? { durationMinutes: t.durationMinutes } : {}),
      ...(t.reminderOffset !== undefined ? { reminderOffset: t.reminderOffset } : {}),
      ...(t.pinned ? { pinned: true } : {}),
      createdAt: sanitizeOptionalTimestamp(t.createdAt) ?? now.toISOString(),
    })),
    habits: (snapshot.habits ?? []).map((h) => ({
      id: h.id,
      name: h.name,
      category: h.category,
      targetDaysPerWeek: h.targetDaysPerWeek,
      completedDays: [...h.completedDays],
      completedDates: [...(h.completedDates ?? [])],
    })),
    focusSessions: (snapshot.focusSessions ?? []).map((f) => ({
      id: f.id,
      label: f.label,
      minutes: f.minutes,
      completedAt: sanitizeOptionalTimestamp(f.completedAt) ?? now.toISOString(),
      dateKey: f.dateKey,
      ...(f.type ? { type: f.type } : {}),
      ...(f.status ? { status: f.status } : {}),
      ...(f.mode ? { mode: f.mode } : {}),
      ...(sanitizeOptionalTimestamp(f.startedAt) ? { startedAt: sanitizeOptionalTimestamp(f.startedAt) } : {}),
      ...(typeof f.plannedMinutes === 'number' ? { plannedMinutes: f.plannedMinutes } : {}),
      ...(f.note ? { note: f.note } : {}),
    })),
    moodRatings: (snapshot.moodRatings ?? []).map((m) => ({
      id: m.id,
      dateKey: m.dateKey,
      rating: m.rating,
      ...(sanitizeOptionalTimestamp(m.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(m.updatedAt) }
        : {}),
    })),
    chapters: (snapshot.chapters ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      theme: c.theme,
      startDate: c.startDate,
      endDate: c.endDate,
      color: c.color,
      goals: [...(c.goals ?? [])],
      ...(sanitizeOptionalTimestamp(c.createdAt)
        ? { createdAt: sanitizeOptionalTimestamp(c.createdAt) }
        : {}),
      ...(sanitizeOptionalTimestamp(c.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(c.updatedAt) }
        : {}),
    })),
    countdowns: (snapshot.countdowns ?? []).map((cd) => ({
      id: cd.id,
      title: cd.title,
      targetDate: cd.targetDate,
      icon: cd.icon,
      pinned: Boolean(cd.pinned),
      ...(sanitizeOptionalTimestamp(cd.createdAt)
        ? { createdAt: sanitizeOptionalTimestamp(cd.createdAt) }
        : {}),
      ...(sanitizeOptionalTimestamp(cd.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(cd.updatedAt) }
        : {}),
    })),
    bodyLogs: (snapshot.bodyLogs ?? []).map((b) => ({
      id: b.id,
      dateKey: b.dateKey,
      source: b.source,
      ...(b.steps !== undefined ? { steps: b.steps } : {}),
      ...(b.walkMinutes !== undefined ? { walkMinutes: b.walkMinutes } : {}),
      ...(b.sleepHours !== undefined ? { sleepHours: b.sleepHours } : {}),
      ...(b.weight !== undefined ? { weight: b.weight } : {}),
      ...(b.waterGlasses !== undefined ? { waterGlasses: b.waterGlasses } : {}),
      ...(sanitizeOptionalTimestamp(b.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(b.updatedAt) }
        : {}),
    })),
    journalDocs: (snapshot.journalDocs ?? []).map((d) => ({
      id: String(d.year),
      year: d.year,
      docId: d.docId,
      ...(d.docUrl !== undefined ? { docUrl: d.docUrl } : {}),
      ...(d.docTitle !== undefined ? { docTitle: d.docTitle } : {}),
      ...(d.lastSyncedAt !== undefined ? { lastSyncedAt: d.lastSyncedAt } : {}),
      ...(sanitizeOptionalTimestamp(d.createdAt)
        ? { createdAt: sanitizeOptionalTimestamp(d.createdAt) }
        : {}),
      ...(sanitizeOptionalTimestamp(d.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(d.updatedAt) }
        : {}),
    })),
    journalStats: (snapshot.journalStats ?? []).map((s) => ({
      id: s.dateKey,
      dateKey: s.dateKey,
      year: s.year,
      words: s.words,
      letters: s.letters,
      characters: s.characters,
      paragraphs: s.paragraphs,
      ...(s.docId !== undefined ? { docId: s.docId } : {}),
      ...(s.tabId !== undefined ? { tabId: s.tabId } : {}),
      ...(s.headingId !== undefined ? { headingId: s.headingId } : {}),
      ...(sanitizeOptionalTimestamp(s.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(s.updatedAt) }
        : {}),
    })),
    yearlyThemes: (snapshot.yearlyThemes ?? []).map((yt) => ({
      id: String(yt.year),
      year: yt.year,
      phrase: yt.phrase,
      description: yt.description,
      color: yt.color,
      ...(sanitizeOptionalTimestamp(yt.createdAt)
        ? { createdAt: sanitizeOptionalTimestamp(yt.createdAt) }
        : {}),
      ...(sanitizeOptionalTimestamp(yt.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(yt.updatedAt) }
        : {}),
    })),
    visionGoals: (snapshot.visionGoals ?? []).map((vg) => ({
      id: vg.id,
      title: vg.title,
      ...(vg.note !== undefined ? { note: vg.note } : {}),
      areaId: vg.areaId,
      emoji: vg.emoji,
      status: vg.status,
      horizon: vg.horizon,
      order: vg.order,
      ...(vg.milestones && vg.milestones.length > 0
        ? {
            milestones: vg.milestones.map((m) => ({
              id: m.id,
              title: m.title,
              completed: Boolean(m.completed),
            })),
          }
        : {}),
      ...(vg.completedAt !== undefined ? { completedAt: vg.completedAt } : {}),
      ...(sanitizeOptionalTimestamp(vg.createdAt)
        ? { createdAt: sanitizeOptionalTimestamp(vg.createdAt) }
        : {}),
      ...(sanitizeOptionalTimestamp(vg.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(vg.updatedAt) }
        : {}),
    })),
    moneyTransactions: (snapshot.moneyTransactions ?? []).map((tx) => ({
      id: tx.id,
      type: tx.type,
      amount: tx.amount,
      category: tx.category,
      ...(tx.note !== undefined ? { note: tx.note } : {}),
      dateKey: tx.dateKey,
      ...(tx.wishlistItemId !== undefined ? { wishlistItemId: tx.wishlistItemId } : {}),
      ...(sanitizeOptionalTimestamp(tx.createdAt)
        ? { createdAt: sanitizeOptionalTimestamp(tx.createdAt) }
        : {}),
      ...(sanitizeOptionalTimestamp(tx.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(tx.updatedAt) }
        : {}),
    })),
    moneySavingsGoals: (snapshot.moneySavingsGoals ?? []).map((g) => ({
      id: g.id,
      title: g.title,
      targetAmount: g.targetAmount,
      savedAmount: g.savedAmount,
      ...(g.targetDate !== undefined ? { targetDate: g.targetDate } : {}),
      ...(g.monthlySavingAmount !== undefined ? { monthlySavingAmount: g.monthlySavingAmount } : {}),
      ...(g.wishlistItemId !== undefined ? { wishlistItemId: g.wishlistItemId } : {}),
      ...(sanitizeOptionalTimestamp(g.createdAt)
        ? { createdAt: sanitizeOptionalTimestamp(g.createdAt) }
        : {}),
      ...(sanitizeOptionalTimestamp(g.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(g.updatedAt) }
        : {}),
    })),
    moneySavingsEntries: (snapshot.moneySavingsEntries ?? []).map((e) => ({
      id: e.id,
      goalId: e.goalId,
      kind: e.kind,
      amount: e.amount,
      dateKey: e.dateKey,
      ...(e.note !== undefined ? { note: e.note } : {}),
      ...(sanitizeOptionalTimestamp(e.createdAt)
        ? { createdAt: sanitizeOptionalTimestamp(e.createdAt) }
        : {}),
    })),
    moneyDues: (snapshot.moneyDues ?? []).map((d) => ({
      id: d.id,
      personName: d.personName,
      direction: d.direction,
      amount: d.amount,
      dateKey: d.dateKey,
      ...(d.note !== undefined ? { note: d.note } : {}),
      status: d.status,
      ...(d.settledDate !== undefined ? { settledDate: d.settledDate } : {}),
      ...(sanitizeOptionalTimestamp(d.createdAt)
        ? { createdAt: sanitizeOptionalTimestamp(d.createdAt) }
        : {}),
      ...(sanitizeOptionalTimestamp(d.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(d.updatedAt) }
        : {}),
    })),
    moneyWishlist: (snapshot.moneyWishlist ?? []).map((w) => ({
      id: w.id,
      name: w.name,
      estimatedPrice: w.estimatedPrice,
      ...(w.link !== undefined ? { link: w.link } : {}),
      category: w.category,
      priority: w.priority,
      ...(w.notes !== undefined ? { notes: w.notes } : {}),
      status: w.status,
      dateAdded: w.dateAdded,
      ...(w.boughtDate !== undefined ? { boughtDate: w.boughtDate } : {}),
      ...(w.savingsGoalId !== undefined ? { savingsGoalId: w.savingsGoalId } : {}),
      ...(w.expenseTxId !== undefined ? { expenseTxId: w.expenseTxId } : {}),
      ...(sanitizeOptionalTimestamp(w.createdAt)
        ? { createdAt: sanitizeOptionalTimestamp(w.createdAt) }
        : {}),
      ...(sanitizeOptionalTimestamp(w.updatedAt)
        ? { updatedAt: sanitizeOptionalTimestamp(w.updatedAt) }
        : {}),
    })),
  };
}

export function serializeWorkspaceBackup(
  snapshot: CadenceWorkspaceSnapshot,
  now = new Date()
): string {
  return JSON.stringify(buildWorkspaceBackupPayload(snapshot, now), null, 2);
}

/* ---------------- Strict Per-Record Validators ---------------- */

type ValidationResult<T> = { valid: true; value: T } | { valid: false; reason: string };

function validateTaskRecord(raw: unknown): ValidationResult<TaskItem> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, TASK_ALLOWED_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidFirestoreId(raw.id)) return { valid: false, reason: 'Invalid or missing task id' };
  if (typeof raw.title !== 'string' || !raw.title.trim() || raw.title.trim().length > 300) {
    return { valid: false, reason: 'Title must be a non-empty string (max 300 chars)' };
  }
  if (typeof raw.priority !== 'string' || !VALID_PRIORITIES.has(raw.priority)) {
    return { valid: false, reason: 'Invalid priority value' };
  }
  if (typeof raw.completed !== 'boolean') {
    return { valid: false, reason: 'completed must be a boolean' };
  }
  if (raw.category !== undefined) {
    if (typeof raw.category !== 'string' || !raw.category.trim() || raw.category.trim().length > 60) {
      return { valid: false, reason: 'category must be 1–60 characters' };
    }
  }
  if (raw.prioritySource !== undefined) {
    if (typeof raw.prioritySource !== 'string' || !VALID_PRIORITY_SOURCES.has(raw.prioritySource)) {
      return { valid: false, reason: 'prioritySource must be "user" or "auto"' };
    }
  }
  if (raw.priorityAutoPrev !== undefined) {
    if (typeof raw.priorityAutoPrev !== 'string' || !VALID_PRIORITIES.has(raw.priorityAutoPrev)) {
      return { valid: false, reason: 'Invalid priorityAutoPrev value' };
    }
  }
  if (raw.priorityAutoReason !== undefined) {
    if (typeof raw.priorityAutoReason !== 'string' || raw.priorityAutoReason.length > 160) {
      return { valid: false, reason: 'priorityAutoReason must be a string <= 160 chars' };
    }
  }
  if (raw.priorityAutoLocked !== undefined && typeof raw.priorityAutoLocked !== 'boolean') {
    return { valid: false, reason: 'priorityAutoLocked must be a boolean' };
  }
  if (raw.dueDate !== undefined && !isValidDateKeyStrict(raw.dueDate)) {
    return { valid: false, reason: 'dueDate must be a valid YYYY-MM-DD date' };
  }
  if (raw.dueTime !== undefined && !isValidTimeHHMM(raw.dueTime)) {
    return { valid: false, reason: 'dueTime must be HH:MM (24h)' };
  }
  if (raw.deadlineDate !== undefined && !isValidDateKeyStrict(raw.deadlineDate)) {
    return { valid: false, reason: 'deadlineDate must be a valid YYYY-MM-DD date' };
  }
  if (raw.deadlineTime !== undefined && !isValidTimeHHMM(raw.deadlineTime)) {
    return { valid: false, reason: 'deadlineTime must be HH:MM (24h)' };
  }
  if (raw.details !== undefined) {
    if (typeof raw.details !== 'string' || raw.details.length > 4000) {
      return { valid: false, reason: 'details must be a string <= 4000 chars' };
    }
  }
  if (raw.notes !== undefined) {
    if (typeof raw.notes !== 'string' || raw.notes.length > 2000) {
      return { valid: false, reason: 'notes must be a string <= 2000 chars' };
    }
  }
  if (raw.repeat !== undefined) {
    if (typeof raw.repeat !== 'string' || !VALID_REPEATS.has(raw.repeat)) {
      return { valid: false, reason: 'Invalid repeat frequency' };
    }
  }
  if (raw.repeatWeekdays !== undefined) {
    if (!Array.isArray(raw.repeatWeekdays) || raw.repeatWeekdays.length > 7) {
      return { valid: false, reason: 'repeatWeekdays must be an array of up to 7 weekdays' };
    }
    for (const d of raw.repeatWeekdays) {
      if (!isIntInRange(d, 0, 6)) {
        return { valid: false, reason: 'repeatWeekdays elements must be integers 0–6' };
      }
    }
  }
  if (raw.recurrenceChildId !== undefined && !isValidFirestoreId(raw.recurrenceChildId)) {
    return { valid: false, reason: 'Invalid recurrenceChildId' };
  }
  if (raw.durationMinutes !== undefined && !isIntInRange(raw.durationMinutes, 1, 1440)) {
    return { valid: false, reason: 'durationMinutes must be an integer 1–1440' };
  }
  if (raw.reminderOffset !== undefined) {
    if (typeof raw.reminderOffset !== 'string' || !VALID_REMINDER_OVERRIDES.has(raw.reminderOffset)) {
      return { valid: false, reason: 'Invalid reminderOffset' };
    }
  }
  if (raw.pinned !== undefined && typeof raw.pinned !== 'boolean') {
    return { valid: false, reason: 'pinned must be a boolean' };
  }
  if (raw.createdAt !== undefined && !isValidIsoTimestamp(raw.createdAt)) {
    return { valid: false, reason: 'createdAt must be a valid timestamp string' };
  }

  let subtasks: SubtaskItem[] | undefined;
  if (raw.subtasks !== undefined) {
    if (!Array.isArray(raw.subtasks) || raw.subtasks.length > 30) {
      return { valid: false, reason: 'subtasks must be an array of at most 30 items' };
    }
    subtasks = [];
    for (const st of raw.subtasks) {
      if (!isPlainObject(st)) {
        return { valid: false, reason: 'Subtask item must be an object' };
      }
      const badStKey = findDisallowedKey(st, SUBTASK_KEYS);
      if (badStKey) {
        return { valid: false, reason: `Disallowed subtask field "${badStKey}"` };
      }
      if (typeof st.id !== 'string' || !st.id.trim() || st.id.length > 128) {
        return { valid: false, reason: 'Invalid subtask id' };
      }
      if (typeof st.title !== 'string' || !st.title.trim() || st.title.trim().length > 240) {
        return { valid: false, reason: 'Subtask title must be 1–240 chars' };
      }
      if (typeof st.completed !== 'boolean') {
        return { valid: false, reason: 'Subtask completed must be a boolean' };
      }
      subtasks.push({
        id: st.id.trim(),
        title: st.title.trim(),
        completed: st.completed,
      });
    }
  }

  const detailsValue =
    typeof raw.details === 'string' && raw.details.trim()
      ? raw.details
      : typeof raw.notes === 'string' && raw.notes.trim()
        ? raw.notes
        : undefined;

  const repeatVal = (raw.repeat as TaskRepeatFrequency | undefined) ?? 'none';

  return {
    valid: true,
    value: {
      id: raw.id,
      title: raw.title.trim(),
      ...(raw.category !== undefined ? { category: (raw.category as string).trim() } : {}),
      priority: raw.priority as TaskPriority,
      ...(raw.prioritySource !== undefined
        ? { prioritySource: raw.prioritySource as 'user' | 'auto' }
        : { prioritySource: 'user' }),
      ...(raw.priorityAutoPrev !== undefined
        ? { priorityAutoPrev: raw.priorityAutoPrev as TaskPriority }
        : {}),
      ...(raw.priorityAutoReason !== undefined
        ? { priorityAutoReason: raw.priorityAutoReason as string }
        : {}),
      ...(raw.priorityAutoLocked ? { priorityAutoLocked: true } : {}),
      ...(raw.dueDate !== undefined ? { dueDate: raw.dueDate as string } : {}),
      ...(raw.dueTime !== undefined ? { dueTime: raw.dueTime as string } : {}),
      ...(raw.deadlineDate !== undefined ? { deadlineDate: raw.deadlineDate as string } : {}),
      ...(raw.deadlineTime !== undefined ? { deadlineTime: raw.deadlineTime as string } : {}),
      completed: raw.completed,
      ...(detailsValue !== undefined ? { details: detailsValue } : {}),
      ...(subtasks && subtasks.length > 0 ? { subtasks } : {}),
      ...(repeatVal !== 'none' ? { repeat: repeatVal } : { repeat: 'none' }),
      ...(repeatVal === 'custom' && raw.repeatWeekdays !== undefined
        ? { repeatWeekdays: Array.from(new Set(raw.repeatWeekdays as number[])) }
        : {}),
      ...(raw.recurrenceChildId !== undefined
        ? { recurrenceChildId: raw.recurrenceChildId as string }
        : {}),
      ...(raw.durationMinutes !== undefined
        ? { durationMinutes: raw.durationMinutes as number }
        : {}),
      ...(raw.reminderOffset !== undefined && raw.reminderOffset !== 'default'
        ? { reminderOffset: raw.reminderOffset as TaskReminderOverride }
        : {}),
      ...(raw.pinned ? { pinned: true } : {}),
      createdAt: (raw.createdAt as string | undefined) ?? new Date().toISOString(),
    },
  };
}

function validateHabitRecord(raw: unknown): ValidationResult<HabitItem> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, HABIT_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidFirestoreId(raw.id)) return { valid: false, reason: 'Invalid or missing habit id' };
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.trim().length > 160) {
    return { valid: false, reason: 'name must be 1–160 chars' };
  }
  if (typeof raw.category !== 'string' || !raw.category.trim() || raw.category.trim().length > 60) {
    return { valid: false, reason: 'category must be 1–60 chars' };
  }
  if (!isIntInRange(raw.targetDaysPerWeek, 1, 7)) {
    return { valid: false, reason: 'targetDaysPerWeek must be an integer 1–7' };
  }
  if (
    !Array.isArray(raw.completedDays) ||
    raw.completedDays.length !== 7 ||
    !raw.completedDays.every((v) => typeof v === 'boolean')
  ) {
    return { valid: false, reason: 'completedDays must be an array of 7 booleans' };
  }

  let completedDates: string[] = [];
  if (raw.completedDates !== undefined) {
    if (!Array.isArray(raw.completedDates) || raw.completedDates.length > 400) {
      return { valid: false, reason: 'completedDates must be an array of up to 400 YYYY-MM-DD dates' };
    }
    for (const d of raw.completedDates) {
      if (!isValidDateKeyStrict(d)) {
        return { valid: false, reason: 'completedDates contains an invalid YYYY-MM-DD date' };
      }
    }
    completedDates = Array.from(new Set(raw.completedDates as string[])).sort();
  }

  return {
    valid: true,
    value: {
      id: raw.id,
      name: raw.name.trim(),
      category: raw.category.trim(),
      targetDaysPerWeek: raw.targetDaysPerWeek,
      completedDays: [...(raw.completedDays as boolean[])],
      completedDates,
    },
  };
}

function validateFocusSessionRecord(raw: unknown): ValidationResult<FocusSession> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, FOCUS_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidFirestoreId(raw.id)) return { valid: false, reason: 'Invalid or missing id' };
  if (typeof raw.label !== 'string' || !raw.label.trim() || raw.label.trim().length > 200) {
    return { valid: false, reason: 'label must be 1–200 chars' };
  }
  if (!isIntInRange(raw.minutes, 1, 600)) {
    return { valid: false, reason: 'minutes must be an integer 1–600' };
  }
  if (!isValidDateKeyStrict(raw.dateKey)) {
    return { valid: false, reason: 'dateKey must be a valid YYYY-MM-DD date' };
  }
  if (!isValidIsoTimestamp(raw.completedAt, 64)) {
    return { valid: false, reason: 'completedAt must be a valid timestamp' };
  }

  if (raw.type !== undefined && raw.type !== 'work' && raw.type !== 'break') {
    return { valid: false, reason: 'Invalid focus session type' };
  }
  if (raw.status !== undefined && raw.status !== 'completed' && raw.status !== 'cancelled') {
    return { valid: false, reason: 'Invalid focus session status' };
  }
  if (
    raw.mode !== undefined &&
    raw.mode !== 'pomodoro' &&
    raw.mode !== 'custom' &&
    raw.mode !== 'stopwatch' &&
    raw.mode !== 'just-5'
  ) {
    return { valid: false, reason: 'Invalid focus timer mode' };
  }
  if (raw.startedAt !== undefined && !isValidIsoTimestamp(raw.startedAt, 64)) {
    return { valid: false, reason: 'startedAt must be a valid timestamp' };
  }
  if (raw.plannedMinutes !== undefined && !isIntInRange(raw.plannedMinutes, 1, 600)) {
    return { valid: false, reason: 'plannedMinutes must be an integer 1–600' };
  }
  if (raw.note !== undefined && (typeof raw.note !== 'string' || raw.note.length > 1000)) {
    return { valid: false, reason: 'note must be <= 1000 chars' };
  }

  return {
    valid: true,
    value: {
      id: raw.id,
      label: raw.label.trim(),
      minutes: raw.minutes,
      dateKey: raw.dateKey,
      completedAt: raw.completedAt,
      ...(raw.type ? { type: raw.type as FocusSession['type'] } : {}),
      ...(raw.status ? { status: raw.status as FocusSession['status'] } : {}),
      ...(raw.mode ? { mode: raw.mode as FocusSession['mode'] } : {}),
      ...(raw.startedAt ? { startedAt: raw.startedAt as string } : {}),
      ...(typeof raw.plannedMinutes === 'number' ? { plannedMinutes: raw.plannedMinutes } : {}),
      ...(typeof raw.note === 'string' && raw.note.trim() ? { note: raw.note.trim() } : {}),
    },
  };
}

function validateMoodRatingRecord(raw: unknown): ValidationResult<MoodRatingRecord> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, MOOD_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidDateKeyStrict(raw.dateKey)) {
    return { valid: false, reason: 'dateKey must be a valid YYYY-MM-DD date' };
  }
  if (raw.id !== undefined && raw.id !== raw.dateKey) {
    return { valid: false, reason: 'id must match dateKey (YYYY-MM-DD)' };
  }
  if (typeof raw.rating !== 'number' || !Number.isFinite(raw.rating) || raw.rating < 1 || raw.rating > 10) {
    return { valid: false, reason: 'rating must be between 1 and 10' };
  }
  if (Math.round(raw.rating * 2) !== raw.rating * 2) {
    return { valid: false, reason: 'rating must be in 0.5 increments' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: raw.dateKey,
      dateKey: raw.dateKey,
      rating: raw.rating,
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateChapterRecord(raw: unknown): ValidationResult<ChapterItem> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, CHAPTER_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidFirestoreId(raw.id)) return { valid: false, reason: 'Invalid or missing chapter id' };
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.trim().length > 120) {
    return { valid: false, reason: 'name must be 1–120 chars' };
  }
  if (typeof raw.theme !== 'string' || raw.theme.length > 240) {
    return { valid: false, reason: 'theme must be a string <= 240 chars' };
  }
  if (!isValidDateKeyStrict(raw.startDate) || !isValidDateKeyStrict(raw.endDate)) {
    return { valid: false, reason: 'startDate and endDate must be valid YYYY-MM-DD dates' };
  }
  if (raw.endDate < raw.startDate) {
    return { valid: false, reason: 'endDate must be on or after startDate' };
  }
  if (typeof raw.color !== 'string' || !VALID_COLOR_SET.has(raw.color)) {
    return { valid: false, reason: 'Invalid chapter color token' };
  }
  if (!Array.isArray(raw.goals) || raw.goals.length > 10) {
    return { valid: false, reason: 'goals must be an array of at most 10 strings' };
  }
  const cleanGoals: string[] = [];
  for (const g of raw.goals) {
    if (typeof g !== 'string' || g.length > 80) {
      return { valid: false, reason: 'Each goal must be a string <= 80 chars' };
    }
    if (g.trim()) cleanGoals.push(g.trim());
  }
  if (raw.createdAt !== undefined && !isValidIsoTimestamp(raw.createdAt)) {
    return { valid: false, reason: 'createdAt must be a valid timestamp' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: raw.id,
      name: raw.name.trim(),
      theme: raw.theme.trim(),
      startDate: raw.startDate,
      endDate: raw.endDate,
      color: raw.color as ChapterColorId,
      goals: Array.from(new Set(cleanGoals)),
      ...(raw.createdAt ? { createdAt: raw.createdAt as string } : {}),
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateCountdownRecord(raw: unknown): ValidationResult<CountdownItem> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, COUNTDOWN_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidFirestoreId(raw.id)) return { valid: false, reason: 'Invalid or missing id' };
  if (typeof raw.title !== 'string' || !raw.title.trim() || raw.title.trim().length > 160) {
    return { valid: false, reason: 'title must be 1–160 chars' };
  }
  if (!isValidDateKeyStrict(raw.targetDate)) {
    return { valid: false, reason: 'targetDate must be a valid YYYY-MM-DD date' };
  }
  if (typeof raw.icon !== 'string' || !VALID_COUNTDOWN_ICON_SET.has(raw.icon)) {
    return { valid: false, reason: 'Invalid countdown icon' };
  }
  if (typeof raw.pinned !== 'boolean') {
    return { valid: false, reason: 'pinned must be a boolean' };
  }
  if (raw.createdAt !== undefined && !isValidIsoTimestamp(raw.createdAt)) {
    return { valid: false, reason: 'createdAt must be a valid timestamp' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: raw.id,
      title: raw.title.trim(),
      targetDate: raw.targetDate,
      icon: raw.icon as CountdownIconId,
      pinned: raw.pinned,
      ...(raw.createdAt ? { createdAt: raw.createdAt as string } : {}),
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateBodyLogRecord(raw: unknown): ValidationResult<BodyLogEntry> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, BODY_LOG_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidDateKeyStrict(raw.dateKey)) {
    return { valid: false, reason: 'dateKey must be a valid YYYY-MM-DD date' };
  }
  if (raw.id !== undefined && raw.id !== raw.dateKey) {
    return { valid: false, reason: 'id must match dateKey (YYYY-MM-DD)' };
  }
  if (typeof raw.source !== 'string' || !VALID_BODY_SOURCES.has(raw.source)) {
    return { valid: false, reason: 'source must be "manual" or "sync"' };
  }
  if (raw.steps !== undefined && !isIntInRange(raw.steps, 0, 200_000)) {
    return { valid: false, reason: 'steps must be an integer 0–200000' };
  }
  if (raw.walkMinutes !== undefined && !isIntInRange(raw.walkMinutes, 0, 1440)) {
    return { valid: false, reason: 'walkMinutes must be an integer 0–1440' };
  }
  if (raw.sleepHours !== undefined && !isNumInRange(raw.sleepHours, 0, 24)) {
    return { valid: false, reason: 'sleepHours must be a number 0–24' };
  }
  if (raw.weight !== undefined && !isNumInRange(raw.weight, 10, 500)) {
    return { valid: false, reason: 'weight must be a number 10–500' };
  }
  if (raw.waterGlasses !== undefined && !isIntInRange(raw.waterGlasses, 0, 50)) {
    return { valid: false, reason: 'waterGlasses must be an integer 0–50' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: raw.dateKey,
      dateKey: raw.dateKey,
      source: raw.source as 'manual' | 'sync',
      ...(raw.steps !== undefined ? { steps: raw.steps } : {}),
      ...(raw.walkMinutes !== undefined ? { walkMinutes: raw.walkMinutes } : {}),
      ...(raw.sleepHours !== undefined ? { sleepHours: raw.sleepHours } : {}),
      ...(raw.weight !== undefined ? { weight: raw.weight } : {}),
      ...(raw.waterGlasses !== undefined ? { waterGlasses: raw.waterGlasses } : {}),
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateJournalDocRecord(raw: unknown): ValidationResult<JournalDocConnection> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, JOURNAL_DOC_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidYearInt(raw.year)) {
    return { valid: false, reason: 'year must be an integer 1900–2200' };
  }
  const yearStr = String(raw.year);
  if (raw.id !== undefined && (typeof raw.id !== 'string' || !VALID_YEAR_ID_REGEX.test(raw.id) || raw.id !== yearStr)) {
    return { valid: false, reason: 'id must match year (YYYY)' };
  }
  if (typeof raw.docId !== 'string' || !raw.docId.trim() || raw.docId.trim().length > 200) {
    return { valid: false, reason: 'docId must be a non-empty string (max 200 chars)' };
  }
  if (raw.docUrl !== undefined && (typeof raw.docUrl !== 'string' || raw.docUrl.length > 500)) {
    return { valid: false, reason: 'docUrl must be a string <= 500 chars' };
  }
  if (raw.docTitle !== undefined && (typeof raw.docTitle !== 'string' || raw.docTitle.length > 300)) {
    return { valid: false, reason: 'docTitle must be a string <= 300 chars' };
  }
  if (raw.lastSyncedAt !== undefined && !isValidIsoTimestamp(raw.lastSyncedAt)) {
    return { valid: false, reason: 'lastSyncedAt must be a valid timestamp' };
  }
  if (raw.createdAt !== undefined && !isValidIsoTimestamp(raw.createdAt)) {
    return { valid: false, reason: 'createdAt must be a valid timestamp' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: yearStr,
      year: raw.year,
      docId: raw.docId.trim(),
      ...(raw.docUrl !== undefined ? { docUrl: (raw.docUrl as string).trim() } : {}),
      ...(raw.docTitle !== undefined ? { docTitle: (raw.docTitle as string).trim() } : {}),
      ...(raw.lastSyncedAt !== undefined ? { lastSyncedAt: raw.lastSyncedAt as string } : {}),
      ...(raw.createdAt ? { createdAt: raw.createdAt as string } : {}),
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateJournalStatRecord(raw: unknown): ValidationResult<JournalDayStat> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, JOURNAL_STAT_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidDateKeyStrict(raw.dateKey)) {
    return { valid: false, reason: 'dateKey must be a valid YYYY-MM-DD date' };
  }
  if (raw.id !== undefined && raw.id !== raw.dateKey) {
    return { valid: false, reason: 'id must match dateKey (YYYY-MM-DD)' };
  }
  if (!isValidYearInt(raw.year)) {
    return { valid: false, reason: 'year must be an integer 1900–2200' };
  }
  if (!raw.dateKey.startsWith(`${raw.year}-`)) {
    return { valid: false, reason: 'dateKey year does not match year field' };
  }
  if (!isIntInRange(raw.words, 0, 500_000)) {
    return { valid: false, reason: 'words must be an integer 0–500000' };
  }
  if (!isIntInRange(raw.letters, 0, 2_500_000)) {
    return { valid: false, reason: 'letters must be an integer 0–2500000' };
  }
  if (!isIntInRange(raw.characters, 0, 5_000_000)) {
    return { valid: false, reason: 'characters must be an integer 0–5000000' };
  }
  if (!isIntInRange(raw.paragraphs, 0, 50_000)) {
    return { valid: false, reason: 'paragraphs must be an integer 0–50000' };
  }
  if (raw.docId !== undefined && (typeof raw.docId !== 'string' || raw.docId.length > 200)) {
    return { valid: false, reason: 'docId must be a string <= 200 chars' };
  }
  if (raw.tabId !== undefined && (typeof raw.tabId !== 'string' || raw.tabId.length > 128)) {
    return { valid: false, reason: 'tabId must be a string <= 128 chars' };
  }
  if (raw.headingId !== undefined && (typeof raw.headingId !== 'string' || raw.headingId.length > 200)) {
    return { valid: false, reason: 'headingId must be a string <= 200 chars' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: raw.dateKey,
      dateKey: raw.dateKey,
      year: raw.year,
      words: raw.words,
      letters: raw.letters,
      characters: raw.characters,
      paragraphs: raw.paragraphs,
      ...(typeof raw.docId === 'string' && raw.docId ? { docId: raw.docId } : {}),
      ...(typeof raw.tabId === 'string' && raw.tabId ? { tabId: raw.tabId } : {}),
      ...(typeof raw.headingId === 'string' && raw.headingId ? { headingId: raw.headingId } : {}),
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateYearlyThemeRecord(raw: unknown): ValidationResult<YearlyTheme> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, YEARLY_THEME_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidYearInt(raw.year)) {
    return { valid: false, reason: 'year must be an integer 1900–2200' };
  }
  const yearStr = String(raw.year);
  if (raw.id !== undefined && raw.id !== yearStr) {
    return { valid: false, reason: 'id must match year (YYYY)' };
  }
  if (typeof raw.phrase !== 'string' || !raw.phrase.trim() || raw.phrase.trim().length > 120) {
    return { valid: false, reason: 'phrase must be 1–120 chars' };
  }
  if (typeof raw.description !== 'string' || raw.description.length > 240) {
    return { valid: false, reason: 'description must be a string <= 240 chars' };
  }
  if (typeof raw.color !== 'string' || !VALID_COLOR_SET.has(raw.color)) {
    return { valid: false, reason: 'Invalid color token' };
  }
  if (raw.createdAt !== undefined && !isValidIsoTimestamp(raw.createdAt)) {
    return { valid: false, reason: 'createdAt must be a valid timestamp' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: yearStr,
      year: raw.year,
      phrase: raw.phrase.trim(),
      description: raw.description.trim(),
      color: raw.color as ChapterColorId,
      ...(raw.createdAt ? { createdAt: raw.createdAt as string } : {}),
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateVisionGoalRecord(raw: unknown): ValidationResult<VisionGoal> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, VISION_GOAL_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidFirestoreId(raw.id)) return { valid: false, reason: 'Invalid or missing id' };
  if (typeof raw.title !== 'string' || !raw.title.trim() || raw.title.trim().length > 200) {
    return { valid: false, reason: 'title must be 1–200 chars' };
  }
  if (raw.note !== undefined && (typeof raw.note !== 'string' || raw.note.length > 2000)) {
    return { valid: false, reason: 'note must be a string <= 2000 chars' };
  }
  if (typeof raw.areaId !== 'string' || !VALID_AREA_SET.has(raw.areaId)) {
    return { valid: false, reason: 'Invalid areaId' };
  }
  if (typeof raw.emoji !== 'string' || !raw.emoji.trim() || raw.emoji.trim().length > 16) {
    return { valid: false, reason: 'emoji must be 1–16 chars' };
  }
  if (typeof raw.status !== 'string' || !VALID_VISION_STATUS.has(raw.status)) {
    return { valid: false, reason: 'Invalid vision status' };
  }
  if (typeof raw.horizon !== 'string' || !VALID_VISION_HORIZON.has(raw.horizon)) {
    return { valid: false, reason: 'Invalid vision horizon' };
  }
  if (!isNumInRange(raw.order, 0, 1_000_000)) {
    return { valid: false, reason: 'order must be a number 0–1000000' };
  }
  if (raw.completedAt !== undefined && !isValidDateKeyStrict(raw.completedAt)) {
    return { valid: false, reason: 'completedAt must be a valid YYYY-MM-DD date' };
  }
  if (raw.createdAt !== undefined && !isValidIsoTimestamp(raw.createdAt)) {
    return { valid: false, reason: 'createdAt must be a valid timestamp' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  let milestones: VisionMilestone[] | undefined;
  if (raw.milestones !== undefined) {
    if (!Array.isArray(raw.milestones) || raw.milestones.length > 25) {
      return { valid: false, reason: 'milestones must be an array of up to 25 items' };
    }
    milestones = [];
    for (const ms of raw.milestones) {
      if (!isPlainObject(ms)) return { valid: false, reason: 'Milestone must be an object' };
      const badMs = findDisallowedKey(ms, VISION_MILESTONE_KEYS);
      if (badMs) return { valid: false, reason: `Disallowed milestone field "${badMs}"` };
      if (typeof ms.id !== 'string' || !ms.id.trim() || ms.id.length > 128) {
        return { valid: false, reason: 'Invalid milestone id' };
      }
      if (typeof ms.title !== 'string' || !ms.title.trim() || ms.title.trim().length > 200) {
        return { valid: false, reason: 'Milestone title must be 1–200 chars' };
      }
      if (typeof ms.completed !== 'boolean') {
        return { valid: false, reason: 'Milestone completed must be a boolean' };
      }
      milestones.push({
        id: ms.id.trim(),
        title: ms.title.trim(),
        completed: ms.completed,
      });
    }
  }

  return {
    valid: true,
    value: {
      id: raw.id,
      title: raw.title.trim(),
      ...(typeof raw.note === 'string' && raw.note.trim() ? { note: raw.note.trim() } : {}),
      areaId: raw.areaId as LifeAreaId,
      emoji: raw.emoji.trim(),
      status: raw.status as VisionGoalStatus,
      horizon: raw.horizon as VisionHorizon,
      order: raw.order,
      ...(milestones && milestones.length > 0 ? { milestones } : {}),
      ...(raw.completedAt ? { completedAt: raw.completedAt as string } : {}),
      ...(raw.createdAt ? { createdAt: raw.createdAt as string } : {}),
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateMoneyTxRecord(raw: unknown): ValidationResult<MoneyTransaction> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, MONEY_TX_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidFirestoreId(raw.id)) return { valid: false, reason: 'Invalid or missing id' };
  if (typeof raw.type !== 'string' || !VALID_MONEY_TX_TYPES.has(raw.type)) {
    return { valid: false, reason: 'type must be "expense" or "income"' };
  }
  if (!isNumInRange(raw.amount, 0, 1_000_000_000, true)) {
    return { valid: false, reason: 'amount must be > 0 and <= 1000000000' };
  }
  if (typeof raw.category !== 'string' || !raw.category.trim() || raw.category.trim().length > 60) {
    return { valid: false, reason: 'category must be 1–60 chars' };
  }
  if (raw.note !== undefined && (typeof raw.note !== 'string' || raw.note.length > 300)) {
    return { valid: false, reason: 'note must be a string <= 300 chars' };
  }
  if (!isValidDateKeyStrict(raw.dateKey)) {
    return { valid: false, reason: 'dateKey must be a valid YYYY-MM-DD date' };
  }
  if (raw.wishlistItemId !== undefined && !isValidFirestoreId(raw.wishlistItemId)) {
    return { valid: false, reason: 'Invalid wishlistItemId' };
  }
  if (raw.createdAt !== undefined && !isValidIsoTimestamp(raw.createdAt)) {
    return { valid: false, reason: 'createdAt must be a valid timestamp' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: raw.id,
      type: raw.type as MoneyTransactionType,
      amount: roundMoney(raw.amount),
      category: raw.category.trim(),
      ...(typeof raw.note === 'string' && raw.note.trim() ? { note: raw.note.trim() } : {}),
      dateKey: raw.dateKey,
      ...(raw.wishlistItemId ? { wishlistItemId: raw.wishlistItemId as string } : {}),
      ...(raw.createdAt ? { createdAt: raw.createdAt as string } : {}),
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateMoneyGoalRecord(raw: unknown): ValidationResult<MoneySavingsGoal> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, MONEY_GOAL_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidFirestoreId(raw.id)) return { valid: false, reason: 'Invalid or missing id' };
  if (typeof raw.title !== 'string' || !raw.title.trim() || raw.title.trim().length > 160) {
    return { valid: false, reason: 'title must be 1–160 chars' };
  }
  if (!isNumInRange(raw.targetAmount, 0, 1_000_000_000, true)) {
    return { valid: false, reason: 'targetAmount must be > 0 and <= 1000000000' };
  }
  if (!isNumInRange(raw.savedAmount, 0, 1_000_000_000)) {
    return { valid: false, reason: 'savedAmount must be >= 0 and <= 1000000000' };
  }
  if (raw.targetDate !== undefined && !isValidDateKeyStrict(raw.targetDate)) {
    return { valid: false, reason: 'targetDate must be a valid YYYY-MM-DD date' };
  }
  if (
    raw.monthlySavingAmount !== undefined &&
    !isNumInRange(raw.monthlySavingAmount, 0, 1_000_000_000, true)
  ) {
    return { valid: false, reason: 'monthlySavingAmount must be > 0 and <= 1000000000' };
  }
  if (raw.wishlistItemId !== undefined && !isValidFirestoreId(raw.wishlistItemId)) {
    return { valid: false, reason: 'Invalid wishlistItemId' };
  }
  if (raw.createdAt !== undefined && !isValidIsoTimestamp(raw.createdAt)) {
    return { valid: false, reason: 'createdAt must be a valid timestamp' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: raw.id,
      title: raw.title.trim(),
      targetAmount: roundMoney(raw.targetAmount),
      savedAmount: roundMoney(raw.savedAmount),
      ...(raw.targetDate ? { targetDate: raw.targetDate as string } : {}),
      ...(raw.monthlySavingAmount !== undefined
        ? { monthlySavingAmount: roundMoney(raw.monthlySavingAmount as number) }
        : {}),
      ...(raw.wishlistItemId ? { wishlistItemId: raw.wishlistItemId as string } : {}),
      ...(raw.createdAt ? { createdAt: raw.createdAt as string } : {}),
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateMoneyEntryRecord(
  raw: unknown,
  knownGoalIds: Set<string>
): ValidationResult<MoneySavingsEntry> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, MONEY_ENTRY_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidFirestoreId(raw.id)) return { valid: false, reason: 'Invalid or missing id' };
  if (!isValidFirestoreId(raw.goalId)) return { valid: false, reason: 'Invalid or missing goalId' };
  if (!knownGoalIds.has(raw.goalId)) {
    return { valid: false, reason: `References unknown savings goal "${raw.goalId}"` };
  }
  if (typeof raw.kind !== 'string' || !VALID_SAVINGS_KINDS.has(raw.kind)) {
    return { valid: false, reason: 'kind must be "add" or "withdraw"' };
  }
  if (!isNumInRange(raw.amount, 0, 1_000_000_000, true)) {
    return { valid: false, reason: 'amount must be > 0 and <= 1000000000' };
  }
  if (!isValidDateKeyStrict(raw.dateKey)) {
    return { valid: false, reason: 'dateKey must be a valid YYYY-MM-DD date' };
  }
  if (raw.note !== undefined && (typeof raw.note !== 'string' || raw.note.length > 200)) {
    return { valid: false, reason: 'note must be a string <= 200 chars' };
  }
  if (raw.createdAt !== undefined && !isValidIsoTimestamp(raw.createdAt)) {
    return { valid: false, reason: 'createdAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: raw.id,
      goalId: raw.goalId,
      kind: raw.kind as MoneySavingsEntryKind,
      amount: roundMoney(raw.amount),
      dateKey: raw.dateKey,
      ...(typeof raw.note === 'string' && raw.note.trim() ? { note: raw.note.trim() } : {}),
      ...(raw.createdAt ? { createdAt: raw.createdAt as string } : {}),
    },
  };
}

function validateMoneyDueRecord(raw: unknown): ValidationResult<MoneyDueItem> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, MONEY_DUE_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidFirestoreId(raw.id)) return { valid: false, reason: 'Invalid or missing id' };
  if (typeof raw.personName !== 'string' || !raw.personName.trim() || raw.personName.trim().length > 120) {
    return { valid: false, reason: 'personName must be 1–120 chars' };
  }
  if (typeof raw.direction !== 'string' || !VALID_DUE_DIRECTIONS.has(raw.direction)) {
    return { valid: false, reason: 'direction must be "lent" or "borrowed"' };
  }
  if (!isNumInRange(raw.amount, 0, 1_000_000_000, true)) {
    return { valid: false, reason: 'amount must be > 0 and <= 1000000000' };
  }
  if (!isValidDateKeyStrict(raw.dateKey)) {
    return { valid: false, reason: 'dateKey must be a valid YYYY-MM-DD date' };
  }
  if (raw.note !== undefined && (typeof raw.note !== 'string' || raw.note.length > 300)) {
    return { valid: false, reason: 'note must be a string <= 300 chars' };
  }
  if (typeof raw.status !== 'string' || !VALID_DUE_STATUS.has(raw.status)) {
    return { valid: false, reason: 'status must be "pending" or "settled"' };
  }
  if (raw.settledDate !== undefined && !isValidDateKeyStrict(raw.settledDate)) {
    return { valid: false, reason: 'settledDate must be a valid YYYY-MM-DD date' };
  }
  if (raw.createdAt !== undefined && !isValidIsoTimestamp(raw.createdAt)) {
    return { valid: false, reason: 'createdAt must be a valid timestamp' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: raw.id,
      personName: raw.personName.trim(),
      direction: raw.direction as MoneyDueDirection,
      amount: roundMoney(raw.amount),
      dateKey: raw.dateKey,
      ...(typeof raw.note === 'string' && raw.note.trim() ? { note: raw.note.trim() } : {}),
      status: raw.status as MoneyDueStatus,
      ...(raw.status === 'settled' && raw.settledDate
        ? { settledDate: raw.settledDate as string }
        : {}),
      ...(raw.createdAt ? { createdAt: raw.createdAt as string } : {}),
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateMoneyWishlistRecord(raw: unknown): ValidationResult<MoneyWishlistItem> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'Record must be an object' };
  const badKey = findDisallowedKey(raw, MONEY_WISHLIST_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isValidFirestoreId(raw.id)) return { valid: false, reason: 'Invalid or missing id' };
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.trim().length > 160) {
    return { valid: false, reason: 'name must be 1–160 chars' };
  }
  if (!isNumInRange(raw.estimatedPrice, 0, 1_000_000_000, true)) {
    return { valid: false, reason: 'estimatedPrice must be > 0 and <= 1000000000' };
  }
  let sanitizedLink: string | undefined;
  if (raw.link !== undefined) {
    if (typeof raw.link !== 'string' || raw.link.length > 500) {
      return { valid: false, reason: 'link must be a valid http(s) URL (max 500 chars)' };
    }
    sanitizedLink = sanitizeMoneyLink(raw.link);
    if (!sanitizedLink) {
      return { valid: false, reason: 'link must be a valid http(s) URL (max 500 chars)' };
    }
  }
  if (typeof raw.category !== 'string' || !raw.category.trim() || raw.category.trim().length > 60) {
    return { valid: false, reason: 'category must be 1–60 chars' };
  }
  if (typeof raw.priority !== 'string' || !VALID_WISHLIST_PRIORITY.has(raw.priority)) {
    return { valid: false, reason: 'Invalid wishlist priority' };
  }
  if (raw.notes !== undefined && (typeof raw.notes !== 'string' || raw.notes.length > 1000)) {
    return { valid: false, reason: 'notes must be a string <= 1000 chars' };
  }
  if (typeof raw.status !== 'string' || !VALID_WISHLIST_STATUS.has(raw.status)) {
    return { valid: false, reason: 'Invalid wishlist status' };
  }
  if (!isValidDateKeyStrict(raw.dateAdded)) {
    return { valid: false, reason: 'dateAdded must be a valid YYYY-MM-DD date' };
  }
  if (raw.boughtDate !== undefined && !isValidDateKeyStrict(raw.boughtDate)) {
    return { valid: false, reason: 'boughtDate must be a valid YYYY-MM-DD date' };
  }
  if (raw.savingsGoalId !== undefined && !isValidFirestoreId(raw.savingsGoalId)) {
    return { valid: false, reason: 'Invalid savingsGoalId' };
  }
  if (raw.expenseTxId !== undefined && !isValidFirestoreId(raw.expenseTxId)) {
    return { valid: false, reason: 'Invalid expenseTxId' };
  }
  if (raw.createdAt !== undefined && !isValidIsoTimestamp(raw.createdAt)) {
    return { valid: false, reason: 'createdAt must be a valid timestamp' };
  }
  if (raw.updatedAt !== undefined && !isValidIsoTimestamp(raw.updatedAt)) {
    return { valid: false, reason: 'updatedAt must be a valid timestamp' };
  }

  return {
    valid: true,
    value: {
      id: raw.id,
      name: raw.name.trim(),
      estimatedPrice: roundMoney(raw.estimatedPrice),
      ...(sanitizedLink ? { link: sanitizedLink } : {}),
      category: raw.category.trim(),
      priority: raw.priority as MoneyWishlistPriority,
      ...(typeof raw.notes === 'string' && raw.notes.trim() ? { notes: raw.notes.trim() } : {}),
      status: raw.status as MoneyWishlistStatus,
      dateAdded: raw.dateAdded,
      ...(raw.status === 'bought' && raw.boughtDate ? { boughtDate: raw.boughtDate as string } : {}),
      ...(raw.savingsGoalId ? { savingsGoalId: raw.savingsGoalId as string } : {}),
      ...(raw.expenseTxId ? { expenseTxId: raw.expenseTxId as string } : {}),
      ...(raw.createdAt ? { createdAt: raw.createdAt as string } : {}),
      ...(raw.updatedAt ? { updatedAt: raw.updatedAt as string } : {}),
    },
  };
}

function validateStrictAppSettings(raw: unknown): ValidationResult<AppSettings> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'settings must be an object' };
  const badKey = findDisallowedKey(raw, SETTINGS_ALLOWED_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed settings field "${badKey}"` };

  if (typeof raw.colorMode !== 'string' || !VALID_COLOR_MODES.has(raw.colorMode)) {
    return { valid: false, reason: 'Invalid colorMode' };
  }
  if (typeof raw.style !== 'string') {
    return { valid: false, reason: 'Invalid style' };
  }
  const safeStyle: AppStyleId = VALID_STYLES.has(raw.style)
    ? (raw.style as AppStyleId)
    : 'classic';
  if (typeof raw.theme !== 'string' || !VALID_THEMES.has(raw.theme)) {
    return { valid: false, reason: 'Invalid theme' };
  }
  if (typeof raw.highContrast !== 'boolean') {
    return { valid: false, reason: 'highContrast must be a boolean' };
  }
  if (typeof raw.density !== 'string' || !VALID_DENSITIES.has(raw.density)) {
    return { valid: false, reason: 'Invalid density' };
  }
  if (typeof raw.reducedMotion !== 'boolean') {
    return { valid: false, reason: 'reducedMotion must be a boolean' };
  }
  if (
    typeof raw.defaultView !== 'string' ||
    (!VALID_VIEWS.has(raw.defaultView) && !LEGACY_VIEWS.has(raw.defaultView))
  ) {
    return { valid: false, reason: 'Invalid defaultView' };
  }
  const safeDefaultView: DashboardView = LEGACY_VIEWS.has(raw.defaultView)
    ? DashboardView.Home
    : (raw.defaultView as DashboardView);
  if (typeof raw.timeFormat !== 'string' || !VALID_TIME_FORMATS.has(raw.timeFormat)) {
    return { valid: false, reason: 'Invalid timeFormat' };
  }
  if (typeof raw.defaultFocusMinutes !== 'number' || !VALID_FOCUS_MINUTES.has(raw.defaultFocusMinutes)) {
    return { valid: false, reason: 'defaultFocusMinutes must be 15, 25, or 50' };
  }
  if (typeof raw.defaultFocusLabel !== 'string' || raw.defaultFocusLabel.length > 120) {
    return { valid: false, reason: 'defaultFocusLabel must be a string <= 120 chars' };
  }
  if (typeof raw.defaultTaskCategory !== 'string' || !raw.defaultTaskCategory.trim() || raw.defaultTaskCategory.length > 60) {
    return { valid: false, reason: 'defaultTaskCategory must be 1–60 chars' };
  }
  if (typeof raw.defaultTaskPriority !== 'string' || !VALID_PRIORITIES.has(raw.defaultTaskPriority)) {
    return { valid: false, reason: 'Invalid defaultTaskPriority' };
  }
  if (typeof raw.smartSortMode !== 'string' || !VALID_SORT_MODES.has(raw.smartSortMode)) {
    return { valid: false, reason: 'Invalid smartSortMode' };
  }
  if (!isIntInRange(raw.quickWinMinutes, 1, 60)) {
    return { valid: false, reason: 'quickWinMinutes must be an integer 1–60' };
  }
  if (typeof raw.matrixImportantRule !== 'string' || !VALID_MATRIX_RULES.has(raw.matrixImportantRule)) {
    return { valid: false, reason: 'Invalid matrixImportantRule' };
  }
  if (!isIntInRange(raw.matrixUrgentDays, 0, 30)) {
    return { valid: false, reason: 'matrixUrgentDays must be an integer 0–30' };
  }
  if (!Array.isArray(raw.categories) || raw.categories.length < 1 || raw.categories.length > 30) {
    return { valid: false, reason: 'categories must be an array of 1–30 items' };
  }
  const cleanCategories: CategoryItem[] = [];
  for (const cat of raw.categories) {
    if (!isPlainObject(cat)) return { valid: false, reason: 'Category item must be an object' };
    const badCat = findDisallowedKey(cat, CATEGORY_ITEM_KEYS);
    if (badCat) return { valid: false, reason: `Disallowed category field "${badCat}"` };
    if (typeof cat.id !== 'string' || !cat.id.trim() || cat.id.length > 128) {
      return { valid: false, reason: 'Invalid category id' };
    }
    if (typeof cat.name !== 'string' || !cat.name.trim() || cat.name.length > 60) {
      return { valid: false, reason: 'Category name must be 1–60 chars' };
    }
    if (typeof cat.icon !== 'string' || !cat.icon.trim() || cat.icon.length > 60) {
      return { valid: false, reason: 'Invalid category icon' };
    }
    if (typeof cat.color !== 'string' || !cat.color.trim() || cat.color.length > 32) {
      return { valid: false, reason: 'Invalid category color' };
    }
    cleanCategories.push({
      id: cat.id.trim(),
      name: cat.name.trim(),
      icon: cat.icon.trim(),
      color: cat.color.trim(),
    });
  }
  const boolKeys = [
    'showFocusChart',
    'showFocusTimer',
    'showScratchpad',
    'showGoogleCard',
    'notificationsEnabled',
    'deadlineHeadsUpEnabled',
    'notificationSoundEnabled',
    'autoRaisePriorityEnabled',
  ] as const;
  for (const bk of boolKeys) {
    if (typeof raw[bk] !== 'boolean') {
      return { valid: false, reason: `${bk} must be a boolean` };
    }
  }
  if (typeof raw.defaultReminderOffset !== 'string' || !VALID_DEFAULT_OFFSETS.has(raw.defaultReminderOffset)) {
    return { valid: false, reason: 'Invalid defaultReminderOffset' };
  }
  if (!isValidTimeHHMM(raw.morningReminderTime)) {
    return { valid: false, reason: 'morningReminderTime must be HH:MM (24h)' };
  }
  if (!isIntInRange(raw.autoRaiseHighDays, 0, 30)) {
    return { valid: false, reason: 'autoRaiseHighDays must be an integer 0–30' };
  }
  if (!isIntInRange(raw.autoRaiseMediumDays, 0, 30)) {
    return { valid: false, reason: 'autoRaiseMediumDays must be an integer 0–30' };
  }
  if (!isIntInRange(raw.defaultDurationEstimateMinutes, 1, 240)) {
    return { valid: false, reason: 'defaultDurationEstimateMinutes must be an integer 1–240' };
  }

  let plannerDayStart = DEFAULT_APP_SETTINGS.plannerDayStart;
  let plannerDayEnd = DEFAULT_APP_SETTINGS.plannerDayEnd;
  if (raw.plannerDayStart !== undefined) {
    if (!isValidTimeHHMM(raw.plannerDayStart)) {
      return { valid: false, reason: 'plannerDayStart must be HH:MM (24h)' };
    }
    plannerDayStart = raw.plannerDayStart;
  }
  if (raw.plannerDayEnd !== undefined) {
    if (raw.plannerDayEnd !== '24:00' && !isValidTimeHHMM(raw.plannerDayEnd)) {
      return { valid: false, reason: 'plannerDayEnd must be HH:MM (24h) or 24:00' };
    }
    plannerDayEnd = raw.plannerDayEnd as string;
  }
  if (plannerDayEnd <= plannerDayStart) {
    return { valid: false, reason: 'plannerDayEnd must be after plannerDayStart' };
  }

  return {
    valid: true,
    value: {
      colorMode: raw.colorMode as ColorMode,
      style: safeStyle,
      theme: raw.theme as AppThemeId,
      highContrast: raw.highContrast as boolean,
      density: raw.density as LayoutDensity,
      reducedMotion: raw.reducedMotion as boolean,
      defaultView: safeDefaultView,
      timeFormat: raw.timeFormat as '24h' | '12h',
      defaultFocusMinutes: raw.defaultFocusMinutes as 15 | 25 | 50,
      defaultFocusLabel: (raw.defaultFocusLabel as string).trim() || DEFAULT_APP_SETTINGS.defaultFocusLabel,
      defaultTaskCategory: raw.defaultTaskCategory as string,
      defaultTaskPriority: raw.defaultTaskPriority as TaskPriority,
      smartSortMode: raw.smartSortMode as SmartSortMode,
      quickWinMinutes: raw.quickWinMinutes as number,
      matrixImportantRule: raw.matrixImportantRule as MatrixImportantRule,
      matrixUrgentDays: raw.matrixUrgentDays as number,
      categories: cleanCategories,
      showFocusChart: raw.showFocusChart as boolean,
      showFocusTimer: raw.showFocusTimer as boolean,
      showScratchpad: raw.showScratchpad as boolean,
      showGoogleCard: raw.showGoogleCard as boolean,
      notificationsEnabled: raw.notificationsEnabled as boolean,
      defaultReminderOffset: raw.defaultReminderOffset as DefaultReminderOffset,
      morningReminderTime: raw.morningReminderTime as string,
      deadlineHeadsUpEnabled: raw.deadlineHeadsUpEnabled as boolean,
      notificationSoundEnabled: raw.notificationSoundEnabled as boolean,
      autoRaisePriorityEnabled: raw.autoRaisePriorityEnabled as boolean,
      autoRaiseHighDays: raw.autoRaiseHighDays as number,
      autoRaiseMediumDays: Math.max(
        raw.autoRaiseHighDays as number,
        raw.autoRaiseMediumDays as number
      ),
      defaultDurationEstimateMinutes: raw.defaultDurationEstimateMinutes as number,
      plannerDayStart,
      plannerDayEnd,
    },
  };
}

function validateStrictFocusSettings(raw: unknown): ValidationResult<FocusSettings> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'focusSettings must be an object' };
  const badKey = findDisallowedKey(raw, FOCUS_SETTINGS_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed focusSettings field "${badKey}"` };

  if (!isIntInRange(raw.pomodoroWorkMinutes, 1, 180)) {
    return { valid: false, reason: 'pomodoroWorkMinutes must be an integer 1–180' };
  }
  if (!isIntInRange(raw.pomodoroShortBreakMinutes, 1, 60)) {
    return { valid: false, reason: 'pomodoroShortBreakMinutes must be an integer 1–60' };
  }
  if (!isIntInRange(raw.pomodoroLongBreakMinutes, 1, 90)) {
    return { valid: false, reason: 'pomodoroLongBreakMinutes must be an integer 1–90' };
  }
  if (!isIntInRange(raw.pomodoroLongBreakInterval, 2, 12)) {
    return { valid: false, reason: 'pomodoroLongBreakInterval must be an integer 2–12' };
  }
  if (typeof raw.pomodoroAutoStartNext !== 'boolean') {
    return { valid: false, reason: 'pomodoroAutoStartNext must be a boolean' };
  }
  if (!isIntInRange(raw.customMinutes, 1, 240)) {
    return { valid: false, reason: 'customMinutes must be an integer 1–240' };
  }
  if (!isNumInRange(raw.chimeVolume, 0, 1)) {
    return { valid: false, reason: 'chimeVolume must be a number 0–1' };
  }
  if (!isIntInRange(raw.pomodoroCompletedInCycle, 0, 10_000)) {
    return { valid: false, reason: 'pomodoroCompletedInCycle must be an integer 0–10000' };
  }
  if (
    raw.activeSession !== undefined &&
    raw.activeSession !== null &&
    !isPlainObject(raw.activeSession)
  ) {
    return { valid: false, reason: 'activeSession must be null or an object' };
  }

  return {
    valid: true,
    value: {
      pomodoroWorkMinutes: raw.pomodoroWorkMinutes,
      pomodoroShortBreakMinutes: raw.pomodoroShortBreakMinutes,
      pomodoroLongBreakMinutes: raw.pomodoroLongBreakMinutes,
      pomodoroLongBreakInterval: raw.pomodoroLongBreakInterval,
      pomodoroAutoStartNext: raw.pomodoroAutoStartNext,
      customMinutes: raw.customMinutes,
      chimeVolume: Math.round(raw.chimeVolume * 100) / 100,
      pomodoroCompletedInCycle: raw.pomodoroCompletedInCycle,
      // Never restore an active running timer from backup
      activeSession: null,
    },
  };
}

function validateStrictFocusDailyGoal(raw: unknown): ValidationResult<number> {
  if (!isIntInRange(raw, 15, 600)) {
    return { valid: false, reason: 'focusDailyGoal must be an integer 15–600' };
  }
  return { valid: true, value: raw };
}

function validateStrictLifeProfile(raw: unknown): ValidationResult<LifeProfileSettings> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'lifeProfile must be an object' };
  const badKey = findDisallowedKey(raw, LIFE_PROFILE_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };
  if (!isValidDateKeyStrict(raw.birthDate)) {
    return { valid: false, reason: 'birthDate must be a valid YYYY-MM-DD date' };
  }
  if (!isIntInRange(raw.lifeExpectancy, 1, 150)) {
    return { valid: false, reason: 'lifeExpectancy must be an integer 1–150' };
  }
  return {
    valid: true,
    value: {
      birthDate: raw.birthDate,
      lifeExpectancy: raw.lifeExpectancy,
    },
  };
}

function validateStrictAreaSettings(raw: unknown): ValidationResult<AreaSettings> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'areaSettings must be an object' };
  const badKey = findDisallowedKey(raw, AREA_SETTINGS_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (!isIntInRange(raw.studyWeeklyGoalHours, 1, 80)) {
    return { valid: false, reason: 'studyWeeklyGoalHours must be an integer 1–80' };
  }
  if (!isPlainObject(raw.categoryAreaMap) || Object.keys(raw.categoryAreaMap).length > 50) {
    return { valid: false, reason: 'categoryAreaMap must be an object of up to 50 mappings' };
  }
  const categoryAreaMap: Record<string, LifeAreaId> = {};
  for (const [k, v] of Object.entries(raw.categoryAreaMap)) {
    if (!k.trim() || k.trim().length > 60) {
      return { valid: false, reason: 'categoryAreaMap keys must be 1–60 chars' };
    }
    if (typeof v !== 'string' || !VALID_AREA_SET.has(v)) {
      return { valid: false, reason: `Invalid LifeAreaId "${String(v)}" in categoryAreaMap` };
    }
    categoryAreaMap[k.trim()] = v as LifeAreaId;
  }
  if (!Array.isArray(raw.journalOpenedDates) || raw.journalOpenedDates.length > 120) {
    return { valid: false, reason: 'journalOpenedDates must be an array of up to 120 dates' };
  }
  for (const d of raw.journalOpenedDates) {
    if (!isValidDateKeyStrict(d)) {
      return { valid: false, reason: 'journalOpenedDates contains an invalid YYYY-MM-DD date' };
    }
  }

  return {
    valid: true,
    value: {
      studyWeeklyGoalHours: raw.studyWeeklyGoalHours,
      categoryAreaMap,
      journalOpenedDates: Array.from(new Set(raw.journalOpenedDates as string[])).sort(),
    },
  };
}

function validateStrictBodySettings(raw: unknown): ValidationResult<BodySettings> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'bodySettings must be an object' };
  const badKey = findDisallowedKey(raw, BODY_SETTINGS_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };
  if (!isIntInRange(raw.dailyStepsGoal, 1000, 100_000)) {
    return { valid: false, reason: 'dailyStepsGoal must be an integer 1000–100000' };
  }
  return {
    valid: true,
    value: {
      dailyStepsGoal: raw.dailyStepsGoal,
    },
  };
}

function validateStrictMoneySettings(raw: unknown): ValidationResult<MoneySettings> {
  if (!isPlainObject(raw)) return { valid: false, reason: 'moneySettings must be an object' };
  const badKey = findDisallowedKey(raw, MONEY_SETTINGS_KEYS);
  if (badKey) return { valid: false, reason: `Disallowed field "${badKey}"` };

  if (
    typeof raw.currencySymbol !== 'string' ||
    !raw.currencySymbol.trim() ||
    raw.currencySymbol.trim().length > 8
  ) {
    return { valid: false, reason: 'currencySymbol must be 1–8 chars' };
  }
  if (!Array.isArray(raw.categories) || raw.categories.length < 1 || raw.categories.length > 30) {
    return { valid: false, reason: 'categories must be an array of 1–30 items' };
  }
  const cleanCategories: string[] = [];
  for (const c of raw.categories) {
    if (typeof c !== 'string' || !c.trim() || c.trim().length > 60) {
      return { valid: false, reason: 'Money categories must be 1–60 char strings' };
    }
    cleanCategories.push(c.trim());
  }
  if (!isNumInRange(raw.monthlyOverallLimit, 0, 1_000_000_000)) {
    return { valid: false, reason: 'monthlyOverallLimit must be 0–1000000000' };
  }
  if (!isPlainObject(raw.categoryBudgets) || Object.keys(raw.categoryBudgets).length > 30) {
    return { valid: false, reason: 'categoryBudgets must be an object of up to 30 entries' };
  }
  const cleanBudgets: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw.categoryBudgets)) {
    if (!k.trim() || k.trim().length > 60) {
      return { valid: false, reason: 'Invalid category name in categoryBudgets' };
    }
    if (!isNumInRange(v, 0, 1_000_000_000)) {
      return { valid: false, reason: `Invalid budget limit for "${k}"` };
    }
    cleanBudgets[k.trim()] = roundMoney(v);
  }
  if (!isIntInRange(raw.coolingOffDays, 0, 365)) {
    return { valid: false, reason: 'coolingOffDays must be an integer 0–365' };
  }

  return {
    valid: true,
    value: {
      currencySymbol: raw.currencySymbol.trim(),
      categories: Array.from(new Set(cleanCategories)),
      monthlyOverallLimit: roundMoney(raw.monthlyOverallLimit),
      categoryBudgets: cleanBudgets,
      coolingOffDays: raw.coolingOffDays,
    },
  };
}

function validateArrayCollection<T extends { id: string }>(
  key: BackupArrayCollectionKey,
  label: string,
  rawList: unknown,
  existingItems: T[],
  validator: (item: unknown) => ValidationResult<T>
): { ok: true; preview: BackupCollectionPreview<T> } | { ok: false; error: string } {
  if (rawList === undefined) {
    return {
      ok: true,
      preview: {
        key,
        label,
        totalCount: 0,
        validCount: 0,
        newCount: 0,
        existingCount: 0,
        invalidCount: 0,
        invalidRecords: [],
        validItems: [],
        existingIds: [],
      },
    };
  }
  if (!Array.isArray(rawList)) {
    return { ok: false, error: `Field "${key}" must be an array.` };
  }
  if (rawList.length > MAX_BACKUP_RECORDS_PER_COLLECTION) {
    return {
      ok: false,
      error: `Collection "${label}" has ${rawList.length} records, exceeding the ${MAX_BACKUP_RECORDS_PER_COLLECTION.toLocaleString()} limit.`,
    };
  }

  const existingIdSet = new Set(existingItems.map((item) => item.id));
  const seenImportedIds = new Set<string>();
  const validItems: T[] = [];
  const invalidRecords: BackupInvalidRecord[] = [];
  const existingIds: string[] = [];
  let newCount = 0;
  let existingCount = 0;

  rawList.forEach((rawItem, index) => {
    const rawId =
      isPlainObject(rawItem) && typeof rawItem.id === 'string' ? rawItem.id : undefined;
    const res = validator(rawItem);
    if (!res.valid) {
      invalidRecords.push({ index, ...(rawId ? { id: rawId } : {}), reason: res.reason });
      return;
    }
    if (seenImportedIds.has(res.value.id)) {
      invalidRecords.push({
        index,
        id: res.value.id,
        reason: `Duplicate id "${res.value.id}" inside backup file`,
      });
      return;
    }
    seenImportedIds.add(res.value.id);
    validItems.push(res.value);
    if (existingIdSet.has(res.value.id)) {
      existingCount += 1;
      existingIds.push(res.value.id);
    } else {
      newCount += 1;
    }
  });

  return {
    ok: true,
    preview: {
      key,
      label,
      totalCount: rawList.length,
      validCount: validItems.length,
      newCount,
      existingCount,
      invalidCount: invalidRecords.length,
      invalidRecords,
      validItems,
      existingIds,
    },
  };
}

/**
 * Parses a backup JSON string, enforces schema version and size limits,
 * validates every record strictly using Cadence's rules, and produces a
 * detailed preview before any data is written.
 */
export function parseAndPreviewBackup(
  input: string | { text: string; byteSize?: number; fileName?: string },
  existingWorkspace: CadenceWorkspaceSnapshot,
  existingSingletons?: Partial<Record<BackupSingletonKey, boolean>>
): BackupParseResult {
  const rawText = typeof input === 'string' ? input : input.text;
  const fileName = typeof input === 'string' ? undefined : input.fileName;
  const declaredBytes =
    typeof input === 'string'
      ? new Blob([rawText]).size
      : input.byteSize ?? new Blob([rawText]).size;

  if (!rawText || !rawText.trim()) {
    return { ok: false, error: 'Backup file is empty.' };
  }
  if (declaredBytes > MAX_BACKUP_FILE_BYTES || rawText.length > MAX_BACKUP_FILE_BYTES) {
    return {
      ok: false,
      error: `Backup file exceeds the maximum allowed size of ${Math.round(
        MAX_BACKUP_FILE_BYTES / (1024 * 1024)
      )} MB.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Backup file is not valid JSON.' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Backup root must be a JSON object.' };
  }

  if (
    typeof parsed.schemaVersion !== 'number' ||
    !Number.isInteger(parsed.schemaVersion) ||
    !SUPPORTED_BACKUP_SCHEMA_VERSIONS.includes(parsed.schemaVersion)
  ) {
    return {
      ok: false,
      error: `Unsupported or missing schemaVersion (${String(
        parsed.schemaVersion ?? 'missing'
      )}). Expected schemaVersion ${SUPPORTED_BACKUP_SCHEMA_VERSIONS.join(' or ')}.`,
    };
  }

  if (!isValidIsoTimestamp(parsed.exportedAt, 64)) {
    return {
      ok: false,
      error: 'Backup file is missing a valid exportedAt timestamp.',
    };
  }

  const unknownRootKey = findDisallowedKey(parsed, ROOT_ALLOWED_KEYS, LEGACY_IGNORED_ROOT_KEYS);
  if (unknownRootKey) {
    return {
      ok: false,
      error: `Backup file contains an unsupported top-level key "${unknownRootKey}".`,
    };
  }

  // Validate singletons
  const singletons: BackupSingletonPreview[] = [];

  const checkSingleton = <T>(
    key: BackupSingletonKey,
    label: string,
    rawVal: unknown,
    existsInWorkspace: boolean,
    validator: (v: unknown) => ValidationResult<T>
  ) => {
    if (rawVal === undefined) {
      singletons.push({
        key,
        label,
        present: false,
        valid: false,
        existsInWorkspace,
      });
      return;
    }
    const res = validator(rawVal);
    if (!res.valid) {
      singletons.push({
        key,
        label,
        present: true,
        valid: false,
        existsInWorkspace,
        reason: res.reason,
      });
    } else {
      singletons.push({
        key,
        label,
        present: true,
        valid: true,
        existsInWorkspace,
        value: res.value,
      });
    }
  };

  checkSingleton(
    'settings',
    'App settings',
    parsed.settings,
    existingSingletons?.settings ?? true,
    validateStrictAppSettings
  );
  checkSingleton(
    'focusSettings',
    'Focus settings',
    parsed.focusSettings,
    existingSingletons?.focusSettings ?? true,
    validateStrictFocusSettings
  );
  checkSingleton(
    'focusDailyGoal',
    'Focus daily goal',
    parsed.focusDailyGoal,
    existingSingletons?.focusDailyGoal ?? true,
    validateStrictFocusDailyGoal
  );
  checkSingleton(
    'areaSettings',
    'Area settings',
    parsed.areaSettings,
    existingSingletons?.areaSettings ?? true,
    validateStrictAreaSettings
  );
  checkSingleton(
    'lifeProfile',
    'Life profile',
    parsed.lifeProfile,
    existingSingletons?.lifeProfile ?? true,
    validateStrictLifeProfile
  );
  checkSingleton(
    'bodySettings',
    'Body settings',
    parsed.bodySettings,
    existingSingletons?.bodySettings ?? true,
    validateStrictBodySettings
  );
  checkSingleton(
    'moneySettings',
    'Money settings',
    parsed.moneySettings,
    existingSingletons?.moneySettings ?? true,
    validateStrictMoneySettings
  );

  // Validate array collections (note: moneySavingsGoals before moneySavingsEntries)
  const collections: BackupCollectionPreview[] = [];

  const pushResult = <T extends { id: string }>(
    res: { ok: true; preview: BackupCollectionPreview<T> } | { ok: false; error: string }
  ): string | null => {
    if (!res.ok) return res.error;
    collections.push(res.preview);
    return null;
  };

  let err: string | null = null;
  err = pushResult(
    validateArrayCollection(
      'tasks',
      'Tasks',
      parsed.tasks,
      existingWorkspace.tasks,
      validateTaskRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'habits',
      'Habits',
      parsed.habits,
      existingWorkspace.habits,
      validateHabitRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'focusSessions',
      'Focus sessions',
      parsed.focusSessions,
      existingWorkspace.focusSessions,
      validateFocusSessionRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'moodRatings',
      'Mood ratings',
      parsed.moodRatings,
      existingWorkspace.moodRatings,
      validateMoodRatingRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'chapters',
      'Life chapters',
      parsed.chapters,
      existingWorkspace.chapters,
      validateChapterRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'countdowns',
      'Countdowns',
      parsed.countdowns,
      existingWorkspace.countdowns,
      validateCountdownRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'bodyLogs',
      'Body logs',
      parsed.bodyLogs,
      existingWorkspace.bodyLogs,
      validateBodyLogRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'journalDocs',
      'Journal docs',
      parsed.journalDocs,
      existingWorkspace.journalDocs,
      validateJournalDocRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'journalStats',
      'Journal stats',
      parsed.journalStats,
      existingWorkspace.journalStats,
      validateJournalStatRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'yearlyThemes',
      'Yearly themes',
      parsed.yearlyThemes,
      existingWorkspace.yearlyThemes,
      validateYearlyThemeRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'visionGoals',
      'Vision goals',
      parsed.visionGoals,
      existingWorkspace.visionGoals,
      validateVisionGoalRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'moneyTransactions',
      'Money transactions',
      parsed.moneyTransactions,
      existingWorkspace.moneyTransactions,
      validateMoneyTxRecord
    )
  );
  if (err) return { ok: false, error: err };

  const savingsGoalsRes = validateArrayCollection(
    'moneySavingsGoals',
    'Savings goals',
    parsed.moneySavingsGoals,
    existingWorkspace.moneySavingsGoals,
    validateMoneyGoalRecord
  );
  if (!savingsGoalsRes.ok) return { ok: false, error: savingsGoalsRes.error };
  collections.push(savingsGoalsRes.preview);

  const knownGoalIds = new Set<string>([
    ...existingWorkspace.moneySavingsGoals.map((g) => g.id),
    ...savingsGoalsRes.preview.validItems.map((g) => g.id),
  ]);

  err = pushResult(
    validateArrayCollection(
      'moneySavingsEntries',
      'Savings entries',
      parsed.moneySavingsEntries,
      existingWorkspace.moneySavingsEntries,
      (item) => validateMoneyEntryRecord(item, knownGoalIds)
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'moneyDues',
      'Money dues',
      parsed.moneyDues,
      existingWorkspace.moneyDues,
      validateMoneyDueRecord
    )
  );
  if (err) return { ok: false, error: err };

  err = pushResult(
    validateArrayCollection(
      'moneyWishlist',
      'Money wishlist',
      parsed.moneyWishlist,
      existingWorkspace.moneyWishlist,
      validateMoneyWishlistRecord
    )
  );
  if (err) return { ok: false, error: err };

  const totalParsed =
    collections.reduce((sum, c) => sum + c.totalCount, 0) +
    singletons.filter((s) => s.present).length;

  if (totalParsed > MAX_BACKUP_TOTAL_RECORDS) {
    return {
      ok: false,
      error: `Backup contains ${totalParsed.toLocaleString()} total records, exceeding the ${MAX_BACKUP_TOTAL_RECORDS.toLocaleString()} record safety limit.`,
    };
  }

  const validSingletons = singletons.filter((s) => s.valid);
  const totals = {
    parsed: totalParsed,
    valid: collections.reduce((sum, c) => sum + c.validCount, 0) + validSingletons.length,
    newRecords:
      collections.reduce((sum, c) => sum + c.newCount, 0) +
      validSingletons.filter((s) => !s.existsInWorkspace).length,
    existingRecords:
      collections.reduce((sum, c) => sum + c.existingCount, 0) +
      validSingletons.filter((s) => s.existsInWorkspace).length,
    invalidRecords:
      collections.reduce((sum, c) => sum + c.invalidCount, 0) +
      singletons.filter((s) => s.present && !s.valid).length,
  };

  return {
    ok: true,
    preview: {
      schemaVersion: parsed.schemaVersion,
      exportedAt: parsed.exportedAt,
      fileName,
      byteSize: declaredBytes,
      collections,
      singletons,
      totals,
      },
  };
}

function mergeById<T extends { id: string }>(
  existing: T[],
  incoming: T[],
  overwriteDuplicates: boolean
): {
  merged: T[];
  created: number;
  overwritten: number;
  keptExisting: number;
} {
  const existingMap = new Map<string, T>();
  for (const item of existing) {
    existingMap.set(item.id, item);
  }

  let created = 0;
  let overwritten = 0;
  let keptExisting = 0;

  for (const item of incoming) {
    if (existingMap.has(item.id)) {
      if (overwriteDuplicates) {
        existingMap.set(item.id, item);
        overwritten += 1;
      } else {
        keptExisting += 1;
      }
    } else {
      existingMap.set(item.id, item);
      created += 1;
    }
  }

  return {
    merged: Array.from(existingMap.values()),
    created,
    overwritten,
    keptExisting,
  };
}

/**
 * Pure helper that applies a validated BackupImportPreview onto an existing workspace snapshot,
 * preserving existing records on ID collision unless overwriteDuplicates is true.
 */
export function applyBackupMergeToWorkspace(
  existingWorkspace: CadenceWorkspaceSnapshot,
  preview: BackupImportPreview,
  overwriteDuplicates = false
): {
  nextWorkspace: CadenceWorkspaceSnapshot;
  summary: BackupImportSummary;
} {
  const nextWorkspace: CadenceWorkspaceSnapshot = {
    ...existingWorkspace,
  };
  const collectionSummaries: BackupCollectionSummaryItem[] = [];
  let createdCount = 0;
  let overwrittenCount = 0;
  let keptExistingCount = 0;
  let skippedInvalidCount = 0;

  for (const s of preview.singletons) {
    if (!s.present) continue;
    if (!s.valid || s.value === undefined) {
      skippedInvalidCount += 1;
      collectionSummaries.push({
        key: s.key,
        label: s.label,
        created: 0,
        overwritten: 0,
        keptExisting: 0,
        skippedInvalid: 1,
      });
      continue;
    }

    let created = 0;
    let overwritten = 0;
    let keptExisting = 0;
    if (!s.existsInWorkspace) {
      (nextWorkspace as unknown as Record<string, unknown>)[s.key] = s.value;
      created = 1;
    } else if (overwriteDuplicates) {
      (nextWorkspace as unknown as Record<string, unknown>)[s.key] = s.value;
      overwritten = 1;
    } else {
      keptExisting = 1;
    }

    createdCount += created;
    overwrittenCount += overwritten;
    keptExistingCount += keptExisting;
    collectionSummaries.push({
      key: s.key,
      label: s.label,
      created,
      overwritten,
      keptExisting,
      skippedInvalid: 0,
    });
  }

  for (const col of preview.collections) {
    const existingList = existingWorkspace[col.key] as Array<{ id: string }>;
    const res = mergeById(
      existingList,
      col.validItems as Array<{ id: string }>,
      overwriteDuplicates
    );
    (nextWorkspace as unknown as Record<string, unknown>)[col.key] = res.merged;
    createdCount += res.created;
    overwrittenCount += res.overwritten;
    keptExistingCount += res.keptExisting;
    skippedInvalidCount += col.invalidCount;
    if (col.totalCount > 0) {
      collectionSummaries.push({
        key: col.key,
        label: col.label,
        created: res.created,
        overwritten: res.overwritten,
        keptExisting: res.keptExisting,
        skippedInvalid: col.invalidCount,
      });
    }
  }

  return {
    nextWorkspace,
    summary: {
      overwriteDuplicates,
      createdCount,
      overwrittenCount,
      keptExistingCount,
      skippedInvalidCount,
      collections: collectionSummaries,
    },
  };
}

export function triggerBackupJsonDownload(serialized: string, filename: string): void {
  if (!serialized || typeof serialized !== 'string') {
    throw new Error('Generated backup payload is empty.');
  }
  if (
    typeof document === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    throw new Error('Browser file download is unavailable.');
  }
  const blob = new Blob([serialized], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  if (!url) {
    throw new Error('Could not create backup download URL.');
  }
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
}

export interface ExecuteSafeBackupImportOptions {
  overwriteDuplicates: boolean;
  getWorkspaceSnapshot: () => CadenceWorkspaceSnapshot;
  runImport: () => Promise<BackupImportSummary>;
  downloadBackupFile?: (serialized: string, filename: string) => void;
  onBackupDownloaded?: (exportedIso: string, filename: string) => void;
  onErrorToast: (message: string) => void;
  now?: () => Date;
}

export async function executeSafeBackupImport(
  options: ExecuteSafeBackupImportOptions
): Promise<BackupImportSummary> {
  let preImportBackupFilename: string | null = null;

  if (options.overwriteDuplicates) {
    try {
      const now = (options.now ?? (() => new Date()))();
      const filename = buildPreImportBackupFilename(now);
      const serialized = serializeWorkspaceBackup(options.getWorkspaceSnapshot(), now);
      (options.downloadBackupFile ?? triggerBackupJsonDownload)(serialized, filename);
      preImportBackupFilename = filename;
      options.onBackupDownloaded?.(now.toISOString(), filename);
    } catch (backupError) {
      console.error('Failed to generate pre-import backup:', backupError);
      const message =
        "Couldn't generate the pre-import backup file. Import stopped so your current data was not changed.";
      options.onErrorToast(message);
      throw new Error(message);
    }
  }

  try {
    return await options.runImport();
  } catch (importError) {
    if (preImportBackupFilename) {
      console.error('Overwrite backup import failed after pre-import backup:', importError);
      const message = `The import did not finish and may have left partial changes. Use your pre-import backup file (${preImportBackupFilename}) to restore your data.`;
      options.onErrorToast(message);
      throw new Error(message);
    }
    throw importError;
  }
}

export interface WorkspaceResetProgress {
  phase: 'backing-up' | 'collecting' | 'deleting' | 'finalizing';
  collectionName?: string;
  completedOps: number;
  totalOps: number;
  percent: number;
}

export interface ExecuteSafeWorkspaceResetOptions {
  getWorkspaceSnapshot: () => CadenceWorkspaceSnapshot;
  runReset: () => Promise<void>;
  downloadBackupFile?: (serialized: string, filename: string) => void;
  onBackupDownloaded?: (exportedIso: string, filename: string) => void;
  skipBackupDownload?: boolean;
  existingBackupFilename?: string | null;
  onErrorToast?: (message: string) => void;
  now?: () => Date;
}

export async function executeSafeWorkspaceReset(
  options: ExecuteSafeWorkspaceResetOptions
): Promise<{ backupFilename: string }> {
  let preResetBackupFilename =
    options.skipBackupDownload && options.existingBackupFilename
      ? options.existingBackupFilename
      : null;

  if (!preResetBackupFilename) {
    try {
      const now = (options.now ?? (() => new Date()))();
      const filename = buildPreResetBackupFilename(now);
      const serialized = serializeWorkspaceBackup(options.getWorkspaceSnapshot(), now);
      (options.downloadBackupFile ?? triggerBackupJsonDownload)(serialized, filename);
      preResetBackupFilename = filename;
      options.onBackupDownloaded?.(now.toISOString(), filename);
    } catch (backupError) {
      console.error('Failed to generate pre-reset backup:', backupError);
      const message =
        "Couldn't generate the pre-reset backup file. Reset stopped so your data was not changed.";
      options.onErrorToast?.(message);
      throw new Error(message);
    }
  }

  try {
    await options.runReset();
    return { backupFilename: preResetBackupFilename };
  } catch (resetError) {
    console.error('Workspace reset failed after pre-reset backup:', resetError);
    const message = 'Reset did not finish. Your backup was downloaded. Try again.';
    options.onErrorToast?.(message);
    throw new Error(message);
  }
}

export interface LocalWorkspaceResetDefaults {
  tasks: TaskItem[];
  habits: HabitItem[];
  focusSessions: FocusSession[];
  focusSettings: FocusSettings;
  focusDailyGoal: number;
  chapters: ChapterItem[];
  lifeProfile: LifeProfileSettings;
  areaSettings: AreaSettings;
  bodySettings: BodySettings;
  moneySettings: MoneySettings;
}

export function resetLocalWorkspaceStorage(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined,
  defaults: LocalWorkspaceResetDefaults
): void {
  if (!storage) return;
  try {
    storage.removeItem('cadence_life_chapter');
    storage.setItem('cadence_chapters_migrated', '1');
    storage.removeItem('cadence_fired_reminders');

    storage.setItem('cadence_tasks', JSON.stringify(defaults.tasks));
    storage.setItem('cadence_habits', JSON.stringify(defaults.habits));
    storage.setItem('cadence_focus_sessions', JSON.stringify(defaults.focusSessions));
    storage.setItem('cadence_focus_settings', JSON.stringify(defaults.focusSettings));
    storage.setItem('cadence_focus_daily_goal', JSON.stringify(defaults.focusDailyGoal));
    storage.setItem('cadence_chapters', JSON.stringify(defaults.chapters));
    storage.setItem('cadence_life_profile', JSON.stringify(defaults.lifeProfile));
    storage.setItem('cadence_mood_ratings', JSON.stringify([]));
    storage.setItem('cadence_area_settings', JSON.stringify(defaults.areaSettings));
    storage.setItem('cadence_countdowns', JSON.stringify([]));
    storage.setItem('cadence_body_logs', JSON.stringify([]));
    storage.setItem('cadence_body_settings', JSON.stringify(defaults.bodySettings));
    storage.setItem('cadence_journal_docs', JSON.stringify([]));
    storage.setItem('cadence_journal_stats', JSON.stringify([]));
    storage.setItem('cadence_yearly_themes', JSON.stringify([]));
    storage.setItem('cadence_vision_goals', JSON.stringify([]));
    storage.setItem('cadence_money_settings', JSON.stringify(defaults.moneySettings));
    storage.setItem('cadence_money_transactions', JSON.stringify([]));
    storage.setItem('cadence_money_savings_goals', JSON.stringify([]));
    storage.setItem('cadence_money_savings_entries', JSON.stringify([]));
    storage.setItem('cadence_money_dues', JSON.stringify([]));
    storage.setItem('cadence_money_wishlist', JSON.stringify([]));
    storage.setItem('cadence_planner_blocks', JSON.stringify([]));
    storage.setItem('cadence_planner_templates', JSON.stringify([]));
    storage.setItem('cadence_reminder_records', JSON.stringify([]));
  } catch {
    // Ignore storage quota errors
  }
}

/* ---------------- Last Backup Reminder Helpers ---------------- */

export function getLastBackupStorageKey(uid?: string | null): string {
  return uid ? `cadence_last_backup_at_${uid}` : 'cadence_last_backup_at_local';
}

export function readLastBackupAt(uid?: string | null): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getLastBackupStorageKey(uid));
    if (!raw || Number.isNaN(Date.parse(raw))) return null;
    return raw;
  } catch {
    return null;
  }
}

export function writeLastBackupAt(isoTimestamp: string, uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!Number.isNaN(Date.parse(isoTimestamp))) {
      window.localStorage.setItem(getLastBackupStorageKey(uid), isoTimestamp);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getBackupReminderStatus(
  lastBackupAt: string | null,
  now = new Date()
): BackupReminderStatus {
  if (!lastBackupAt) {
    return {
      lastBackupAt: null,
      daysAgo: null,
      isOverdue: false,
      label: 'Last backup: Never',
    };
  }
  const parsedMs = Date.parse(lastBackupAt);
  if (Number.isNaN(parsedMs)) {
    return {
      lastBackupAt: null,
      daysAgo: null,
      isOverdue: false,
      label: 'Last backup: Never',
    };
  }
  const elapsedMs = Math.max(0, now.getTime() - parsedMs);
  const daysAgo = Math.floor(elapsedMs / (24 * 60 * 60 * 1000));
  return {
    lastBackupAt,
    daysAgo,
    isOverdue: daysAgo > BACKUP_OVERDUE_DAYS,
    label: `Last backup: ${daysAgo} ${daysAgo === 1 ? 'day' : 'days'} ago`,
  };
}

export const BACKUP_DEFAULTS = {
  DEFAULT_APP_SETTINGS,
  DEFAULT_FOCUS_SETTINGS,
  DEFAULT_FOCUS_DAILY_GOAL,
  DEFAULT_AREA_SETTINGS,
  DEFAULT_BODY_SETTINGS,
  DEFAULT_LIFE_PROFILE,
  DEFAULT_MONEY_SETTINGS,
};
