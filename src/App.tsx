/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  getCurrentWeekDateKeys,
  getTodayKey,
  INITIAL_FOCUS_SESSIONS,
  INITIAL_HABITS,
  INITIAL_TASKS,
} from './data/initialData';
import { useLocalStorage } from './hooks/useLocalStorage';
import { clearAccessToken, googleSignIn, initAuth, logout } from './services/googleAuth';
import { fetchAndParseGoogleDocJournal, JournalFetchError } from './services/googleDocsJournal';
import {
  clearLegacyTaskAiFields,
  ensureUserRootProfile,
  fsAppSettings,
  fsAreaSettings,
  fsBodyLogs,
  fsBodySettings,
  fsChapters,
  fsCountdowns,
  fsFocus,
  fsFocusSettings,
  fsHabits,
  fsJournalDocs,
  fsJournalStats,
  fsLifeProfile,
  fsMoneyDues,
  fsMoneySavingsGoals,
  fsMoneySettings,
  fsMoneyTransactions,
  fsMoneyWishlist,
  fsMoodRatings,
  fsPlannerBlocks,
  fsPlannerTemplates,
  fsTasks,
  fsVisionGoals,
  fsYearlyThemes,
  importWorkspaceBackupToFirestore,
  markUserChaptersMigrated,
  resetUserWorkspaceInFirestore,
  sanitizeId,
  subscribeUserCollection,
  subscribeUserProfile,
  updateUserSidebarCollapsed,
} from './services/firestoreService';
import {
  applyBackupMergeToWorkspace,
  BackupImportPreview,
  BackupImportProgress,
  BackupImportSummary,
  BackupParseResult,
  buildBackupFilename,
  CadenceWorkspaceSnapshot,
  executeSafeBackupImport,
  executeSafeWorkspaceReset,
  MAX_BACKUP_FILE_BYTES,
  parseAndPreviewBackup,
  readLastBackupAt,
  resetLocalWorkspaceStorage,
  serializeWorkspaceBackup,
  triggerBackupJsonDownload,
  WorkspaceResetProgress,
  writeLastBackupAt,
} from './utils/backupUtils';
import {
  detectLocalUserDataForImport,
  LocalImportDetectionResult,
  markLocalImportCompleted,
  markLocalImportDismissed,
  shouldPromptLocalImport,
} from './utils/localImportPrompt';
import {
  attachPendingWriteFlushListeners,
  createDebouncedWriteQueue,
} from './utils/debouncedCloudWrites';
import {
  CADENCE_SETTINGS_STORAGE_KEY,
  extractDeviceLocalAppSettings,
  extractSyncedAppSettings,
  getCategoryOverflowNoticeMessage,
  hasSyncedAppSettingsKey,
  mergeSyncedAndLocalAppSettings,
  readSettingsOwnerUid,
  resolveSignedInAppSettings,
  SyncedAppSettings,
  writeSettingsOwnerUid,
} from './utils/appSettingsSync';
import { MAX_CATEGORIES } from './utils/categoryUtils';
import {
  buildGoogleDocUrl,
  extractGoogleDocId,
  JournalParseDiagnostics,
  validateJournalDocs,
  validateJournalStats,
} from './utils/journalDocUtils';
import {
  computeAreaPulses,
  findActiveChapter,
  findOverlappingChapter,
  normalizeMoodRating,
  sanitizeBodyLogEntry,
  validateAreaSettings,
  validateBodyLogs,
  validateBodySettings,
  validateChapters,
  validateCountdowns,
  validateLifeChapter,
  validateLifeProfile,
  validateMoodRatings,
} from './utils/lifeUtils';
import {
  getCoolingOffStatus,
  roundMoney,
  sanitizeMoneyLink,
  validateMoneyDues,
  validateMoneySavingsEntries,
  validateMoneySavingsGoals,
  validateMoneySettings,
  validateMoneyTransactions,
  validateMoneyWishlist,
  validateSavingsGoalEntry,
} from './utils/moneyUtils';
import {
  deriveVisionStatusFromMilestones,
  getNextVisionOrder,
  reorderVisionGoals,
  toggleVisionGoalStatusWithDate,
  validateVisionGoals,
  validateYearlyThemes,
} from './utils/visionUtils';
import {
  validatePlannerBlocks,
  validatePlannerTemplates,
} from './utils/plannerUtils';
import {
  computeAutoPriorityEscalations,
  computeCategoryDeletion,
  migrateTask,
  migrateTasks,
  performTaskToggle,
  validateAndMigrateFocusSessions,
  validateAndMigrateHabits,
  validateAndMigrateSettings,
} from './utils/taskUtils';
import {
  evaluateRemindersTick,
  FiredReminderStore,
  pruneFiredReminders,
  reconcileRemindersWithTasks,
  validateFiredReminderStore,
  validateReminderRecords,
} from './utils/reminderUtils';
import { playFocusChime, playReminderChime } from './utils/notificationSound';
import {
  DAILY_GOAL_STORAGE_KEY,
  DEFAULT_FOCUS_DAILY_GOAL,
  FOCUS_EXTEND_MINUTES,
  buildCompletedFocusSession,
  defaultLabelForPhase,
  evaluateGiveUp,
  formatFocusTabTitle,
  getPhaseDurationMinutes,
  resolveNextPomodoroPhase,
  validateFocusDailyGoal,
  validateFocusSettings,
} from './utils/focusUtils';
import {
  getStyleDefinition,
  resolveEffectiveColorMode,
  VALID_STYLES,
} from './styles/stylesConfig';
import {
  AppSettings,
  AppStyleId,
  AreaSettings,
  BodyLogEntry,
  BodySettings,
  CategoryItem,
  ChapterItem,
  CountdownIconId,
  CountdownItem,
  DashboardView,
  DEFAULT_APP_SETTINGS,
  DEFAULT_AREA_SETTINGS,
  DEFAULT_BODY_SETTINGS,
  DEFAULT_CATEGORIES,
  DEFAULT_CHAPTER_COLOR,
  DEFAULT_LIFE_CHAPTER,
  DEFAULT_LIFE_PROFILE,
  DEFAULT_MONEY_SETTINGS,
  DEFAULT_FOCUS_SETTINGS,
  ActiveFocusSession,
  FocusPhase,
  FocusSession,
  FocusSettings,
  FocusTimerMode,
  HabitItem,
  JournalDayStat,
  JournalDocConnection,
  JournalLiveEntry,
  LifeAreaId,
  LifeChapter,
  LifeProfileSettings,
  MoneyDueItem,
  MoneySavingsEntry,
  MoneySavingsEntryKind,
  MoneySavingsGoal,
  MoneySettings,
  MoneyTransaction,
  MoneyWishlistItem,
  MoodRatingRecord,
  PlannerBlock,
  PlannerTemplate,
  PlannerTemplateBlock,
  ReminderRecord,
  TaskItem,
  TaskPriority,
  VisionGoal,
  VisionHorizon,
  YearlyTheme,
} from './types/dashboard';
import { Sidebar } from './components/Sidebar';
import { Header, VIEW_LABELS } from './components/Header';
import { SkipLink } from './components/SkipLink';
import { HomeView } from './components/HomeView';
import { AreaDetailView } from './components/AreaDetailView';
import { BodyView } from './components/BodyView';
import {
  MoneyDueInput,
  MoneySavingsGoalInput,
  MoneyTransactionInput,
  MoneyView,
  MoneyWishlistInput,
} from './components/MoneyView';
import { JournalView } from './components/JournalView';
import { ChapterInput, LifeSubTab, LifeView } from './components/LifeView';
import { VisionGoalInput } from './components/VisionView';
import { StatsView } from './components/StatsView';
import { ReportsView } from './components/ReportsView';
import { TasksView } from './components/TasksView';
import { PlannerView } from './components/PlannerView';
import { FocusView, LastFocusOutcome } from './components/FocusView';
import { HabitsView } from './components/HabitsView';
import { BrowserNotificationStatus, SettingsView } from './components/SettingsView';
import { TaskModal } from './components/TaskModal';
import { QuickMultiAddModal } from './components/QuickMultiAddModal';
import { ReminderOverlay } from './components/ReminderOverlay';
import { OfflineBanner } from './components/OfflineBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CategoryManagerModal } from './components/ui/CategoryManagerModal';
import { LocalImportModal } from './components/LocalImportModal';
import { CelestialBackdrop } from './components/CelestialBackdrop';
import { Motion3DBackdrop } from './components/Motion3DBackdrop';
import { executeCloudWrite } from './utils/cloudWrite';
import {
  DEFAULT_TOAST_DURATION_MS,
  MAX_VISIBLE_TOASTS,
  ToastAction,
  ToastData,
  ToastVariant,
  ToastViewport,
} from './components/ui/Toast';

const CADENCE_FIRED_REMINDERS_KEY = 'cadence_fired_reminders';
const CADENCE_REMINDER_RECORDS_KEY = 'cadence_reminder_records';
const CADENCE_CHAPTERS_KEY = 'cadence_chapters';
const CADENCE_CHAPTERS_MIGRATED_KEY = 'cadence_chapters_migrated';
const CADENCE_SIDEBAR_COLLAPSED_KEY = 'cadence_sidebar_collapsed';
const JOURNAL_AUTO_SYNC_COOLDOWN_MS = 3 * 60 * 1000;
const BASE_DOCUMENT_TITLE = 'Cadence — Personal Dashboard';

function buildMigratedDropYearChapter(legacy: Partial<LifeChapter> | null | undefined): ChapterItem {
  const validated = validateLifeChapter(legacy ?? DEFAULT_LIFE_CHAPTER);
  const safeStart = validated.startDate || DEFAULT_LIFE_CHAPTER.startDate;
  const rawEnd = validated.endDate || DEFAULT_LIFE_CHAPTER.endDate;
  const safeEnd = rawEnd >= safeStart ? rawEnd : safeStart;
  return {
    id: 'drop_year',
    name: validated.name || DEFAULT_LIFE_CHAPTER.name,
    theme: validated.theme,
    startDate: safeStart,
    endDate: safeEnd,
    color: DEFAULT_CHAPTER_COLOR,
    goals: validated.goals,
  };
}

function getInitialLocalChapters(): ChapterItem[] {
  if (typeof window === 'undefined') return [buildMigratedDropYearChapter(null)];
  try {
    const migratedFlag = window.localStorage.getItem(CADENCE_CHAPTERS_MIGRATED_KEY);
    const existingRaw = window.localStorage.getItem(CADENCE_CHAPTERS_KEY);
    if (existingRaw !== null) {
      if (migratedFlag !== '1') {
        window.localStorage.setItem(CADENCE_CHAPTERS_MIGRATED_KEY, '1');
      }
      return validateChapters(JSON.parse(existingRaw));
    }
    if (migratedFlag === '1') {
      return [];
    }
    const legacyRaw = window.localStorage.getItem('cadence_life_chapter');
    const legacyParsed = legacyRaw ? (JSON.parse(legacyRaw) as Partial<LifeChapter>) : null;
    const migrated = [buildMigratedDropYearChapter(legacyParsed)];
    window.localStorage.setItem(CADENCE_CHAPTERS_MIGRATED_KEY, '1');
    window.localStorage.setItem(CADENCE_CHAPTERS_KEY, JSON.stringify(migrated));
    return migrated;
  } catch {
    return [buildMigratedDropYearChapter(null)];
  }
}

function readCachedUserSidebarCollapsed(uid: string): boolean | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.localStorage.getItem(`${CADENCE_SIDEBAR_COLLAPSED_KEY}_${uid}`);
    if (raw === '1') return true;
    if (raw === '0') return false;
    return undefined;
  } catch {
    return undefined;
  }
}

function writeCachedUserSidebarCollapsed(uid: string, collapsed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${CADENCE_SIDEBAR_COLLAPSED_KEY}_${uid}`, collapsed ? '1' : '0');
  } catch {
    // Ignore storage quota errors
  }
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 10);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

function getBrowserNotificationStatus(): BrowserNotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

function readFiredStoreSync(): FiredReminderStore {
  try {
    const raw = window.localStorage.getItem(CADENCE_FIRED_REMINDERS_KEY);
    if (!raw) return {};
    return validateFiredReminderStore(JSON.parse(raw));
  } catch {
    return {};
  }
}

function writeFiredStoreSync(store: FiredReminderStore): void {
  try {
    window.localStorage.setItem(CADENCE_FIRED_REMINDERS_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

const VALID_VIEWS = new Set<string>(Object.values(DashboardView));
const LEGACY_VIEWS = new Set<string>([
  'overview',
  'schedule',
  'notes',
  'workspace',
]);

const validateLocalSettingsPreserveOverflow = (raw: unknown): AppSettings =>
  validateAndMigrateSettings(raw, { preserveCategoryOverflow: true });

const REQUIRED_CLOUD_IMPORT_KEYS = [
  'profile',
  'appSettings',
  'tasks',
  'habits',
  'focusSessions',
  'chapters',
  'lifeProfiles',
  'moodRatings',
  'areaSettings',
  'countdowns',
  'bodyLogs',
  'bodySettings',
  'journalDocs',
  'journalStats',
  'yearlyThemes',
  'visionGoals',
  'moneySettings',
  'moneyTransactions',
  'moneySavingsGoals',
  'moneySavingsEntries',
  'moneyDues',
  'moneyWishlist',
] as const;

type CloudImportCollectionKey = (typeof REQUIRED_CLOUD_IMPORT_KEYS)[number];

export default function App() {
  const [storedSettings, setStoredSettings] = useLocalStorage<AppSettings>(
    CADENCE_SETTINGS_STORAGE_KEY,
    DEFAULT_APP_SETTINGS,
    validateLocalSettingsPreserveOverflow
  );
  const [settingsOwnerUid, setSettingsOwnerUid] = useState<string | null>(() =>
    readSettingsOwnerUid()
  );
  const [cloudAppSettings, setCloudAppSettings] = useState<
    Array<SyncedAppSettings & { id: string; ownerId?: string }>
  >([]);
  const [cloudAppSettingsLoaded, setCloudAppSettingsLoaded] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const isCloudSignedIn = Boolean(user && user.emailVerified);
  const uid = isCloudSignedIn && user ? user.uid : null;

  const cloudAppSettingsDoc = useMemo(() => {
    if (!uid) return undefined;
    const candidate = cloudAppSettings.find((s) => s.id === 'default') ?? cloudAppSettings[0];
    if (!candidate) return undefined;
    if (candidate.ownerId && candidate.ownerId !== uid) return undefined;
    return candidate;
  }, [uid, cloudAppSettings]);

  const resolvedAppSettings = useMemo(
    () =>
      resolveSignedInAppSettings({
        uid,
        localSettings: storedSettings,
        localOwnerUid: settingsOwnerUid,
        cloudDoc: cloudAppSettingsDoc,
        cloudLoaded: cloudAppSettingsLoaded,
      }),
    [uid, storedSettings, settingsOwnerUid, cloudAppSettingsDoc, cloudAppSettingsLoaded]
  );

  const appSettings = resolvedAppSettings.resolvedSettings;

  const [activeView, setActiveView] = useState<DashboardView>(() =>
    VALID_VIEWS.has(appSettings.defaultView) &&
    !LEGACY_VIEWS.has(appSettings.defaultView)
      ? appSettings.defaultView
      : DashboardView.Home
  );
  const [selectedArea, setSelectedArea] = useState<LifeAreaId | null>(null);
  const [selectedReportMonthKey, setSelectedReportMonthKey] = useState<string | null>(null);
  const [lifeSubTab, setLifeSubTab] = useState<LifeSubTab>('poster');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [focusPrefillLabel, setFocusPrefillLabel] = useState<string | null>(null);

  const handleSelectView = useCallback((view: DashboardView) => {
    setActiveView(view);
    setSelectedArea(null);
    if (view !== DashboardView.Focus) {
      setFocusPrefillLabel(null);
    }
  }, []);

  const handleOpenMonthlyReport = useCallback((monthKey: string) => {
    setSelectedReportMonthKey(monthKey);
    setSelectedArea(null);
    setActiveView(DashboardView.Reports);
  }, []);

  const handleOpenLifeChapters = useCallback(() => {
    setLifeSubTab('chapters');
    setActiveView(DashboardView.Life);
    setSelectedArea(null);
    window.setTimeout(() => {
      document.getElementById('life-chapters')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth((authUser, token) => {
      setUser(authUser);
      setAccessToken((prev) => {
        if (!prev && token) {
          lastJournalAutoSyncMsRef.current = 0;
        }
        return token;
      });
    });
    return () => unsubscribe();
  }, []);

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const activeStyleDef = useMemo(
    () => getStyleDefinition(appSettings.style),
    [appSettings.style]
  );

  const effectiveColorMode = useMemo(
    () => resolveEffectiveColorMode(appSettings.colorMode, activeStyleDef.supportedModes),
    [appSettings.colorMode, activeStyleDef.supportedModes]
  );

  const isDark =
    effectiveColorMode === 'dark' ||
    (effectiveColorMode === 'system' && systemPrefersDark);

  const [styleCrossFading, setStyleCrossFading] = useState(false);
  const prevStyleRef = useRef<AppStyleId>(appSettings.style);

  useEffect(() => {
    if (prevStyleRef.current === appSettings.style) return;
    prevStyleRef.current = appSettings.style;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (appSettings.reducedMotion || prefersReduced) {
      return;
    }

    const root = document.documentElement;
    root.classList.add('style-transitioning');
    setStyleCrossFading(true);
    const timer = window.setTimeout(() => {
      root.classList.remove('style-transitioning');
      setStyleCrossFading(false);
    }, 240);

    return () => {
      window.clearTimeout(timer);
      root.classList.remove('style-transitioning');
    };
  }, [appSettings.style, appSettings.reducedMotion]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (
      activeStyleDef.supportedModes.includes('light') &&
      activeStyleDef.supportedModes.includes('dark')
    ) {
      localStorage.setItem('cadence_theme', isDark ? 'dark' : 'light');
    }
    root.setAttribute('data-style', activeStyleDef.id);
    root.setAttribute('data-theme', appSettings.theme);
    root.setAttribute('data-density', appSettings.density);
    if (appSettings.highContrast) {
      root.classList.add('high-contrast');
    } else {
      root.classList.remove('high-contrast');
    }
    if (appSettings.reducedMotion) {
      root.classList.add('reduce-motion');
    } else {
      root.classList.remove('reduce-motion');
    }
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isDark ? '#0B0F17' : '#2563eb');
    }
  }, [
    isDark,
    activeStyleDef.id,
    activeStyleDef.supportedModes,
    appSettings.theme,
    appSettings.density,
    appSettings.highContrast,
    appSettings.reducedMotion,
  ]);

  // Local fallback state when signed out (with runtime validation & migration)
  const [localTasks, setLocalTasks] = useLocalStorage<TaskItem[]>(
    'cadence_tasks',
    INITIAL_TASKS,
    migrateTasks
  );
  const [localHabits, setLocalHabits] = useLocalStorage<HabitItem[]>(
    'cadence_habits',
    INITIAL_HABITS,
    validateAndMigrateHabits
  );
  const [localFocusSessions, setLocalFocusSessions] = useLocalStorage<FocusSession[]>(
    'cadence_focus_sessions',
    INITIAL_FOCUS_SESSIONS,
    validateAndMigrateFocusSessions
  );
  const [localFocusSettings, setLocalFocusSettings] = useLocalStorage<FocusSettings>(
    'cadence_focus_settings',
    DEFAULT_FOCUS_SETTINGS,
    validateFocusSettings
  );
  const [localFocusDailyGoal, setLocalFocusDailyGoal] = useLocalStorage<number>(
    DAILY_GOAL_STORAGE_KEY,
    DEFAULT_FOCUS_DAILY_GOAL,
    validateFocusDailyGoal
  );
  const [localSidebarCollapsed, setLocalSidebarCollapsed] = useLocalStorage<boolean>(
    CADENCE_SIDEBAR_COLLAPSED_KEY,
    false,
    (v) => Boolean(v)
  );
  const [localChapters, setLocalChapters] = useLocalStorage<ChapterItem[]>(
    CADENCE_CHAPTERS_KEY,
    getInitialLocalChapters(),
    validateChapters
  );
  const [localLifeProfile, setLocalLifeProfile] = useLocalStorage<LifeProfileSettings>(
    'cadence_life_profile',
    DEFAULT_LIFE_PROFILE,
    validateLifeProfile
  );
  const [localMoodRatings, setLocalMoodRatings] = useLocalStorage<MoodRatingRecord[]>(
    'cadence_mood_ratings',
    [],
    validateMoodRatings
  );
  const [localAreaSettings, setLocalAreaSettings] = useLocalStorage<AreaSettings>(
    'cadence_area_settings',
    DEFAULT_AREA_SETTINGS,
    validateAreaSettings
  );
  const [localCountdowns, setLocalCountdowns] = useLocalStorage<CountdownItem[]>(
    'cadence_countdowns',
    [],
    validateCountdowns
  );
  const [localBodyLogs, setLocalBodyLogs] = useLocalStorage<BodyLogEntry[]>(
    'cadence_body_logs',
    [],
    validateBodyLogs
  );
  const [localBodySettings, setLocalBodySettings] = useLocalStorage<BodySettings>(
    'cadence_body_settings',
    DEFAULT_BODY_SETTINGS,
    validateBodySettings
  );
  const [localJournalDocs, setLocalJournalDocs] = useLocalStorage<JournalDocConnection[]>(
    'cadence_journal_docs',
    [],
    validateJournalDocs
  );
  const [localJournalStats, setLocalJournalStats] = useLocalStorage<JournalDayStat[]>(
    'cadence_journal_stats',
    [],
    validateJournalStats
  );
  const [localYearlyThemes, setLocalYearlyThemes] = useLocalStorage<YearlyTheme[]>(
    'cadence_yearly_themes',
    [],
    validateYearlyThemes
  );
  const [localVisionGoals, setLocalVisionGoals] = useLocalStorage<VisionGoal[]>(
    'cadence_vision_goals',
    [],
    validateVisionGoals
  );
  const [localMoneySettings, setLocalMoneySettings] = useLocalStorage<MoneySettings>(
    'cadence_money_settings',
    DEFAULT_MONEY_SETTINGS,
    validateMoneySettings
  );
  const [localMoneyTransactions, setLocalMoneyTransactions] = useLocalStorage<MoneyTransaction[]>(
    'cadence_money_transactions',
    [],
    validateMoneyTransactions
  );
  const [localMoneySavingsGoals, setLocalMoneySavingsGoals] = useLocalStorage<MoneySavingsGoal[]>(
    'cadence_money_savings_goals',
    [],
    validateMoneySavingsGoals
  );
  const [localMoneySavingsEntries, setLocalMoneySavingsEntries] = useLocalStorage<
    MoneySavingsEntry[]
  >('cadence_money_savings_entries', [], validateMoneySavingsEntries);
  const [localMoneyDues, setLocalMoneyDues] = useLocalStorage<MoneyDueItem[]>(
    'cadence_money_dues',
    [],
    validateMoneyDues
  );
  const [localMoneyWishlist, setLocalMoneyWishlist] = useLocalStorage<MoneyWishlistItem[]>(
    'cadence_money_wishlist',
    [],
    validateMoneyWishlist
  );
  const [localPlannerBlocks, setLocalPlannerBlocks] = useLocalStorage<PlannerBlock[]>(
    'cadence_planner_blocks',
    [],
    validatePlannerBlocks
  );
  const [localPlannerTemplates, setLocalPlannerTemplates] = useLocalStorage<PlannerTemplate[]>(
    'cadence_planner_templates',
    [],
    validatePlannerTemplates
  );

  // Cloud Firestore state when signed in
  const [cloudTasks, setCloudTasks] = useState<TaskItem[]>([]);
  const [cloudHabits, setCloudHabits] = useState<HabitItem[]>([]);
  const [cloudFocusSessions, setCloudFocusSessions] = useState<FocusSession[]>([]);
  const [cloudFocusSettings, setCloudFocusSettings] = useState<Array<FocusSettings & { id: string }>>([]);
  const [cloudFocusSettingsLoaded, setCloudFocusSettingsLoaded] = useState(false);
  const [cloudSidebarCollapsed, setCloudSidebarCollapsed] = useState<boolean | undefined>(undefined);
  const [cloudProfileLoaded, setCloudProfileLoaded] = useState(false);
  const [cloudProfileExists, setCloudProfileExists] = useState(false);
  const [cloudChaptersMigrated, setCloudChaptersMigrated] = useState(false);
  const [cloudChapters, setCloudChapters] = useState<ChapterItem[]>([]);
  const [cloudChaptersLoaded, setCloudChaptersLoaded] = useState(false);
  const [cloudProfiles, setCloudProfiles] = useState<Array<LifeProfileSettings & { id: string }>>([]);
  const [cloudMoodRatings, setCloudMoodRatings] = useState<MoodRatingRecord[]>([]);
  const [cloudAreaSettings, setCloudAreaSettings] = useState<Array<AreaSettings & { id: string }>>([]);
  const [cloudAreaSettingsLoaded, setCloudAreaSettingsLoaded] = useState(false);
  const [cloudCountdowns, setCloudCountdowns] = useState<CountdownItem[]>([]);
  const [cloudBodyLogs, setCloudBodyLogs] = useState<BodyLogEntry[]>([]);
  const [cloudBodySettings, setCloudBodySettings] = useState<Array<BodySettings & { id: string }>>([]);
  const [cloudJournalDocs, setCloudJournalDocs] = useState<JournalDocConnection[]>([]);
  const [cloudJournalStats, setCloudJournalStats] = useState<JournalDayStat[]>([]);
  const [cloudYearlyThemes, setCloudYearlyThemes] = useState<YearlyTheme[]>([]);
  const [cloudVisionGoals, setCloudVisionGoals] = useState<VisionGoal[]>([]);
  const [cloudMoneySettings, setCloudMoneySettings] = useState<Array<MoneySettings & { id: string }>>([]);
  const [cloudMoneyTransactions, setCloudMoneyTransactions] = useState<MoneyTransaction[]>([]);
  const [cloudMoneySavingsGoals, setCloudMoneySavingsGoals] = useState<MoneySavingsGoal[]>([]);
  const [cloudMoneySavingsEntries, setCloudMoneySavingsEntries] = useState<MoneySavingsEntry[]>([]);
  const [cloudMoneyDues, setCloudMoneyDues] = useState<MoneyDueItem[]>([]);
  const [cloudMoneyWishlist, setCloudMoneyWishlist] = useState<MoneyWishlistItem[]>([]);
  const [cloudPlannerBlocks, setCloudPlannerBlocks] = useState<PlannerBlock[]>([]);
  const [cloudPlannerTemplates, setCloudPlannerTemplates] = useState<PlannerTemplate[]>([]);
  const [cloudReadyState, setCloudReadyState] = useState<{
    uid: string | null;
    loaded: Partial<Record<CloudImportCollectionKey, boolean>>;
  }>({ uid: null, loaded: {} });

  const preMirrorLocalSettingsRef = useRef<AppSettings | null>(null);
  const evaluatedLocalImportUidRef = useRef<string | null>(null);
  const [localImportDetection, setLocalImportDetection] =
    useState<LocalImportDetectionResult | null>(null);
  const [localImportModalOpen, setLocalImportModalOpen] = useState(false);
  const [localImportInProgress, setLocalImportInProgress] = useState(false);
  const [localImportProgress, setLocalImportProgress] =
    useState<BackupImportProgress | null>(null);
  const [localImportError, setLocalImportError] = useState<string | null>(null);

  // Live Google Docs journal state (memory-only; entry text is never persisted)
  const [journalLiveEntries, setJournalLiveEntries] = useState<Record<string, JournalLiveEntry>>({});
  const [journalMonthTabIdsByYear, setJournalMonthTabIdsByYear] = useState<
    Record<number, Record<number, string>>
  >({});
  const [journalDiagnosticsByYear, setJournalDiagnosticsByYear] = useState<
    Record<number, JournalParseDiagnostics>
  >({});
  const [journalRefreshing, setJournalRefreshing] = useState(false);
  const [journalSyncError, setJournalSyncError] = useState<JournalFetchError | null>(null);
  const [journalLastRefreshedAt, setJournalLastRefreshedAt] = useState<string | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => readLastBackupAt(null));

  useEffect(() => {
    setLastBackupAt(readLastBackupAt(uid));
  }, [uid]);

  const debouncedWritesRef = useRef<ReturnType<typeof createDebouncedWriteQueue> | null>(null);
  if (!debouncedWritesRef.current) {
    debouncedWritesRef.current = createDebouncedWriteQueue();
  }
  const flushPendingWrites = useCallback(() => {
    return debouncedWritesRef.current?.flush() ?? 0;
  }, []);

  useEffect(() => {
    const detachListeners = attachPendingWriteFlushListeners(flushPendingWrites);
    return () => {
      detachListeners();
      flushPendingWrites();
    };
  }, [flushPendingWrites]);

  useEffect(() => {
    flushPendingWrites();
  }, [activeView, selectedArea, lifeSubTab, flushPendingWrites]);

  const chaptersMigratedUidRef = useRef<string | null>(null);
  const lastJournalAutoSyncMsRef = useRef<number>(0);
  const journalRefreshingRef = useRef<boolean>(false);

  const [appToasts, setAppToasts] = useState<ToastData[]>([]);

  const showToast = useCallback(
    (input: {
      message: string;
      variant?: ToastVariant;
      action?: ToastAction;
      durationMs?: number;
      dedupeKey?: string;
    }): string => {
      const now = Date.now();
      const id = makeId('toast');
      setAppToasts((prev) => {
        if (input.dedupeKey) {
          const existingIdx = prev.findIndex((t) => t.dedupeKey === input.dedupeKey);
          if (existingIdx !== -1) {
            const updated = [...prev];
            updated[existingIdx] = {
              ...updated[existingIdx],
              message: input.message,
              variant: input.variant ?? updated[existingIdx].variant,
              action: input.action,
              durationMs: input.durationMs ?? updated[existingIdx].durationMs,
              updatedAt: now,
            };
            return updated;
          }
        }
        const nextItem: ToastData = {
          id,
          message: input.message,
          variant: input.variant ?? 'default',
          action: input.action,
          durationMs: input.durationMs ?? DEFAULT_TOAST_DURATION_MS,
          dedupeKey: input.dedupeKey,
          updatedAt: now,
        };
        return [...prev, nextItem].slice(-MAX_VISIBLE_TOASTS);
      });
      return id;
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setAppToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const runCloudWrite = useCallback(
    (operation: () => Promise<unknown>, itemLabel?: string): Promise<boolean> =>
      executeCloudWrite(operation, {
        itemLabel,
        onErrorToast: (message, dedupeKey) => {
          showToast({
            message,
            variant: 'error',
            dedupeKey,
            durationMs: DEFAULT_TOAST_DURATION_MS,
          });
        },
      }),
    [showToast]
  );

  const categoryOverflowNotifiedRef = useRef(false);

  useEffect(() => {
    if (categoryOverflowNotifiedRef.current) return;
    categoryOverflowNotifiedRef.current = true;
    const notice = getCategoryOverflowNoticeMessage(storedSettings.categories.length);
    if (notice) {
      showToast({
        message: notice,
        variant: 'default',
        dedupeKey: 'category-overflow-limit',
        durationMs: 8000,
      });
    }
  }, [storedSettings.categories.length, showToast]);

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    const syncedPatch = hasSyncedAppSettingsKey(patch);
    const nextMerged = validateAndMigrateSettings(
      {
        ...appSettings,
        ...patch,
      },
      { preserveCategoryOverflow: true }
    );
    setStoredSettings(nextMerged);
    if (uid && syncedPatch) {
      const targetUid = uid;
      const nextSynced = extractSyncedAppSettings(nextMerged);
      setCloudAppSettings([{ ...nextSynced, ownerId: targetUid, id: 'default' }]);
      setSettingsOwnerUid(targetUid);
      writeSettingsOwnerUid(targetUid);
      debouncedWritesRef.current?.schedule('appSettings', 450, () => {
        void runCloudWrite(
          () => fsAppSettings.saveDefault(targetUid, nextSynced),
          'app settings'
        );
      });
    } else if (!uid && syncedPatch) {
      setSettingsOwnerUid(null);
      writeSettingsOwnerUid(null);
    }
  };

  const handleResetSettings = () => {
    debouncedWritesRef.current?.cancelKey('appSettings');
    setStoredSettings(DEFAULT_APP_SETTINGS);
    if (uid) {
      const syncedDefaults = extractSyncedAppSettings(DEFAULT_APP_SETTINGS);
      setCloudAppSettings([{ ...syncedDefaults, ownerId: uid, id: 'default' }]);
      setSettingsOwnerUid(uid);
      writeSettingsOwnerUid(uid);
      void runCloudWrite(
        () => fsAppSettings.saveDefault(uid, syncedDefaults),
        'app settings'
      );
    } else {
      setSettingsOwnerUid(null);
      writeSettingsOwnerUid(null);
    }
  };

  useEffect(() => {
    if (!uid || !user) {
      setCloudAppSettings([]);
      setCloudAppSettingsLoaded(false);
      setCloudTasks([]);
      setCloudHabits([]);
      setCloudFocusSessions([]);
      setCloudFocusSettings([]);
      setCloudFocusSettingsLoaded(false);
      setCloudSidebarCollapsed(undefined);
      setCloudProfileLoaded(false);
      setCloudProfileExists(false);
      setCloudChaptersMigrated(false);
      setCloudChapters([]);
      setCloudChaptersLoaded(false);
      setCloudProfiles([]);
      setCloudMoodRatings([]);
      setCloudAreaSettings([]);
      setCloudAreaSettingsLoaded(false);
      setCloudCountdowns([]);
      setCloudBodyLogs([]);
      setCloudBodySettings([]);
      setCloudJournalDocs([]);
      setCloudJournalStats([]);
      setCloudYearlyThemes([]);
      setCloudVisionGoals([]);
      setCloudMoneySettings([]);
      setCloudMoneyTransactions([]);
      setCloudMoneySavingsGoals([]);
      setCloudMoneySavingsEntries([]);
      setCloudMoneyDues([]);
      setCloudMoneyWishlist([]);
      setCloudPlannerBlocks([]);
      setCloudPlannerTemplates([]);
      setJournalLiveEntries({});
      setJournalMonthTabIdsByYear({});
      setJournalDiagnosticsByYear({});
      setJournalSyncError(null);
      setJournalLastRefreshedAt(null);
      lastJournalAutoSyncMsRef.current = 0;
      chaptersMigratedUidRef.current = null;
      setCloudReadyState({ uid: null, loaded: {} });
      return;
    }

    setCloudAppSettings([]);
    setCloudAppSettingsLoaded(false);
    setCloudProfileLoaded(false);
    setCloudProfileExists(false);
    setCloudChaptersMigrated(false);
    setCloudChaptersLoaded(false);
    setCloudAreaSettingsLoaded(false);
    setCloudFocusSettingsLoaded(false);
    setCloudReadyState({ uid, loaded: {} });
    setJournalLiveEntries({});
    setJournalMonthTabIdsByYear({});
    setJournalDiagnosticsByYear({});
    setJournalSyncError(null);
    setJournalLastRefreshedAt(null);
    lastJournalAutoSyncMsRef.current = 0;
    setCloudSidebarCollapsed(readCachedUserSidebarCollapsed(uid));

    const markCloudLoaded = (key: CloudImportCollectionKey) => {
      setCloudReadyState((prev) => {
        if (prev.uid === uid && prev.loaded[key]) return prev;
        const base = prev.uid === uid ? prev.loaded : {};
        return { uid, loaded: { ...base, [key]: true } };
      });
    };

    const unsubs: Array<() => void> = [
      subscribeUserProfile(
        uid,
        ({ sidebarCollapsed, chaptersMigrated, profileExists }) => {
          setCloudProfileLoaded(true);
          setCloudProfileExists(profileExists);
          setCloudChaptersMigrated(Boolean(chaptersMigrated));
          if (typeof sidebarCollapsed === 'boolean') {
            setCloudSidebarCollapsed(sidebarCollapsed);
            writeCachedUserSidebarCollapsed(uid, sidebarCollapsed);
          }
          markCloudLoaded('profile');
        }
      ),
      subscribeUserCollection<TaskItem>(uid, 'tasks', (items) => {
        setCloudTasks(items);
        markCloudLoaded('tasks');
      }),
      subscribeUserCollection<HabitItem>(uid, 'habits', (items) => {
        setCloudHabits(items);
        markCloudLoaded('habits');
      }),
      subscribeUserCollection<FocusSession>(uid, 'focusSessions', (items) => {
        setCloudFocusSessions(items);
        markCloudLoaded('focusSessions');
      }),
      subscribeUserCollection<FocusSettings & { id: string }>(
        uid,
        'focusSettings',
        (items) => {
          setCloudFocusSettings(items);
          setCloudFocusSettingsLoaded(true);
        }
      ),
      subscribeUserCollection<SyncedAppSettings & { id: string; ownerId?: string }>(
        uid,
        'appSettings',
        (items) => {
          setCloudAppSettings(items.map((item) => ({ ...item, ownerId: item.ownerId ?? uid })));
          setCloudAppSettingsLoaded(true);
          markCloudLoaded('appSettings');
        }
      ),
      subscribeUserCollection<ChapterItem>(uid, 'chapters', (items) => {
        setCloudChapters(items);
        setCloudChaptersLoaded(true);
        markCloudLoaded('chapters');
      }),
      subscribeUserCollection<LifeProfileSettings & { id: string }>(
        uid,
        'lifeProfiles',
        (items) => {
          setCloudProfiles(items);
          markCloudLoaded('lifeProfiles');
        }
      ),
      subscribeUserCollection<MoodRatingRecord>(uid, 'moodRatings', (items) => {
        setCloudMoodRatings(items);
        markCloudLoaded('moodRatings');
      }),
      subscribeUserCollection<AreaSettings & { id: string }>(uid, 'areaSettings', (items) => {
        setCloudAreaSettings(items);
        setCloudAreaSettingsLoaded(true);
        markCloudLoaded('areaSettings');
      }),
      subscribeUserCollection<CountdownItem>(uid, 'countdowns', (items) => {
        setCloudCountdowns(items);
        markCloudLoaded('countdowns');
      }),
      subscribeUserCollection<BodyLogEntry>(uid, 'bodyLogs', (items) => {
        setCloudBodyLogs(items);
        markCloudLoaded('bodyLogs');
      }),
      subscribeUserCollection<BodySettings & { id: string }>(
        uid,
        'bodySettings',
        (items) => {
          setCloudBodySettings(items);
          markCloudLoaded('bodySettings');
        }
      ),
      subscribeUserCollection<JournalDocConnection>(uid, 'journalDocs', (items) => {
        setCloudJournalDocs(items);
        markCloudLoaded('journalDocs');
      }),
      subscribeUserCollection<JournalDayStat>(uid, 'journalStats', (items) => {
        setCloudJournalStats(items);
        markCloudLoaded('journalStats');
      }),
      subscribeUserCollection<YearlyTheme>(uid, 'yearlyThemes', (items) => {
        setCloudYearlyThemes(items);
        markCloudLoaded('yearlyThemes');
      }),
      subscribeUserCollection<VisionGoal>(uid, 'visionGoals', (items) => {
        setCloudVisionGoals(items);
        markCloudLoaded('visionGoals');
      }),
      subscribeUserCollection<MoneySettings & { id: string }>(
        uid,
        'moneySettings',
        (items) => {
          setCloudMoneySettings(items);
          markCloudLoaded('moneySettings');
        }
      ),
      subscribeUserCollection<MoneyTransaction>(uid, 'moneyTransactions', (items) => {
        setCloudMoneyTransactions(items);
        markCloudLoaded('moneyTransactions');
      }),
      subscribeUserCollection<MoneySavingsGoal>(uid, 'moneySavingsGoals', (items) => {
        setCloudMoneySavingsGoals(items);
        markCloudLoaded('moneySavingsGoals');
      }),
      subscribeUserCollection<MoneySavingsEntry>(uid, 'moneySavingsEntries', (items) => {
        setCloudMoneySavingsEntries(items);
        markCloudLoaded('moneySavingsEntries');
      }),
      subscribeUserCollection<MoneyDueItem>(uid, 'moneyDues', (items) => {
        setCloudMoneyDues(items);
        markCloudLoaded('moneyDues');
      }),
      subscribeUserCollection<MoneyWishlistItem>(uid, 'moneyWishlist', (items) => {
        setCloudMoneyWishlist(items);
        markCloudLoaded('moneyWishlist');
      }),
      subscribeUserCollection<PlannerBlock>(uid, 'plannerBlocks', setCloudPlannerBlocks),
      subscribeUserCollection<PlannerTemplate>(uid, 'plannerTemplates', setCloudPlannerTemplates),
    ];

    void ensureUserRootProfile(user).catch((err) => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        setAuthError(err instanceof Error ? err.message : 'Unable to connect to Firestore.');
      }
    });

    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [uid, user]);

  const seededAppSettingsUidRef = useRef<string | null>(null);

  // First-time cloud seed for users/{uid}/appSettings/default
  useEffect(() => {
    if (!uid || !user) {
      seededAppSettingsUidRef.current = null;
      return;
    }
    if (!cloudAppSettingsLoaded || !resolvedAppSettings.shouldSeedCloud) {
      return;
    }
    if (seededAppSettingsUidRef.current === uid) {
      return;
    }
    seededAppSettingsUidRef.current = uid;
    const payload = resolvedAppSettings.seedPayload;
    setCloudAppSettings([{ ...payload, ownerId: uid, id: 'default' }]);
    setSettingsOwnerUid(uid);
    writeSettingsOwnerUid(uid);
    void runCloudWrite(() => fsAppSettings.saveDefault(uid, payload), 'app settings');
  }, [
    uid,
    user,
    cloudAppSettingsLoaded,
    resolvedAppSettings.shouldSeedCloud,
    resolvedAppSettings.seedPayload,
    runCloudWrite,
  ]);

  // Mirror signed-in resolved settings (cloud synced + device-local) to localStorage for instant offline reload
  useEffect(() => {
    if (!uid || !cloudAppSettingsLoaded || !cloudAppSettingsDoc) return;
    const nextJson = JSON.stringify(appSettings);
    const currentJson = JSON.stringify(
      validateAndMigrateSettings(storedSettings, { preserveCategoryOverflow: true })
    );
    if (nextJson !== currentJson) {
      setStoredSettings(appSettings);
    }
    if (settingsOwnerUid !== uid) {
      setSettingsOwnerUid(uid);
      writeSettingsOwnerUid(uid);
    }
  }, [
    uid,
    cloudAppSettingsLoaded,
    cloudAppSettingsDoc,
    appSettings,
    storedSettings,
    setStoredSettings,
    settingsOwnerUid,
  ]);

  // One-time cloud migration from legacy lifeChapters/active into multi-chapter collection
  useEffect(() => {
    if (!uid || !cloudProfileLoaded || !cloudProfileExists || !cloudChaptersLoaded) {
      return;
    }
    if (cloudChaptersMigrated || chaptersMigratedUidRef.current === uid) {
      return;
    }
    chaptersMigratedUidRef.current = uid;
    void (async () => {
      try {
        if (cloudChapters.length === 0) {
          const legacy = await fsChapters.getLegacyActive(uid);
          const migrated = buildMigratedDropYearChapter(legacy);
          await fsChapters.create(uid, migrated);
        }
        await markUserChaptersMigrated(uid);
      } catch {
        chaptersMigratedUidRef.current = null;
      }
    })();
  }, [
    uid,
    cloudProfileLoaded,
    cloudProfileExists,
    cloudChaptersLoaded,
    cloudChaptersMigrated,
    cloudChapters.length,
  ]);

  const migratedCloudIdsRef = useRef<Set<string>>(new Set());

  // Clean up any legacy AI fields ('prioritySource: "ai"', 'durationSource') in Firestore & localStorage
  useEffect(() => {
    if (!uid) {
      migratedCloudIdsRef.current.clear();
      return;
    }
    for (const raw of cloudTasks) {
      if (migratedCloudIdsRef.current.has(raw.id)) continue;
      const legacy = raw as unknown as Record<string, unknown>;
      if ('durationSource' in legacy || legacy.prioritySource === 'ai') {
        migratedCloudIdsRef.current.add(raw.id);
        void clearLegacyTaskAiFields(uid, raw.id).catch((err) => {
          console.error('Failed to clear legacy task AI fields in Firestore:', err);
        });
      }
    }
  }, [uid, cloudTasks]);

  useEffect(() => {
    const hasLegacy = localTasks.some((t) => {
      const legacy = t as unknown as Record<string, unknown>;
      return 'durationSource' in legacy || legacy.prioritySource === 'ai' || 'notes' in legacy;
    });
    if (hasLegacy) {
      setLocalTasks((prev) => migrateTasks(prev));
    }
  }, [localTasks, setLocalTasks]);

  // Active workspace datasets (with task & collection schema validation applied)
  const rawTasks = uid ? cloudTasks : localTasks;
  const tasks = useMemo(() => migrateTasks(rawTasks), [rawTasks]);
  const plannerBlocks = useMemo(
    () => validatePlannerBlocks(uid ? cloudPlannerBlocks : localPlannerBlocks),
    [uid, cloudPlannerBlocks, localPlannerBlocks]
  );
  const plannerTemplates = useMemo(
    () => validatePlannerTemplates(uid ? cloudPlannerTemplates : localPlannerTemplates),
    [uid, cloudPlannerTemplates, localPlannerTemplates]
  );
  const habits = useMemo(
    () => validateAndMigrateHabits(uid ? cloudHabits : localHabits),
    [uid, cloudHabits, localHabits]
  );
  const focusSessions = useMemo(
    () => validateAndMigrateFocusSessions(uid ? cloudFocusSessions : localFocusSessions),
    [uid, cloudFocusSessions, localFocusSessions]
  );
  const focusSettings = useMemo(() => {
    if (uid && cloudFocusSettingsLoaded) {
      const cloudDoc =
        cloudFocusSettings.find((f) => f.id === 'default') ?? cloudFocusSettings[0];
      return cloudDoc ? validateFocusSettings(cloudDoc) : validateFocusSettings(localFocusSettings);
    }
    return validateFocusSettings(localFocusSettings);
  }, [uid, cloudFocusSettingsLoaded, cloudFocusSettings, localFocusSettings]);
  const sidebarCollapsed = uid ? Boolean(cloudSidebarCollapsed) : localSidebarCollapsed;

  const [todayKey, setTodayKey] = useState<string>(() => getTodayKey());
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getTodayKey();
      setTodayKey((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const chapters = useMemo(
    () => validateChapters(uid ? cloudChapters : localChapters),
    [uid, cloudChapters, localChapters]
  );

  const activeChapter = useMemo(
    () => findActiveChapter(chapters, todayKey),
    [chapters, todayKey]
  );

  const lifeProfile = useMemo(() => {
    if (uid) {
      const cloudDoc = cloudProfiles.find((p) => p.id === 'default') ?? cloudProfiles[0];
      return cloudDoc ? validateLifeProfile(cloudDoc) : DEFAULT_LIFE_PROFILE;
    }
    return validateLifeProfile(localLifeProfile);
  }, [uid, cloudProfiles, localLifeProfile]);

  const moodRatings = useMemo(
    () => validateMoodRatings(uid ? cloudMoodRatings : localMoodRatings),
    [uid, cloudMoodRatings, localMoodRatings]
  );

  const areaSettings = useMemo(() => {
    if (uid) {
      const cloudDoc = cloudAreaSettings.find((a) => a.id === 'default') ?? cloudAreaSettings[0];
      return cloudDoc ? validateAreaSettings(cloudDoc) : DEFAULT_AREA_SETTINGS;
    }
    return validateAreaSettings(localAreaSettings);
  }, [uid, cloudAreaSettings, localAreaSettings]);

  const countdowns = useMemo(
    () => validateCountdowns(uid ? cloudCountdowns : localCountdowns),
    [uid, cloudCountdowns, localCountdowns]
  );

  const bodyLogs = useMemo(
    () => validateBodyLogs(uid ? cloudBodyLogs : localBodyLogs),
    [uid, cloudBodyLogs, localBodyLogs]
  );

  const bodySettings = useMemo(() => {
    if (uid) {
      const cloudDoc =
        cloudBodySettings.find((b) => b.id === 'default') ?? cloudBodySettings[0];
      return cloudDoc ? validateBodySettings(cloudDoc) : DEFAULT_BODY_SETTINGS;
    }
    return validateBodySettings(localBodySettings);
  }, [uid, cloudBodySettings, localBodySettings]);

  const journalDocs = useMemo(
    () => validateJournalDocs(uid ? cloudJournalDocs : localJournalDocs),
    [uid, cloudJournalDocs, localJournalDocs]
  );

  const journalStats = useMemo(
    () => validateJournalStats(uid ? cloudJournalStats : localJournalStats),
    [uid, cloudJournalStats, localJournalStats]
  );

  const yearlyThemes = useMemo(
    () => validateYearlyThemes(uid ? cloudYearlyThemes : localYearlyThemes),
    [uid, cloudYearlyThemes, localYearlyThemes]
  );

  const visionGoals = useMemo(
    () => validateVisionGoals(uid ? cloudVisionGoals : localVisionGoals),
    [uid, cloudVisionGoals, localVisionGoals]
  );

  const moneySettings = useMemo(() => {
    if (uid) {
      const cloudDoc =
        cloudMoneySettings.find((m) => m.id === 'default') ?? cloudMoneySettings[0];
      return cloudDoc ? validateMoneySettings(cloudDoc) : DEFAULT_MONEY_SETTINGS;
    }
    return validateMoneySettings(localMoneySettings);
  }, [uid, cloudMoneySettings, localMoneySettings]);

  const moneyTransactions = useMemo(
    () => validateMoneyTransactions(uid ? cloudMoneyTransactions : localMoneyTransactions),
    [uid, cloudMoneyTransactions, localMoneyTransactions]
  );

  const moneySavingsGoals = useMemo(
    () => validateMoneySavingsGoals(uid ? cloudMoneySavingsGoals : localMoneySavingsGoals),
    [uid, cloudMoneySavingsGoals, localMoneySavingsGoals]
  );

  const moneySavingsEntries = useMemo(
    () => validateMoneySavingsEntries(uid ? cloudMoneySavingsEntries : localMoneySavingsEntries),
    [uid, cloudMoneySavingsEntries, localMoneySavingsEntries]
  );

  const moneyDues = useMemo(
    () => validateMoneyDues(uid ? cloudMoneyDues : localMoneyDues),
    [uid, cloudMoneyDues, localMoneyDues]
  );

  const moneyWishlist = useMemo(
    () => validateMoneyWishlist(uid ? cloudMoneyWishlist : localMoneyWishlist),
    [uid, cloudMoneyWishlist, localMoneyWishlist]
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
      }),
    [tasks, habits, focusSessions, moodRatings, areaSettings, bodyLogs, journalStats]
  );

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [multiAddOpen, setMultiAddOpen] = useState(false);
  const [multiAddInitialText, setMultiAddInitialText] = useState('');

  // Auto-raise priority as deadline approaches (opt-in, rule-based, non-destructive)
  const autoUpdatingRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!appSettings.autoRaisePriorityEnabled) {
      autoUpdatingRef.current.clear();
      return;
    }
    const { tasks: escalated, changes } = computeAutoPriorityEscalations(
      tasks,
      appSettings,
      getTodayKey()
    );
    if (changes.length === 0) return;

    if (uid) {
      for (const ch of changes) {
        const lockKey = `${ch.taskId}:${ch.newPriority}`;
        if (autoUpdatingRef.current.has(lockKey)) continue;
        const updatedTask = escalated.find((t) => t.id === ch.taskId);
        if (!updatedTask) continue;
        autoUpdatingRef.current.add(lockKey);
        void runCloudWrite(
          () =>
            fsTasks.update(uid, ch.taskId, {
              priority: updatedTask.priority,
              prioritySource: 'auto',
              priorityAutoPrev: updatedTask.priorityAutoPrev,
              priorityAutoReason: updatedTask.priorityAutoReason,
            }),
          'task'
        );
      }
    } else {
      setLocalTasks(escalated);
    }
  }, [
    tasks,
    appSettings.autoRaisePriorityEnabled,
    appSettings.autoRaiseHighDays,
    appSettings.autoRaiseMediumDays,
    uid,
    setLocalTasks,
    runCloudWrite,
  ]);

  // Task Reminders State & Reliability Loop (30s timestamp checks + focus/visibility catch-up + cross-tab sync)
  const [notificationPermission, setNotificationPermission] = useState<BrowserNotificationStatus>(
    getBrowserNotificationStatus
  );
  const [reminderRecords, setReminderRecords] = useLocalStorage<ReminderRecord[]>(
    CADENCE_REMINDER_RECORDS_KEY,
    [],
    validateReminderRecords
  );
  const [toastQueue, setToastQueue] = useState<ReminderRecord[]>([]);

  const sessionStartMsRef = useRef<number>(Date.now());
  const tabIdRef = useRef<string>(makeId('tab'));
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const browserNotifsRef = useRef<Map<string, Notification>>(new Map());
  const latestStateRef = useRef({
    tasks,
    appSettings,
    notificationPermission,
  });
  latestStateRef.current = { tasks, appSettings, notificationPermission };

  const openReminderTask = useCallback(
    (reminder: ReminderRecord) => {
      const targetTask = latestStateRef.current.tasks.find((t) => t.id === reminder.taskId);
      setReminderRecords((prev) =>
        prev.map((r) => (r.triggerKey === reminder.triggerKey ? { ...r, read: true } : r))
      );
      setToastQueue((prev) => prev.filter((t) => t.triggerKey !== reminder.triggerKey));
      setSelectedArea(null);
      setActiveView(DashboardView.Tasks);
      if (targetTask) {
        setEditingTask(targetTask);
        setTaskModalOpen(true);
      }
    },
    [setReminderRecords]
  );

  const openReminderTaskRef = useRef(openReminderTask);
  openReminderTaskRef.current = openReminderTask;

  const runReminderCheck = useCallback(() => {
    const {
      tasks: curTasks,
      appSettings: curSettings,
      notificationPermission: curPermission,
    } = latestStateRef.current;

    if (!curSettings.notificationsEnabled) return;

    const nowMs = Date.now();
    const rawFired = readFiredStoreSync();
    const cleanedFired = pruneFiredReminders(rawFired, curTasks, nowMs);

    const { dueLive, dueMissed, nextFiredMap } = evaluateRemindersTick({
      tasks: curTasks,
      settings: curSettings,
      firedMap: cleanedFired,
      nowMs,
      sessionStartMs: sessionStartMsRef.current,
    });

    const finalFired = pruneFiredReminders(nextFiredMap, curTasks, nowMs);
    if (
      dueLive.length > 0 ||
      dueMissed.length > 0 ||
      Object.keys(cleanedFired).length !== Object.keys(rawFired).length
    ) {
      writeFiredStoreSync(finalFired);
    }

    const newlyTriggered = [...dueLive, ...dueMissed];
    if (newlyTriggered.length === 0) return;

    setReminderRecords((prev) => {
      const existingKeys = new Set(prev.map((r) => r.triggerKey));
      const additions = newlyTriggered.filter((r) => !existingKeys.has(r.triggerKey));
      return additions.length > 0 ? [...additions, ...prev].slice(0, 100) : prev;
    });

    if (dueLive.length > 0) {
      setToastQueue((prev) => {
        const existingKeys = new Set(prev.map((r) => r.triggerKey));
        const additions = dueLive.filter((r) => !existingKeys.has(r.triggerKey));
        return additions.length > 0 ? [...prev, ...additions].slice(-6) : prev;
      });
    }

    // Notify sibling open tabs so they update unread badges without re-notifying
    if (broadcastChannelRef.current) {
      try {
        broadcastChannelRef.current.postMessage({
          type: 'REMINDERS_CLAIMED',
          tabId: tabIdRef.current,
          records: newlyTriggered,
        });
      } catch {
        // Ignore channel errors
      }
    }

    if (dueLive.length > 0) {
      if (curSettings.notificationSoundEnabled) {
        playReminderChime();
      }
      if (
        curPermission === 'granted' &&
        typeof window !== 'undefined' &&
        'Notification' in window
      ) {
        for (const rec of dueLive) {
          try {
            const notif = new Notification(
              rec.kind === 'deadline-heads-up'
                ? `Deadline tomorrow: ${rec.taskTitle}`
                : `Reminder: ${rec.taskTitle}`,
              {
                body: rec.subtitle,
                tag: rec.triggerKey,
              }
            );
            browserNotifsRef.current.set(rec.triggerKey, notif);
            notif.onclick = () => {
              window.focus();
              openReminderTaskRef.current(rec);
              notif.close();
            };
            notif.onclose = () => {
              browserNotifsRef.current.delete(rec.triggerKey);
            };
          } catch {
            // Ignore browser Notification constructor errors
          }
        }
      }
    }
  }, [setReminderRecords]);

  // Reconcile & cancel reminders cleanly whenever tasks or reminder rules change
  useEffect(() => {
    const activeTriggers = new Set(
      reconcileRemindersWithTasks(reminderRecords, tasks, appSettings).map((r) => r.triggerKey)
    );
    const activeCountChanged = activeTriggers.size !== reminderRecords.length;
    if (activeCountChanged) {
      const removed = reminderRecords.filter((r) => !activeTriggers.has(r.triggerKey));
      for (const rem of removed) {
        const notif = browserNotifsRef.current.get(rem.triggerKey);
        if (notif) {
          try {
            notif.close();
          } catch {
            // Ignore
          }
          browserNotifsRef.current.delete(rem.triggerKey);
        }
      }
      setReminderRecords((prev) => reconcileRemindersWithTasks(prev, tasks, appSettings));
    }

    setToastQueue((prev) => {
      const openTaskIds = new Set(tasks.filter((t) => !t.completed).map((t) => t.id));
      const filtered = prev.filter((t) => openTaskIds.has(t.taskId));
      return filtered.length === prev.length ? prev : filtered;
    });

    const rawFired = readFiredStoreSync();
    const pruned = pruneFiredReminders(rawFired, tasks, Date.now());
    if (Object.keys(pruned).length !== Object.keys(rawFired).length) {
      writeFiredStoreSync(pruned);
    }

    runReminderCheck();
  }, [
    tasks,
    appSettings.notificationsEnabled,
    appSettings.defaultReminderOffset,
    appSettings.morningReminderTime,
    appSettings.deadlineHeadsUpEnabled,
    appSettings.timeFormat,
    reminderRecords,
    setReminderRecords,
    runReminderCheck,
  ]);

  // 30-second polling interval + focus / visibility / wake catch-up + cross-tab sync
  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('cadence_reminders');
      broadcastChannelRef.current = channel;
      channel.onmessage = (event: MessageEvent) => {
        const data = event.data as
          | { type?: string; tabId?: string; records?: ReminderRecord[] }
          | undefined;
        if (!data || data.tabId === tabIdRef.current) return;
        if (data.type === 'REMINDERS_CLAIMED' && Array.isArray(data.records)) {
          const validIncoming = validateReminderRecords(data.records);
          if (validIncoming.length === 0) return;
          setReminderRecords((prev) => {
            const seen = new Set(prev.map((r) => r.triggerKey));
            const additions = validIncoming.filter((r) => !seen.has(r.triggerKey));
            return additions.length > 0 ? [...additions, ...prev].slice(0, 100) : prev;
          });
        }
      };
    }

    const syncPermissionAndCheck = () => {
      setNotificationPermission(getBrowserNotificationStatus());
      runReminderCheck();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncPermissionAndCheck();
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === CADENCE_REMINDER_RECORDS_KEY && e.newValue) {
        try {
          setReminderRecords(validateReminderRecords(JSON.parse(e.newValue)));
        } catch {
          // Ignore malformed storage payload
        }
      }
    };

    const intervalId = window.setInterval(runReminderCheck, 30_000);
    window.addEventListener('focus', syncPermissionAndCheck);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', runReminderCheck);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncPermissionAndCheck);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', runReminderCheck);
      window.removeEventListener('storage', handleStorage);
      if (broadcastChannelRef.current) {
        broadcastChannelRef.current.close();
        broadcastChannelRef.current = null;
      }
    };
  }, [runReminderCheck, setReminderRecords]);

  const unreadReminderCount = useMemo(
    () => reminderRecords.filter((r) => !r.read).length,
    [reminderRecords]
  );

  const [focusNowMs, setFocusNowMs] = useState<number>(() => Date.now());
  const [lastFocusOutcome, setLastFocusOutcome] = useState<LastFocusOutcome | null>(null);
  const prevActiveViewRef = useRef<DashboardView>(activeView);
  const [viewAnnouncement, setViewAnnouncement] = useState<string>('');

  useEffect(() => {
    const viewLabel = VIEW_LABELS[activeView] || 'Home';
    document.title = formatFocusTabTitle(
      focusSettings.activeSession,
      focusNowMs,
      unreadReminderCount,
      BASE_DOCUMENT_TITLE,
      viewLabel
    );
  }, [activeView, focusSettings.activeSession, focusNowMs, unreadReminderCount]);

  useEffect(() => {
    if (prevActiveViewRef.current !== activeView) {
      prevActiveViewRef.current = activeView;
      const viewLabel = VIEW_LABELS[activeView] || 'Home';
      setViewAnnouncement(`${viewLabel} view`);
    }
  }, [activeView]);

  const handleRequestNotificationPermission = () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      return;
    }
    void Notification.requestPermission().then((perm) => {
      setNotificationPermission(perm);
      if (perm === 'granted') {
        runReminderCheck();
      }
    });
  };

  const handleGoogleSignIn = async (options?: { forceConsent?: boolean }) => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn(user?.email, options);
      setUser(result.user);
      setAccessToken(result.accessToken);
      lastJournalAutoSyncMsRef.current = 0;

      if (result.hasDocsScope === false) {
        setJournalSyncError(
          new JournalFetchError(
            'missing_scope',
            'Google Sign-In succeeded, but the read-only Google Docs scope (documents.readonly) was not granted. Click Reconnect Google and check the Google Docs permission box.'
          )
        );
        return;
      }

      if (
        result.accessToken &&
        activeView === DashboardView.Journal &&
        journalDocs.length > 0
      ) {
        void refreshJournalDocs({ force: true, overrideToken: result.accessToken });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Google sign-in could not be completed.';
      setAuthError(message);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    flushPendingWrites();
    await logout();
    const deviceLocal = extractDeviceLocalAppSettings(storedSettings);
    setStoredSettings(
      validateAndMigrateSettings({
        ...DEFAULT_APP_SETTINGS,
        ...deviceLocal,
      })
    );
    setSettingsOwnerUid(null);
    writeSettingsOwnerUid(null);
    setUser(null);
    setAccessToken(null);
    setAuthError(null);
  };

  // Task handlers (idempotent completion prevents double-creating recurring occurrences)
  const completingLockRef = useRef<Set<string>>(new Set());

  const handleToggleTask = (id: string) => {
    if (completingLockRef.current.has(id)) return;

    const writePromise = performTaskToggle({
      taskId: id,
      uid,
      tasks,
      completeInCloudBatch: fsTasks.completeWithRecurrence,
      updateInCloud: fsTasks.update,
      runCloudWrite,
      setLocalTasks,
    });
    if (!writePromise) return;

    completingLockRef.current.add(id);
    void writePromise.finally(() => {
      window.setTimeout(() => completingLockRef.current.delete(id), 250);
    });
  };

  const handleUpdateTask = (id: string, patch: Partial<TaskItem>) => {
    if (uid) {
      void runCloudWrite(() => fsTasks.update(uid, id, patch), 'task');
    } else {
      setLocalTasks((prev) =>
        prev.map((t) => (t.id === id ? migrateTask({ ...t, ...patch }) : t))
      );
    }
  };

  const propagateCategoryName = (fromName: string, toName: string) => {
    if (!fromName || !toName || fromName === toName) return;
    if (uid) {
      for (const t of tasks) {
        if (t.category === fromName) {
          void runCloudWrite(() => fsTasks.update(uid, t.id, { category: toName }), 'task');
        }
      }
    } else {
      setLocalTasks((prev) =>
        prev.map((t) =>
          t.category === fromName ? migrateTask({ ...t, category: toName }) : t
        )
      );
    }
  };

  const handleAddCategory = (category: CategoryItem) => {
    if (appSettings.categories.length >= MAX_CATEGORIES) return;
    const nextCategories = [...appSettings.categories, category];
    handleUpdateSettings({ categories: nextCategories });
  };

  const handleUpdateCategory = (id: string, patch: Partial<CategoryItem>) => {
    const existing = appSettings.categories.find((c) => c.id === id);
    if (!existing) return;

    const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
    const nextCategories = appSettings.categories.map((c) =>
      c.id === id ? { ...c, ...patch, name: nextName } : c
    );

    const nextDefault =
      patch.name !== undefined && appSettings.defaultTaskCategory === existing.name
        ? nextName
        : appSettings.defaultTaskCategory;

    handleUpdateSettings({
      categories: nextCategories,
      defaultTaskCategory: nextDefault,
    });

    if (patch.name !== undefined && nextName !== existing.name) {
      propagateCategoryName(existing.name, nextName);
      if (Object.prototype.hasOwnProperty.call(areaSettings.categoryAreaMap, existing.name)) {
        const nextMap = { ...areaSettings.categoryAreaMap };
        const mappedArea = nextMap[existing.name];
        delete nextMap[existing.name];
        if (nextName && mappedArea) {
          nextMap[nextName] = mappedArea;
        }
        handleUpdateAreaSettings({
          ...areaSettings,
          categoryAreaMap: nextMap,
        });
      }
    }
  };

  const handleReorderCategories = (nextOrder: CategoryItem[]) => {
    const safeOrder = nextOrder.length > 0 ? nextOrder : DEFAULT_CATEGORIES;
    handleUpdateSettings({ categories: safeOrder });
  };

  const handleDeleteCategory = (id: string, reassignToName: string) => {
    const outcome = computeCategoryDeletion(
      appSettings.categories,
      tasks,
      appSettings.defaultTaskCategory,
      id,
      reassignToName
    );
    if (!outcome.deleted || !outcome.deletedName || !outcome.reassignedTo) return;

    handleUpdateSettings({
      categories: outcome.categories,
      defaultTaskCategory: outcome.defaultTaskCategory,
    });

    if (uid) {
      propagateCategoryName(outcome.deletedName, outcome.reassignedTo);
    } else {
      setLocalTasks(outcome.tasks);
    }
  };

  const handleSaveTaskModal = (
    data: Omit<TaskItem, 'id' | 'createdAt' | 'completed'>,
    existingId?: string
  ) => {
    if (existingId) {
      if (uid) {
        void runCloudWrite(
          () =>
            fsTasks.update(uid, existingId, {
              ...data,
              notes: undefined,
            }),
          'task'
        );
      } else {
        setLocalTasks((prev) =>
          prev.map((t) =>
            t.id === existingId ? migrateTask({ ...t, ...data, notes: undefined }) : t
          )
        );
      }
    } else {
      const newTask: TaskItem = {
        id: makeId('task'),
        ...data,
        completed: false,
        createdAt: new Date().toISOString(),
      };
      if (uid) {
        void runCloudWrite(() => fsTasks.create(uid, newTask), 'task');
      } else {
        setLocalTasks((prev) => [newTask, ...prev]);
      }
    }
  };

  const handleSaveMultiAddBatch = (
    items: Array<{
      title: string;
      priority: TaskPriority;
      category?: string;
      dueDate?: string;
      durationMinutes?: number;
    }>
  ) => {
    const nowIso = new Date().toISOString();
    const created: TaskItem[] = items.map((item) => ({
      id: makeId('task'),
      title: item.title,
      priority: item.priority,
      prioritySource: 'user',
      category: item.category,
      dueDate: item.dueDate,
      durationMinutes: item.durationMinutes,
      completed: false,
      repeat: 'none',
      pinned: false,
      createdAt: nowIso,
    }));

    if (uid) {
      for (const task of created) {
        void runCloudWrite(() => fsTasks.create(uid, task), 'task');
      }
    } else {
      setLocalTasks((prev) => [...created, ...prev]);
    }
  };

  const handleDeleteTask = (id: string) => {
    if (uid) {
      void runCloudWrite(() => fsTasks.remove(uid, id), 'task');
    } else {
      setLocalTasks((prev) => prev.filter((t) => t.id !== id));
    }
  };

  // Planner handlers
  const handleCreatePlannerBlock = (block: Omit<PlannerBlock, 'id'>): PlannerBlock => {
    const newBlock: PlannerBlock = { id: makeId('pblock'), ...block };
    if (uid) {
      void runCloudWrite(() => fsPlannerBlocks.create(uid, newBlock), 'planner block');
    } else {
      setLocalPlannerBlocks((prev) => [...prev, newBlock]);
    }
    return newBlock;
  };

  const handleUpdatePlannerBlock = (id: string, patch: Partial<PlannerBlock>) => {
    if (uid) {
      void runCloudWrite(() => fsPlannerBlocks.update(uid, id, patch), 'planner block');
    } else {
      setLocalPlannerBlocks((prev) =>
        prev.map((b) => (b.id === id ? { ...b, ...patch } : b))
      );
    }
  };

  const handleDeletePlannerBlock = (id: string) => {
    if (uid) {
      void runCloudWrite(() => fsPlannerBlocks.remove(uid, id), 'planner block');
    } else {
      setLocalPlannerBlocks((prev) => prev.filter((b) => b.id !== id));
    }
  };

  const handleApplyPlannerBlockBatch = async (
    removeIds: string[],
    createBlocks: PlannerBlock[]
  ) => {
    const cleanCreate = createBlocks.map((b) => ({
      ...b,
      id: sanitizeId(b.id),
    }));
    if (uid) {
      await runCloudWrite(
        () => fsPlannerBlocks.applyBatchOperations(uid, removeIds, cleanCreate),
        'planner blocks'
      );
    } else {
      const removeSet = new Set(removeIds);
      setLocalPlannerBlocks((prev) => [
        ...prev.filter((b) => !removeSet.has(b.id)),
        ...cleanCreate,
      ]);
    }
  };

  const handleCreatePlannerTemplate = (name: string, blocks: PlannerTemplateBlock[]) => {
    const newTemplate: PlannerTemplate = {
      id: makeId('ptpl'),
      name: name.trim().slice(0, 120) || 'Untitled Template',
      blocks: blocks.slice(0, 48),
    };
    if (uid) {
      void runCloudWrite(() => fsPlannerTemplates.create(uid, newTemplate), 'planner template');
    } else {
      setLocalPlannerTemplates((prev) => [newTemplate, ...prev]);
    }
  };

  const handleUpdatePlannerTemplate = (id: string, patch: Partial<PlannerTemplate>) => {
    if (uid) {
      void runCloudWrite(() => fsPlannerTemplates.update(uid, id, patch), 'planner template');
    } else {
      setLocalPlannerTemplates((prev) =>
        prev.map((tpl) => (tpl.id === id ? { ...tpl, ...patch } : tpl))
      );
    }
  };

  const handleDeletePlannerTemplate = (id: string) => {
    if (uid) {
      void runCloudWrite(() => fsPlannerTemplates.remove(uid, id), 'planner template');
    } else {
      setLocalPlannerTemplates((prev) => prev.filter((tpl) => tpl.id !== id));
    }
  };

  const handleStartFocusFromPlannerBlock = (block: PlannerBlock) => {
    setFocusPrefillLabel(block.title.trim().slice(0, 200) || null);
    setSelectedArea(null);
    setActiveView(DashboardView.Focus);
  };

  // Habit & Focus handlers
  const handleToggleHabitDay = (habitId: string, dayIndex: number) => {
    const target = habits.find((h) => h.id === habitId);
    if (!target) return;
    const nextDays = [...target.completedDays];
    const nextDone = !nextDays[dayIndex];
    nextDays[dayIndex] = nextDone;

    const weekKeys = getCurrentWeekDateKeys();
    const dateKey = weekKeys[dayIndex];
    const dateSet = new Set(target.completedDates ?? []);
    if (dateKey) {
      if (nextDone) dateSet.add(dateKey);
      else dateSet.delete(dateKey);
    }
    const nextDates = Array.from(dateSet).sort().slice(-400);

    if (uid) {
      void runCloudWrite(
        () =>
          fsHabits.update(uid, habitId, {
            completedDays: nextDays,
            completedDates: nextDates,
          }),
        'habit'
      );
    } else {
      setLocalHabits((prev) =>
        prev.map((h) =>
          h.id === habitId ? { ...h, completedDays: nextDays, completedDates: nextDates } : h
        )
      );
    }
  };

  const handleToggleHabitDate = (habitId: string, dateKey: string) => {
    const target = habits.find((h) => h.id === habitId);
    if (!target) return;
    const weekKeys = getCurrentWeekDateKeys();
    const dateSet = new Set(target.completedDates ?? []);
    // Ensure current week booleans are reflected in set before toggling
    weekKeys.forEach((dk, idx) => {
      if (target.completedDays[idx]) dateSet.add(dk);
    });

    const willAdd = !dateSet.has(dateKey);
    if (willAdd) dateSet.add(dateKey);
    else dateSet.delete(dateKey);

    const nextDates = Array.from(dateSet).sort().slice(-400);
    const weekIdx = weekKeys.indexOf(dateKey);
    const nextDays = [...target.completedDays];
    if (weekIdx !== -1) {
      nextDays[weekIdx] = willAdd;
    }

    if (uid) {
      void runCloudWrite(
        () =>
          fsHabits.update(uid, habitId, {
            completedDays: nextDays,
            completedDates: nextDates,
          }),
        'habit'
      );
    } else {
      setLocalHabits((prev) =>
        prev.map((h) =>
          h.id === habitId ? { ...h, completedDays: nextDays, completedDates: nextDates } : h
        )
      );
    }
  };

  const handleAddHabit = (name: string, category: string, targetDaysPerWeek: number) => {
    const newHabit: HabitItem = {
      id: makeId('habit'),
      name,
      category,
      targetDaysPerWeek,
      completedDays: [false, false, false, false, false, false, false],
      completedDates: [],
    };
    if (uid) {
      void runCloudWrite(() => fsHabits.create(uid, newHabit), 'habit');
    } else {
      setLocalHabits((prev) => [...prev, newHabit]);
    }
  };

  const handleDeleteHabit = (habitId: string) => {
    if (uid) {
      void runCloudWrite(() => fsHabits.remove(uid, habitId), 'habit');
    } else {
      setLocalHabits((prev) => prev.filter((h) => h.id !== habitId));
    }
  };

  const handleCompleteFocusSession = (
    minutes: number,
    label: string,
    meta?: Partial<
      Pick<FocusSession, 'id' | 'type' | 'status' | 'mode' | 'startedAt' | 'plannedMinutes' | 'note'>
    >
  ) => {
    const cleanId =
      meta?.id && /^[a-zA-Z0-9_-]{1,128}$/.test(meta.id)
        ? meta.id
        : makeId('focus');
    const newSession: FocusSession = {
      id: cleanId,
      label,
      minutes: Math.max(1, Math.min(600, Math.round(minutes))),
      completedAt: new Date().toISOString(),
      dateKey: getTodayKey(),
      type: meta?.type ?? 'work',
      status: meta?.status ?? 'completed',
      ...(meta?.mode ? { mode: meta.mode } : {}),
      ...(meta?.startedAt ? { startedAt: meta.startedAt } : {}),
      ...(meta?.plannedMinutes !== undefined ? { plannedMinutes: meta.plannedMinutes } : {}),
      ...(meta?.note ? { note: meta.note } : {}),
    };
    if (uid) {
      void runCloudWrite(() => fsFocus.create(uid, newSession), 'focus session');
    } else {
      setLocalFocusSessions((prev) => [newSession, ...prev]);
    }
  };

  const processedFocusIdsRef = useRef<Set<string>>(new Set());

  const saveFocusSettings = useCallback(
    (next: FocusSettings) => {
      const clean = validateFocusSettings(next);
      setLocalFocusSettings(clean);
      if (uid) {
        void runCloudWrite(() => fsFocusSettings.saveDefault(uid, clean), 'focus settings');
      }
    },
    [setLocalFocusSettings, uid, runCloudWrite]
  );

  const handleUpdateFocusSettings = useCallback(
    (patch: Partial<FocusSettings>) => {
      saveFocusSettings({ ...focusSettings, ...patch });
    },
    [focusSettings, saveFocusSettings]
  );

  const persistCompletedOrExtendedSession = useCallback(
    (active: ActiveFocusSession, endTimestampMs: number): FocusSession => {
      if (active.extendSessionId && active.extendBaseMinutes !== undefined) {
        const existing = focusSessions.find((s) => s.id === active.extendSessionId);
        const newMinutes = Math.min(600, active.extendBaseMinutes + FOCUS_EXTEND_MINUTES);
        const newCompletedAt = new Date(endTimestampMs).toISOString();
        if (existing) {
          if (uid) {
            void runCloudWrite(
              () =>
                fsFocus.update(uid, existing.id, {
                  minutes: newMinutes,
                  plannedMinutes: newMinutes,
                  completedAt: newCompletedAt,
                }),
              'focus session'
            );
          } else {
            setLocalFocusSessions((prev) =>
              prev.map((s) =>
                s.id === existing.id
                  ? {
                      ...s,
                      minutes: newMinutes,
                      plannedMinutes: newMinutes,
                      completedAt: newCompletedAt,
                    }
                  : s
              )
            );
          }
          return {
            ...existing,
            minutes: newMinutes,
            plannedMinutes: newMinutes,
            completedAt: newCompletedAt,
          };
        }
      }

      const session = buildCompletedFocusSession(active, endTimestampMs);
      const alreadyExists = focusSessions.some((s) => s.id === session.id);
      if (!alreadyExists) {
        if (uid) {
          void runCloudWrite(() => fsFocus.create(uid, session), 'focus session');
        } else {
          setLocalFocusSessions((prev) => [session, ...prev]);
        }
      }
      return session;
    },
    [focusSessions, uid, setLocalFocusSessions, runCloudWrite]
  );

  const finishCountdownSession = useCallback(
    (active: ActiveFocusSession, endTimestampMs: number, caughtUpOffline: boolean) => {
      const completionKey = `${active.id}:${active.targetDurationSeconds ?? 'sw'}`;
      if (processedFocusIdsRef.current.has(completionKey)) {
        if (focusSettings.activeSession?.id === active.id) {
          saveFocusSettings({ ...focusSettings, activeSession: null });
        }
        return;
      }
      processedFocusIdsRef.current.add(completionKey);

      const loggedSession = persistCompletedOrExtendedSession(active, endTimestampMs);

      const isPomodoroMainWork =
        active.mode === 'pomodoro' &&
        active.phase === 'work' &&
        !active.extendSessionId;
      const nextCycleCount = isPomodoroMainWork
        ? focusSettings.pomodoroCompletedInCycle + 1
        : focusSettings.pomodoroCompletedInCycle;

      let nextActive: ActiveFocusSession | null = null;
      if (
        active.mode === 'pomodoro' &&
        focusSettings.pomodoroAutoStartNext &&
        !caughtUpOffline &&
        !active.extendSessionId
      ) {
        const nextPhase = resolveNextPomodoroPhase(
          active.phase,
          nextCycleCount,
          focusSettings.pomodoroLongBreakInterval
        );
        const nextMinutes = getPhaseDurationMinutes('pomodoro', nextPhase, focusSettings);
        nextActive = {
          id: makeId('focus'),
          mode: 'pomodoro',
          phase: nextPhase,
          startTimestampMs: Date.now(),
          targetDurationSeconds: nextMinutes * 60,
          intention:
            nextPhase === 'work'
              ? active.intention || defaultLabelForPhase('pomodoro', 'work')
              : defaultLabelForPhase('pomodoro', nextPhase),
        };
      }

      saveFocusSettings({
        ...focusSettings,
        pomodoroCompletedInCycle: nextCycleCount,
        activeSession: nextActive,
      });

      if (!caughtUpOffline) {
        playFocusChime(focusSettings.chimeVolume, active.phase);
        if (
          notificationPermission === 'granted' &&
          typeof window !== 'undefined' &&
          'Notification' in window
        ) {
          try {
            const title =
              active.phase === 'work'
                ? `Focus complete (${loggedSession.minutes}m)`
                : `Break complete (${loggedSession.minutes}m)`;
            const body = nextActive
              ? `${loggedSession.label} logged · Starting ${defaultLabelForPhase(
                  'pomodoro',
                  nextActive.phase
                ).toLowerCase()}`
              : `${loggedSession.label} auto-logged.`;
            new Notification(title, {
              body,
              tag: 'cadence-focus-complete',
              silent: true,
            });
          } catch {
            // Ignore browser Notification failures
          }
        }
        if (active.phase === 'work' && typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('cadence:doodle-celebrate', { detail: { source: 'focus' } })
          );
        }
      }

      setLastFocusOutcome({
        session: loggedSession,
        mode: active.mode,
        phase: active.phase,
        intention: active.intention,
        caughtUpOffline,
        autoStartedNext: nextActive ? nextActive.phase : null,
        dismissed: false,
      });
    },
    [
      focusSettings,
      notificationPermission,
      persistCompletedOrExtendedSession,
      saveFocusSettings,
    ]
  );

  const finishCountdownRef = useRef(finishCountdownSession);
  finishCountdownRef.current = finishCountdownSession;

  // Timestamp-driven 1s focus ticker + wake/visibility offline catch-up
  useEffect(() => {
    const active = focusSettings.activeSession;
    if (!active) {
      return;
    }

    const tick = () => {
      const now = Date.now();
      setFocusNowMs(now);
      if (active.targetDurationSeconds !== null) {
        const endMs = active.startTimestampMs + active.targetDurationSeconds * 1000;
        if (now >= endMs) {
          const caughtUpOffline = now - endMs > 60_000;
          finishCountdownRef.current(active, endMs, caughtUpOffline);
        }
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 1000);
    const onResume = () => {
      if (document.visibilityState !== 'hidden') {
        tick();
      }
    };
    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', onResume);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onResume);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [focusSettings.activeSession]);

  const handleStartFocusSession = useCallback(
    (params: {
      mode: FocusTimerMode;
      phase: FocusPhase;
      targetDurationSeconds: number | null;
      intention: string;
      extendSessionId?: string;
      extendBaseMinutes?: number;
    }) => {
      const now = Date.now();
      setFocusNowMs(now);
      setLastFocusOutcome((prev) => (prev ? { ...prev, dismissed: true } : null));
      const newActive: ActiveFocusSession = {
        id: makeId('focus'),
        mode: params.mode,
        phase: params.phase,
        startTimestampMs: now,
        targetDurationSeconds: params.targetDurationSeconds,
        intention: params.intention.slice(0, 200),
        ...(params.extendSessionId && params.extendBaseMinutes !== undefined
          ? {
              extendSessionId: params.extendSessionId,
              extendBaseMinutes: params.extendBaseMinutes,
            }
          : {}),
      };
      saveFocusSettings({
        ...focusSettings,
        activeSession: newActive,
      });
    },
    [focusSettings, saveFocusSettings]
  );

  const handleUpdateActiveIntention = useCallback(
    (intention: string) => {
      const active = focusSettings.activeSession;
      if (!active) return;
      const cleanIntention = intention.slice(0, 200);
      const nextSettings: FocusSettings = {
        ...focusSettings,
        activeSession: {
          ...active,
          intention: cleanIntention,
        },
      };
      setLocalFocusSettings(validateFocusSettings(nextSettings));
      if (uid) {
        const targetUid = uid;
        debouncedWritesRef.current?.schedule('activeIntention', 450, () => {
          void runCloudWrite(
            () => fsFocusSettings.saveDefault(targetUid, nextSettings),
            'focus settings'
          );
        });
      }
    },
    [focusSettings, setLocalFocusSettings, uid, runCloudWrite]
  );

  const handleStopStopwatchComplete = useCallback(() => {
    const active = focusSettings.activeSession;
    if (!active || active.mode !== 'stopwatch') return;
    const now = Date.now();
    const session = buildCompletedFocusSession(active, now);
    if (uid) {
      void runCloudWrite(() => fsFocus.create(uid, session), 'focus session');
    } else {
      setLocalFocusSessions((prev) => [session, ...prev]);
    }
    saveFocusSettings({
      ...focusSettings,
      activeSession: null,
    });
    playFocusChime(focusSettings.chimeVolume, active.phase);
    setLastFocusOutcome({
      session,
      mode: 'stopwatch',
      phase: 'work',
      intention: active.intention,
      caughtUpOffline: false,
      dismissed: false,
    });
  }, [focusSettings, saveFocusSettings, setLocalFocusSessions, uid, runCloudWrite]);

  const handleGiveUpActiveSession = useCallback(() => {
    const active = focusSettings.activeSession;
    if (!active) return;
    const now = Date.now();
    const outcome = evaluateGiveUp(active, now);

    if (outcome.shouldLog) {
      if (active.extendSessionId && active.extendBaseMinutes !== undefined) {
        const extraMins = outcome.session.minutes;
        const newMinutes = Math.min(600, active.extendBaseMinutes + extraMins);
        const existing = focusSessions.find((s) => s.id === active.extendSessionId);
        if (existing) {
          const updatedCompletedAt = new Date(now).toISOString();
          if (uid) {
            void runCloudWrite(
              () =>
                fsFocus.update(uid, existing.id, {
                  minutes: newMinutes,
                  plannedMinutes: newMinutes,
                  completedAt: updatedCompletedAt,
                }),
              'focus session'
            );
          } else {
            setLocalFocusSessions((prev) =>
              prev.map((s) =>
                s.id === existing.id
                  ? {
                      ...s,
                      minutes: newMinutes,
                      plannedMinutes: newMinutes,
                      completedAt: updatedCompletedAt,
                    }
                  : s
              )
            );
          }
        }
      } else {
        if (uid) {
          void runCloudWrite(() => fsFocus.create(uid, outcome.session), 'focus session');
        } else {
          setLocalFocusSessions((prev) => [outcome.session, ...prev]);
        }
      }
    }

    saveFocusSettings({
      ...focusSettings,
      activeSession: null,
    });
  }, [focusSessions, focusSettings, saveFocusSettings, setLocalFocusSessions, uid, runCloudWrite]);

  const handleExtendLastOutcome = useCallback(() => {
    if (!lastFocusOutcome || focusSettings.activeSession) return;
    handleStartFocusSession({
      mode: lastFocusOutcome.mode,
      phase: lastFocusOutcome.phase,
      targetDurationSeconds: FOCUS_EXTEND_MINUTES * 60,
      intention: lastFocusOutcome.intention || lastFocusOutcome.session.label,
      extendSessionId: lastFocusOutcome.session.id,
      extendBaseMinutes: lastFocusOutcome.session.minutes,
    });
  }, [focusSettings.activeSession, handleStartFocusSession, lastFocusOutcome]);

  const handleContinueFromJustFive = useCallback(
    (choice: 'extend-5' | 'work-20' | 'stopwatch') => {
      if (!lastFocusOutcome || focusSettings.activeSession) return;
      if (choice === 'extend-5') {
        handleExtendLastOutcome();
        return;
      }
      if (choice === 'work-20') {
        handleStartFocusSession({
          mode: 'custom',
          phase: 'work',
          targetDurationSeconds: 20 * 60,
          intention: lastFocusOutcome.intention || 'Deep work continuation',
        });
        return;
      }
      handleStartFocusSession({
        mode: 'stopwatch',
        phase: 'work',
        targetDurationSeconds: null,
        intention: lastFocusOutcome.intention || 'Deep work continuation',
      });
    },
    [focusSettings.activeSession, handleExtendLastOutcome, handleStartFocusSession, lastFocusOutcome]
  );

  const handleUpdateFocusSessionNote = useCallback(
    (sessionId: string, note: string) => {
      const cleanNote = note.trim().slice(0, 1000);
      if (uid) {
        void runCloudWrite(() => fsFocus.update(uid, sessionId, { note: cleanNote }), 'focus session');
      } else {
        setLocalFocusSessions((prev) =>
          prev.map((s) =>
            s.id === sessionId ? { ...s, note: cleanNote || undefined } : s
          )
        );
      }
    },
    [setLocalFocusSessions, uid, runCloudWrite]
  );

  const handleDeleteFocusSession = useCallback(
    (sessionId: string) => {
      if (uid) {
        void runCloudWrite(() => fsFocus.remove(uid, sessionId), 'focus session');
      } else {
        setLocalFocusSessions((prev) => prev.filter((s) => s.id !== sessionId));
      }
      setLastFocusOutcome((prev) =>
        prev && prev.session.id === sessionId ? { ...prev, dismissed: true } : prev
      );
    },
    [setLocalFocusSessions, uid, runCloudWrite]
  );

  const handleToggleSidebarCollapse = useCallback(() => {
    const next = !sidebarCollapsed;
    if (uid) {
      setCloudSidebarCollapsed(next);
      writeCachedUserSidebarCollapsed(uid, next);
      void runCloudWrite(() => updateUserSidebarCollapsed(uid, next), 'sidebar preference');
    } else {
      setLocalSidebarCollapsed(next);
    }
  }, [sidebarCollapsed, uid, setLocalSidebarCollapsed, runCloudWrite]);

  const handleAddChapter = (input: ChapterInput): { error?: string } => {
    const name = input.name.trim().slice(0, 120);
    if (!name) return { error: 'Chapter name is required.' };
    if (!input.startDate || !input.endDate) {
      return { error: 'Both start date and end date are required.' };
    }
    if (input.endDate < input.startDate) {
      return { error: 'End date must be on or after the start date.' };
    }
    const overlap = findOverlappingChapter(chapters, {
      startDate: input.startDate,
      endDate: input.endDate,
    });
    if (overlap) {
      return {
        error: `Date range overlaps with "${overlap.name}" (${overlap.startDate} to ${overlap.endDate}).`,
      };
    }

    const cleanGoals = Array.from(
      new Set(input.goals.map((g) => g.trim().slice(0, 80)).filter(Boolean))
    ).slice(0, 10);

    const newChapter: ChapterItem = {
      id: makeId('chap'),
      name,
      theme: input.theme.trim().slice(0, 240),
      startDate: input.startDate,
      endDate: input.endDate,
      color: input.color,
      goals: cleanGoals,
      createdAt: new Date().toISOString(),
    };

    if (uid) {
      void runCloudWrite(() => fsChapters.create(uid, newChapter), 'chapter');
    } else {
      setLocalChapters((prev) => validateChapters([...prev, newChapter]));
    }
    return {};
  };

  const handleUpdateChapter = (id: string, input: ChapterInput): { error?: string } => {
    const name = input.name.trim().slice(0, 120);
    if (!name) return { error: 'Chapter name is required.' };
    if (!input.startDate || !input.endDate) {
      return { error: 'Both start date and end date are required.' };
    }
    if (input.endDate < input.startDate) {
      return { error: 'End date must be on or after the start date.' };
    }
    const overlap = findOverlappingChapter(chapters, {
      id,
      startDate: input.startDate,
      endDate: input.endDate,
    });
    if (overlap) {
      return {
        error: `Date range overlaps with "${overlap.name}" (${overlap.startDate} to ${overlap.endDate}).`,
      };
    }

    const cleanGoals = Array.from(
      new Set(input.goals.map((g) => g.trim().slice(0, 80)).filter(Boolean))
    ).slice(0, 10);

    const nextFields = {
      name,
      theme: input.theme.trim().slice(0, 240),
      startDate: input.startDate,
      endDate: input.endDate,
      color: input.color,
      goals: cleanGoals,
    };

    if (uid) {
      void runCloudWrite(() => fsChapters.update(uid, id, nextFields), 'chapter');
    } else {
      setLocalChapters((prev) =>
        validateChapters(
          prev.map((c) =>
            c.id === id ? { ...c, ...nextFields, updatedAt: new Date().toISOString() } : c
          )
        )
      );
    }
    return {};
  };

  const handleDeleteChapter = (id: string) => {
    if (uid) {
      void runCloudWrite(() => fsChapters.remove(uid, id), 'chapter');
    } else {
      setLocalChapters((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const handleUpdateLifeProfile = (nextProfile: LifeProfileSettings) => {
    const validated = validateLifeProfile(nextProfile);
    if (uid) {
      void runCloudWrite(() => fsLifeProfile.saveDefault(uid, validated), 'life profile');
    } else {
      setLocalLifeProfile(validated);
    }
  };

  const handleSetMoodRating = (dateKey: string, rating: number | null) => {
    if (rating === null) {
      if (uid) {
        void runCloudWrite(() => fsMoodRatings.remove(uid, dateKey), 'mood rating');
      } else {
        setLocalMoodRatings((prev) => prev.filter((item) => item.dateKey !== dateKey));
      }
      return;
    }

    const safeRating = normalizeMoodRating(rating);
    if (uid) {
      void runCloudWrite(() => fsMoodRatings.upsert(uid, dateKey, safeRating), 'mood rating');
    } else {
      setLocalMoodRatings((prev) => {
        const filtered = prev.filter((item) => item.dateKey !== dateKey);
        return [
          {
            id: dateKey,
            dateKey,
            rating: safeRating,
            updatedAt: new Date().toISOString(),
          },
          ...filtered,
        ];
      });
    }
  };

  const handleUpdateAreaSettings = useCallback(
    (nextAreaSettings: AreaSettings) => {
      const validated = validateAreaSettings(nextAreaSettings);
      if (uid) {
        void runCloudWrite(() => fsAreaSettings.saveDefault(uid, validated), 'life area settings');
      } else {
        setLocalAreaSettings(validated);
      }
    },
    [uid, setLocalAreaSettings, runCloudWrite]
  );

  const refreshJournalDocs = useCallback(
    async (options?: {
      force?: boolean;
      targetDocs?: JournalDocConnection[];
      overrideToken?: string;
    }) => {
      const docsToSync = options?.targetDocs ?? journalDocs;
      if (docsToSync.length === 0) {
        setJournalSyncError(null);
        return;
      }

      if (journalRefreshingRef.current) return;

      const nowMs = Date.now();
      if (!options?.force && nowMs - lastJournalAutoSyncMsRef.current < JOURNAL_AUTO_SYNC_COOLDOWN_MS) {
        return;
      }

      const token = options?.overrideToken ?? accessToken;
      if (!token) {
        // Do not advance cooldown timestamp when token isn't ready yet (e.g. during async IDB restore)
        setJournalSyncError(
          new JournalFetchError(
            'missing_token',
            'Connect your Google account to read your Google Docs journal.'
          )
        );
        return;
      }

      journalRefreshingRef.current = true;
      lastJournalAutoSyncMsRef.current = nowMs;
      setJournalRefreshing(true);
      setJournalSyncError(null);

      let firstError: JournalFetchError | null = null;
      let anySucceeded = false;
      const prevStatsSnapshot = journalStats;

      try {
        for (const conn of docsToSync) {
          try {
            const parsed = await fetchAndParseGoogleDocJournal(conn.docId, conn.year, token);
            anySucceeded = true;
            const syncedAt = new Date().toISOString();

            setJournalLiveEntries((prev) => {
              const next: Record<string, JournalLiveEntry> = {};
              const prefix = `${conn.year}-`;
              for (const [key, val] of Object.entries(prev)) {
                if (!key.startsWith(prefix)) next[key] = val;
              }
              return { ...next, ...parsed.liveEntries };
            });

            setJournalMonthTabIdsByYear((prev) => ({
              ...prev,
              [conn.year]: parsed.monthTabIds,
            }));

            setJournalDiagnosticsByYear((prev) => ({
              ...prev,
              [conn.year]: parsed.diagnostics,
            }));

            const updatedConn: JournalDocConnection = {
              ...conn,
              docTitle: parsed.docTitle || conn.docTitle,
              docUrl: conn.docUrl || buildGoogleDocUrl(conn.docId),
              lastSyncedAt: syncedAt,
            };

            if (uid) {
              try {
                await fsJournalDocs.upsert(uid, updatedConn);
                await fsJournalStats.syncYear(uid, conn.year, parsed.stats, prevStatsSnapshot);
              } catch (fsErr) {
                let fsDetail = fsErr instanceof Error ? fsErr.message : 'Firestore write failed.';
                let fsMsg = 'Could not save derived journal stats to Firestore.';
                try {
                  const parsedErr = JSON.parse(fsDetail) as { error?: string; path?: string };
                  if (parsedErr.error) {
                    fsMsg = `Firestore denied or failed saving journal stats (${parsedErr.error}).`;
                    fsDetail = `${parsedErr.path || 'journalStats'}: ${parsedErr.error}`;
                  }
                } catch {
                  // plain error message
                }
                if (!firstError) {
                  firstError = new JournalFetchError('firestore_error', fsMsg, conn.docId, {
                    detail: fsDetail,
                  });
                }
              }
            } else {
              setLocalJournalDocs((prev) =>
                validateJournalDocs([
                  updatedConn,
                  ...prev.filter((item) => item.year !== conn.year),
                ])
              );
              setLocalJournalStats((prev) =>
                validateJournalStats([
                  ...prev.filter((item) => item.year !== conn.year),
                  ...parsed.stats,
                ])
              );
            }
          } catch (err) {
            const typedErr =
              err instanceof JournalFetchError
                ? err
                : new JournalFetchError(
                    'network',
                    err instanceof Error ? err.message : 'Unable to read Google Doc.'
                  );
            if (typedErr.kind === 'expired_token') {
              clearAccessToken();
              setAccessToken(null);
            }
            if (!firstError) {
              firstError = typedErr;
            }
          }
        }

        if (anySucceeded) {
          setJournalLastRefreshedAt(new Date().toISOString());
        }
        setJournalSyncError(firstError);
      } finally {
        journalRefreshingRef.current = false;
        setJournalRefreshing(false);
      }
    },
    [
      journalDocs,
      journalStats,
      accessToken,
      uid,
      setLocalJournalDocs,
      setLocalJournalStats,
    ]
  );

  // Auto-refresh Google Doc journal when opening Journal tab (throttled every few minutes)
  useEffect(() => {
    if (activeView !== DashboardView.Journal) return;
    if (journalDocs.length === 0) return;
    if (Date.now() - lastJournalAutoSyncMsRef.current < JOURNAL_AUTO_SYNC_COOLDOWN_MS) {
      return;
    }
    void refreshJournalDocs({ force: false });
  }, [activeView, journalDocs.length, refreshJournalDocs]);

  const handleConnectJournalDoc = async (
    year: number,
    input: string
  ): Promise<{ error?: string }> => {
    const docId = extractGoogleDocId(input);
    if (!docId) {
      return {
        error: /docs\.google\.com\/.*\/d\/e\//i.test(input)
          ? 'That looks like a "Publish to web" link (/d/e/...). Paste the normal Google Doc edit link (/document/d/...).'
          : 'Please paste a valid Google Docs link or document ID.',
      };
    }

    const nextConn: JournalDocConnection = {
      id: String(year),
      year,
      docId,
      docUrl: buildGoogleDocUrl(docId),
    };

    try {
      if (uid) {
        await fsJournalDocs.upsert(uid, nextConn);
      } else {
        setLocalJournalDocs((prev) =>
          validateJournalDocs([nextConn, ...prev.filter((d) => d.year !== year)])
        );
      }
    } catch (err) {
      return {
        error:
          err instanceof Error
            ? `Failed to save doc link: ${err.message}`
            : 'Failed to save Google Doc connection.',
      };
    }

    await refreshJournalDocs({ force: true, targetDocs: [nextConn] });
    return {};
  };

  const handleDisconnectJournalDoc = (year: number) => {
    if (uid) {
      void runCloudWrite(() => fsJournalDocs.remove(uid, year), 'journal connection');
      void runCloudWrite(
        () => fsJournalStats.removeByYear(uid, year, journalStats),
        'journal stats'
      );
    } else {
      setLocalJournalDocs((prev) => prev.filter((d) => d.year !== year));
      setLocalJournalStats((prev) => prev.filter((s) => s.year !== year));
    }
    setJournalLiveEntries((prev) => {
      const next: Record<string, JournalLiveEntry> = {};
      const prefix = `${year}-`;
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(prefix)) next[k] = v;
      }
      return next;
    });
    setJournalMonthTabIdsByYear((prev) => {
      const next = { ...prev };
      delete next[year];
      return next;
    });
    setJournalDiagnosticsByYear((prev) => {
      const next = { ...prev };
      delete next[year];
      return next;
    });
  };

  const handleAddCountdown = (input: {
    title: string;
    targetDate: string;
    icon: CountdownIconId;
    pinned: boolean;
  }) => {
    const cleanTitle = input.title.trim().slice(0, 160);
    if (!cleanTitle || !input.targetDate) return;
    const newItem: CountdownItem = {
      id: makeId('cd'),
      title: cleanTitle,
      targetDate: input.targetDate,
      icon: input.icon,
      pinned: Boolean(input.pinned),
      createdAt: new Date().toISOString(),
    };

    if (uid) {
      void runCloudWrite(
        () =>
          fsCountdowns.create(uid, newItem).then(() => {
            if (newItem.pinned && countdowns.some((c) => c.pinned && c.id !== newItem.id)) {
              return fsCountdowns.setPinnedExclusive(uid, newItem.id, true, countdowns);
            }
            return undefined;
          }),
        'countdown'
      );
    } else {
      setLocalCountdowns((prev) =>
        validateCountdowns([
          newItem,
          ...(newItem.pinned ? prev.map((c) => ({ ...c, pinned: false })) : prev),
        ])
      );
    }
  };

  const handleUpdateCountdown = (
    id: string,
    patch: Partial<Pick<CountdownItem, 'title' | 'targetDate' | 'icon' | 'pinned'>>
  ) => {
    if (uid) {
      void runCloudWrite(() => fsCountdowns.update(uid, id, patch), 'countdown');
    } else {
      setLocalCountdowns((prev) =>
        validateCountdowns(prev.map((c) => (c.id === id ? { ...c, ...patch } : c)))
      );
    }
  };

  const handleTogglePinCountdown = (id: string) => {
    const target = countdowns.find((c) => c.id === id);
    if (!target) return;
    const nextPinned = !target.pinned;
    if (uid) {
      void runCloudWrite(
        () => fsCountdowns.setPinnedExclusive(uid, id, nextPinned, countdowns),
        'countdown'
      );
    } else {
      setLocalCountdowns((prev) =>
        validateCountdowns(
          prev.map((c) =>
            c.id === id
              ? { ...c, pinned: nextPinned }
              : nextPinned
                ? { ...c, pinned: false }
                : c
          )
        )
      );
    }
  };

  const handleDeleteCountdown = (id: string) => {
    if (uid) {
      void runCloudWrite(() => fsCountdowns.remove(uid, id), 'countdown');
    } else {
      setLocalCountdowns((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const handleUpsertBodyLog = (entry: BodyLogEntry) => {
    const clean = sanitizeBodyLogEntry(entry);
    if (!clean) return;
    if (uid) {
      void runCloudWrite(() => fsBodyLogs.upsert(uid, clean), 'body log');
    } else {
      setLocalBodyLogs((prev) =>
        validateBodyLogs([clean, ...prev.filter((item) => item.dateKey !== clean.dateKey)])
      );
    }
  };

  const handleDeleteBodyLog = (dateKey: string) => {
    if (uid) {
      void runCloudWrite(() => fsBodyLogs.remove(uid, dateKey), 'body log');
    } else {
      setLocalBodyLogs((prev) => prev.filter((item) => item.dateKey !== dateKey));
    }
  };

  const handleUpdateBodySettings = (nextSettings: BodySettings) => {
    const validated = validateBodySettings(nextSettings);
    if (uid) {
      void runCloudWrite(() => fsBodySettings.saveDefault(uid, validated), 'body settings');
    } else {
      setLocalBodySettings(validated);
    }
  };

  const handleSaveYearlyTheme = (theme: YearlyTheme) => {
    if (uid) {
      void runCloudWrite(() => fsYearlyThemes.upsert(uid, theme), 'yearly theme');
    } else {
      setLocalYearlyThemes((prev) =>
        validateYearlyThemes([theme, ...prev.filter((t) => t.year !== theme.year)])
      );
    }
  };

  const handleDeleteYearlyTheme = (year: number) => {
    if (uid) {
      void runCloudWrite(() => fsYearlyThemes.remove(uid, year), 'yearly theme');
    } else {
      setLocalYearlyThemes((prev) => prev.filter((t) => t.year !== year));
    }
  };

  const handleCreateVisionGoal = (input: VisionGoalInput) => {
    const cleanTitle = input.title.trim().slice(0, 200);
    if (!cleanTitle) return;
    const newGoal: VisionGoal = {
      id: makeId('vgoal'),
      title: cleanTitle,
      ...(input.note && input.note.trim() ? { note: input.note.trim().slice(0, 2000) } : {}),
      areaId: input.areaId,
      emoji: input.emoji.trim().slice(0, 16) || '🎯',
      status: input.status,
      horizon: input.horizon,
      order: getNextVisionOrder(visionGoals, input.horizon),
      ...(input.milestones && input.milestones.length > 0 ? { milestones: input.milestones } : {}),
      ...(input.completedAt ? { completedAt: input.completedAt } : {}),
      createdAt: new Date().toISOString(),
    };
    if (uid) {
      void runCloudWrite(() => fsVisionGoals.create(uid, newGoal), 'vision goal');
    } else {
      setLocalVisionGoals((prev) => validateVisionGoals([...prev, newGoal]));
    }
  };

  const handleUpdateVisionGoal = (id: string, patch: Partial<VisionGoal>) => {
    if (uid) {
      void runCloudWrite(() => fsVisionGoals.update(uid, id, patch), 'vision goal');
    } else {
      setLocalVisionGoals((prev) =>
        validateVisionGoals(
          prev.map((g) => (g.id === id ? { ...g, ...patch, updatedAt: new Date().toISOString() } : g))
        )
      );
    }
  };

  const handleDeleteVisionGoal = (id: string) => {
    if (uid) {
      void runCloudWrite(() => fsVisionGoals.remove(uid, id), 'vision goal');
    } else {
      setLocalVisionGoals((prev) => prev.filter((g) => g.id !== id));
    }
  };

  const handleMoveReorderVisionGoal = (
    draggedId: string,
    targetHorizon: VisionHorizon,
    targetIndex?: number
  ) => {
    const { nextGoals, changedGoals } = reorderVisionGoals(
      visionGoals,
      draggedId,
      targetHorizon,
      targetIndex
    );
    if (changedGoals.length === 0) return;
    if (uid) {
      void runCloudWrite(
        () => fsVisionGoals.reorderBatch(uid, changedGoals),
        'vision goal order'
      );
    } else {
      setLocalVisionGoals(nextGoals);
    }
  };

  const handleToggleBucketGoal = (id: string) => {
    const goal = visionGoals.find((g) => g.id === id);
    if (!goal) return;
    const nextStatus = goal.status === 'done' ? 'not-started' : 'done';
    const patch = toggleVisionGoalStatusWithDate(goal, nextStatus, getTodayKey());
    handleUpdateVisionGoal(id, patch);
  };

  const handleToggleVisionMilestone = (goalId: string, milestoneId: string) => {
    const goal = visionGoals.find((g) => g.id === goalId);
    if (!goal || !goal.milestones) return;
    const nextMilestones = goal.milestones.map((m) =>
      m.id === milestoneId ? { ...m, completed: !m.completed } : m
    );
    const nextStatus = deriveVisionStatusFromMilestones(nextMilestones, goal.status);
    const completedAt =
      nextStatus === 'done' ? goal.completedAt || getTodayKey() : undefined;
    handleUpdateVisionGoal(goalId, {
      milestones: nextMilestones,
      status: nextStatus,
      completedAt,
    });
  };

  // Money handlers (manual entry only; never stores bank or card numbers or logins)
  const handleUpdateMoneySettings = useCallback(
    (patch: Partial<MoneySettings>) => {
      const nextValidated = validateMoneySettings({ ...moneySettings, ...patch });
      if (uid) {
        void runCloudWrite(
          () => fsMoneySettings.saveDefault(uid, nextValidated),
          'money settings'
        );
      } else {
        setLocalMoneySettings(nextValidated);
      }
    },
    [moneySettings, uid, setLocalMoneySettings, runCloudWrite]
  );

  const handleCreateMoneyTransaction = (input: MoneyTransactionInput) => {
    const amount = roundMoney(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const tx: MoneyTransaction = {
      id: makeId('mtx'),
      type: input.type === 'income' ? 'income' : 'expense',
      amount,
      category: (input.category || '').trim().slice(0, 60) || 'Other',
      ...(input.note && input.note.trim() ? { note: input.note.trim().slice(0, 300) } : {}),
      dateKey: input.dateKey || getTodayKey(),
      createdAt: new Date().toISOString(),
    };
    if (uid) {
      void runCloudWrite(() => fsMoneyTransactions.create(uid, tx), 'transaction');
    } else {
      setLocalMoneyTransactions((prev) => validateMoneyTransactions([tx, ...prev]));
    }
  };

  const handleUpdateMoneyTransaction = (id: string, patch: Partial<MoneyTransaction>) => {
    if (uid) {
      void runCloudWrite(() => fsMoneyTransactions.update(uid, id, patch), 'transaction');
    } else {
      setLocalMoneyTransactions((prev) =>
        validateMoneyTransactions(
          prev.map((tx) =>
            tx.id === id ? { ...tx, ...patch, updatedAt: new Date().toISOString() } : tx
          )
        )
      );
    }
  };

  const handleDeleteMoneyTransaction = (id: string) => {
    if (uid) {
      void runCloudWrite(() => fsMoneyTransactions.remove(uid, id), 'transaction');
    } else {
      setLocalMoneyTransactions((prev) => prev.filter((tx) => tx.id !== id));
    }
  };

  const handleCreateSavingsGoal = (input: MoneySavingsGoalInput) => {
    const cleanTitle = input.title.trim().slice(0, 160);
    const targetAmount = roundMoney(input.targetAmount);
    if (!cleanTitle || !Number.isFinite(targetAmount) || targetAmount <= 0) return;
    const goal: MoneySavingsGoal = {
      id: makeId('mgoal'),
      title: cleanTitle,
      targetAmount,
      savedAmount: 0,
      ...(input.targetDate ? { targetDate: input.targetDate } : {}),
      ...(input.monthlySavingAmount && input.monthlySavingAmount > 0
        ? { monthlySavingAmount: roundMoney(input.monthlySavingAmount) }
        : {}),
      createdAt: new Date().toISOString(),
    };
    if (uid) {
      void runCloudWrite(() => fsMoneySavingsGoals.create(uid, goal), 'savings goal');
    } else {
      setLocalMoneySavingsGoals((prev) => validateMoneySavingsGoals([...prev, goal]));
    }
  };

  const handleUpdateSavingsGoal = (id: string, patch: Partial<MoneySavingsGoal>) => {
    if (uid) {
      void runCloudWrite(() => fsMoneySavingsGoals.update(uid, id, patch), 'savings goal');
    } else {
      setLocalMoneySavingsGoals((prev) =>
        validateMoneySavingsGoals(
          prev.map((g) =>
            g.id === id ? { ...g, ...patch, updatedAt: new Date().toISOString() } : g
          )
        )
      );
    }
  };

  const handleDeleteSavingsGoal = (id: string) => {
    if (uid) {
      void runCloudWrite(() => fsMoneySavingsGoals.remove(uid, id), 'savings goal');
    } else {
      setLocalMoneySavingsGoals((prev) => prev.filter((g) => g.id !== id));
    }
  };

  const handleRecordSavingsEntry = (
    goalId: string,
    kind: MoneySavingsEntryKind,
    amount: number,
    dateKey: string,
    note?: string
  ) => {
    const goal = moneySavingsGoals.find((g) => g.id === goalId);
    if (!goal) return;
    const rawAmount = roundMoney(amount);

    const entryId = makeId('msave');
    const safeDate = dateKey || getTodayKey();
    const cleanNote = note && note.trim() ? note.trim().slice(0, 200) : undefined;

    if (uid) {
      const validation = validateSavingsGoalEntry(
        goal,
        kind,
        rawAmount,
        moneySettings.currencySymbol
      );
      if (!validation.valid) {
        if (validation.error) {
          showToast({
            message: validation.error,
            variant: 'error',
            dedupeKey: `savings-withdraw-error:${goalId}`,
          });
        }
        return;
      }
      void runCloudWrite(
        () =>
          fsMoneySavingsGoals.recordEntry(
            uid,
            goal,
            kind,
            validation.amount,
            safeDate,
            entryId,
            cleanNote
          ),
        'savings entry'
      );
    } else {
      const effectiveAmount =
        kind === 'withdraw' ? Math.min(rawAmount, Math.max(0, goal.savedAmount)) : rawAmount;
      if (!Number.isFinite(effectiveAmount) || effectiveAmount <= 0) return;
      const nextSavedAmount =
        kind === 'add'
          ? roundMoney(goal.savedAmount + effectiveAmount)
          : Math.max(0, roundMoney(goal.savedAmount - effectiveAmount));
      const newEntry: MoneySavingsEntry = {
        id: entryId,
        goalId,
        kind,
        amount: effectiveAmount,
        dateKey: safeDate,
        ...(cleanNote ? { note: cleanNote } : {}),
        createdAt: new Date().toISOString(),
      };
      setLocalMoneySavingsEntries((prev) => validateMoneySavingsEntries([newEntry, ...prev]));
      setLocalMoneySavingsGoals((prev) =>
        validateMoneySavingsGoals(
          prev.map((g) =>
            g.id === goalId
              ? { ...g, savedAmount: nextSavedAmount, updatedAt: new Date().toISOString() }
              : g
          )
        )
      );
    }
  };

  const handleCreateDue = (input: MoneyDueInput) => {
    const personName = input.personName.trim().slice(0, 120);
    const amount = roundMoney(input.amount);
    if (!personName || !Number.isFinite(amount) || amount <= 0) return;
    const due: MoneyDueItem = {
      id: makeId('mdue'),
      personName,
      direction: input.direction === 'borrowed' ? 'borrowed' : 'lent',
      amount,
      dateKey: input.dateKey || getTodayKey(),
      ...(input.note && input.note.trim() ? { note: input.note.trim().slice(0, 300) } : {}),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    if (uid) {
      void runCloudWrite(() => fsMoneyDues.create(uid, due), 'due');
    } else {
      setLocalMoneyDues((prev) => validateMoneyDues([due, ...prev]));
    }
  };

  const handleUpdateDue = (id: string, patch: Partial<MoneyDueItem>) => {
    if (uid) {
      void runCloudWrite(() => fsMoneyDues.update(uid, id, patch), 'due');
    } else {
      setLocalMoneyDues((prev) =>
        validateMoneyDues(
          prev.map((d) =>
            d.id === id ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d
          )
        )
      );
    }
  };

  const handleToggleSettleDue = (id: string) => {
    const due = moneyDues.find((d) => d.id === id);
    if (!due) return;
    const nextStatus = due.status === 'settled' ? 'pending' : 'settled';
    const nextSettledDate = nextStatus === 'settled' ? getTodayKey() : undefined;
    handleUpdateDue(id, { status: nextStatus, settledDate: nextSettledDate });
  };

  const handleDeleteDue = (id: string) => {
    if (uid) {
      void runCloudWrite(() => fsMoneyDues.remove(uid, id), 'due');
    } else {
      setLocalMoneyDues((prev) => prev.filter((d) => d.id !== id));
    }
  };

  const handleCreateWishlistItem = (input: MoneyWishlistInput) => {
    const cleanName = input.name.trim().slice(0, 160);
    const estimatedPrice = roundMoney(input.estimatedPrice);
    if (!cleanName || !Number.isFinite(estimatedPrice) || estimatedPrice <= 0) return;
    const cleanLink = sanitizeMoneyLink(input.link);
    const item: MoneyWishlistItem = {
      id: makeId('mwish'),
      name: cleanName,
      estimatedPrice,
      ...(cleanLink ? { link: cleanLink } : {}),
      category: (input.category || '').trim().slice(0, 60) || 'Shopping',
      priority: input.priority,
      ...(input.notes && input.notes.trim() ? { notes: input.notes.trim().slice(0, 1000) } : {}),
      status: 'wanted',
      dateAdded: getTodayKey(),
      createdAt: new Date().toISOString(),
    };
    if (uid) {
      void runCloudWrite(() => fsMoneyWishlist.create(uid, item), 'wishlist item');
    } else {
      setLocalMoneyWishlist((prev) => validateMoneyWishlist([item, ...prev]));
    }
  };

  const handleUpdateWishlistItem = (id: string, patch: Partial<MoneyWishlistItem>) => {
    if (uid) {
      void runCloudWrite(() => fsMoneyWishlist.update(uid, id, patch), 'wishlist item');
    } else {
      setLocalMoneyWishlist((prev) =>
        validateMoneyWishlist(
          prev.map((w) =>
            w.id === id ? { ...w, ...patch, updatedAt: new Date().toISOString() } : w
          )
        )
      );
    }
  };

  const handleDeleteWishlistItem = (id: string) => {
    if (uid) {
      void runCloudWrite(() => fsMoneyWishlist.remove(uid, id), 'wishlist item');
    } else {
      setLocalMoneyWishlist((prev) => prev.filter((w) => w.id !== id));
    }
  };

  const handleMoveWishlistToSavings = (itemId: string) => {
    const item = moneyWishlist.find((w) => w.id === itemId);
    if (!item || item.status === 'saving' || item.status === 'bought') return;
    const goal: MoneySavingsGoal = {
      id: makeId('mgoal'),
      title: item.name.slice(0, 160),
      targetAmount: item.estimatedPrice,
      savedAmount: 0,
      wishlistItemId: item.id,
      createdAt: new Date().toISOString(),
    };
    if (uid) {
      void runCloudWrite(() => fsMoneyWishlist.moveToSavings(uid, item, goal), 'wishlist item');
    } else {
      setLocalMoneySavingsGoals((prev) => validateMoneySavingsGoals([...prev, goal]));
      setLocalMoneyWishlist((prev) =>
        validateMoneyWishlist(
          prev.map((w) =>
            w.id === itemId
              ? {
                  ...w,
                  status: 'saving',
                  savingsGoalId: goal.id,
                  updatedAt: new Date().toISOString(),
                }
              : w
          )
        )
      );
    }
  };

  const handleMarkWishlistBought = (itemId: string) => {
    const item = moneyWishlist.find((w) => w.id === itemId);
    if (!item || item.status === 'bought') return;
    const today = getTodayKey();
    const cool = getCoolingOffStatus(item.dateAdded, moneySettings.coolingOffDays, today);
    if (!cool.canBuy) return;

    const tx: MoneyTransaction = {
      id: makeId('mtx'),
      type: 'expense',
      amount: item.estimatedPrice,
      category: item.category || 'Shopping',
      note: `Wishlist: ${item.name}`.slice(0, 300),
      dateKey: today,
      wishlistItemId: item.id,
      createdAt: new Date().toISOString(),
    };

    if (uid) {
      void runCloudWrite(
        () => fsMoneyWishlist.markBought(uid, item, tx, today),
        'wishlist item'
      );
    } else {
      setLocalMoneyTransactions((prev) => validateMoneyTransactions([tx, ...prev]));
      setLocalMoneyWishlist((prev) =>
        validateMoneyWishlist(
          prev.map((w) =>
            w.id === itemId
              ? {
                  ...w,
                  status: 'bought',
                  boughtDate: today,
                  expenseTxId: tx.id,
                  updatedAt: new Date().toISOString(),
                }
              : w
          )
        )
      );
    }
  };

  const resetLocalDataToFreshDefaults = useCallback(() => {
    const freshChapters = [buildMigratedDropYearChapter(null)];
    if (typeof window !== 'undefined') {
      resetLocalWorkspaceStorage(window.localStorage, {
        tasks: INITIAL_TASKS,
        habits: INITIAL_HABITS,
        focusSessions: INITIAL_FOCUS_SESSIONS,
        focusSettings: DEFAULT_FOCUS_SETTINGS,
        focusDailyGoal: DEFAULT_FOCUS_DAILY_GOAL,
        chapters: freshChapters,
        lifeProfile: DEFAULT_LIFE_PROFILE,
        areaSettings: DEFAULT_AREA_SETTINGS,
        bodySettings: DEFAULT_BODY_SETTINGS,
        moneySettings: DEFAULT_MONEY_SETTINGS,
      });
    }
    setLocalTasks(INITIAL_TASKS);
    setLocalHabits(INITIAL_HABITS);
    setLocalFocusSessions(INITIAL_FOCUS_SESSIONS);
    setLocalFocusSettings(DEFAULT_FOCUS_SETTINGS);
    setLocalFocusDailyGoal(DEFAULT_FOCUS_DAILY_GOAL);
    setLocalChapters(freshChapters);
    setLocalLifeProfile(DEFAULT_LIFE_PROFILE);
    setLocalMoodRatings([]);
    setLocalAreaSettings(DEFAULT_AREA_SETTINGS);
    setLocalCountdowns([]);
    setLocalBodyLogs([]);
    setLocalBodySettings(DEFAULT_BODY_SETTINGS);
    setLocalJournalDocs([]);
    setLocalJournalStats([]);
    setLocalYearlyThemes([]);
    setLocalVisionGoals([]);
    setLocalMoneySettings(DEFAULT_MONEY_SETTINGS);
    setLocalMoneyTransactions([]);
    setLocalMoneySavingsGoals([]);
    setLocalMoneySavingsEntries([]);
    setLocalMoneyDues([]);
    setLocalMoneyWishlist([]);
    setLocalPlannerBlocks([]);
    setLocalPlannerTemplates([]);
    setReminderRecords([]);
  }, [
    setLocalTasks,
    setLocalHabits,
    setLocalFocusSessions,
    setLocalFocusSettings,
    setLocalFocusDailyGoal,
    setLocalChapters,
    setLocalLifeProfile,
    setLocalMoodRatings,
    setLocalAreaSettings,
    setLocalCountdowns,
    setLocalBodyLogs,
    setLocalBodySettings,
    setLocalJournalDocs,
    setLocalJournalStats,
    setLocalYearlyThemes,
    setLocalVisionGoals,
    setLocalMoneySettings,
    setLocalMoneyTransactions,
    setLocalMoneySavingsGoals,
    setLocalMoneySavingsEntries,
    setLocalMoneyDues,
    setLocalMoneyWishlist,
    setLocalPlannerBlocks,
    setLocalPlannerTemplates,
    setReminderRecords,
  ]);

  const clearTransientWorkspaceUiState = useCallback(() => {
    setJournalLiveEntries({});
    setJournalMonthTabIdsByYear({});
    setJournalDiagnosticsByYear({});
    setJournalSyncError(null);
    setJournalLastRefreshedAt(null);
    setLastFocusOutcome(null);
    setFocusPrefillLabel(null);
    setToastQueue([]);
    setEditingTask(null);
    setTaskModalOpen(false);
    setLocalImportModalOpen(false);
    setLocalImportDetection(null);
    setLocalImportError(null);
    setLocalImportProgress(null);
    processedFocusIdsRef.current.clear();
  }, []);

  const buildCurrentWorkspaceSnapshot = useCallback(
    (): CadenceWorkspaceSnapshot => ({
      settings: appSettings,
      focusSettings: {
        ...focusSettings,
        activeSession: null,
      },
      focusDailyGoal: localFocusDailyGoal,
      lifeProfile,
      areaSettings,
      bodySettings,
      moneySettings,
      tasks,
      habits,
      focusSessions,
      moodRatings,
      chapters,
      countdowns,
      bodyLogs,
      journalDocs,
      journalStats,
      yearlyThemes,
      visionGoals,
      moneyTransactions,
      moneySavingsGoals,
      moneySavingsEntries,
      moneyDues,
      moneyWishlist,
    }),
    [
      appSettings,
      focusSettings,
      localFocusDailyGoal,
      lifeProfile,
      areaSettings,
      bodySettings,
      moneySettings,
      tasks,
      habits,
      focusSessions,
      moodRatings,
      chapters,
      countdowns,
      bodyLogs,
      journalDocs,
      journalStats,
      yearlyThemes,
      visionGoals,
      moneyTransactions,
      moneySavingsGoals,
      moneySavingsEntries,
      moneyDues,
      moneyWishlist,
    ]
  );

  const handleResetWorkspace = useCallback(
    async (
      onProgress?: (progress: WorkspaceResetProgress) => void,
      options?: {
        skipBackupDownload?: boolean;
        existingBackupFilename?: string | null;
        onBackupDownloaded?: (filename: string) => void;
      }
    ): Promise<{ backupFilename: string }> => {
      debouncedWritesRef.current?.cancelKey('activeIntention');

      return executeSafeWorkspaceReset({
        getWorkspaceSnapshot: buildCurrentWorkspaceSnapshot,
        skipBackupDownload: options?.skipBackupDownload,
        existingBackupFilename: options?.existingBackupFilename,
        onBackupDownloaded: (exportedIso, filename) => {
          writeLastBackupAt(exportedIso, uid);
          setLastBackupAt(exportedIso);
          options?.onBackupDownloaded?.(filename);
        },
        onErrorToast: (message) => {
          showToast({
            message,
            variant: 'error',
            dedupeKey: 'workspace-reset-error',
            durationMs: DEFAULT_TOAST_DURATION_MS,
          });
        },
        runReset: async () => {
          if (uid) {
            let cloudError: unknown = null;
            const ok = await runCloudWrite(async () => {
              try {
                return await resetUserWorkspaceInFirestore(uid, { onProgress });
              } catch (err) {
                cloudError = err;
                throw err;
              }
            }, 'workspace reset');
            if (!ok) {
              throw cloudError ?? new Error('Cloud workspace reset failed.');
            }
            setCloudFocusSettings([]);
            resetLocalDataToFreshDefaults();
            preMirrorLocalSettingsRef.current = null;
            writeSettingsOwnerUid(uid);
            setSettingsOwnerUid(uid);
            evaluatedLocalImportUidRef.current = uid;
            markLocalImportCompleted(uid);
          } else {
            onProgress?.({
              phase: 'deleting',
              completedOps: 1,
              totalOps: 2,
              percent: 55,
            });
            resetLocalDataToFreshDefaults();
            onProgress?.({
              phase: 'finalizing',
              completedOps: 2,
              totalOps: 2,
              percent: 100,
            });
          }

          clearTransientWorkspaceUiState();
          showToast({
            message: 'Workspace reset cleanly. Your app settings were kept.',
            variant: 'success',
            durationMs: DEFAULT_TOAST_DURATION_MS,
          });
        },
      });
    },
    [
      uid,
      buildCurrentWorkspaceSnapshot,
      runCloudWrite,
      resetLocalDataToFreshDefaults,
      clearTransientWorkspaceUiState,
      showToast,
    ]
  );

  const handleExportWorkspace = () => {
    const now = new Date();
    const serialized = serializeWorkspaceBackup(buildCurrentWorkspaceSnapshot(), now);
    const blob = new Blob([serialized], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildBackupFilename(getTodayKey());
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    const exportedIso = now.toISOString();
    writeLastBackupAt(exportedIso, uid);
    setLastBackupAt(exportedIso);
  };

  const handlePreviewBackupFile = useCallback(
    async (file: File): Promise<BackupParseResult> => {
      if (file.size > MAX_BACKUP_FILE_BYTES) {
        return {
          ok: false,
          error: `Backup file is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Maximum allowed size is ${Math.round(
            MAX_BACKUP_FILE_BYTES / (1024 * 1024)
          )} MB.`,
        };
      }
      const text = await file.text();
      const snapshot = buildCurrentWorkspaceSnapshot();
      const hasSavedDailyGoal =
        typeof window !== 'undefined' &&
        window.localStorage.getItem(DAILY_GOAL_STORAGE_KEY) !== null;
      const singletonPresence = uid
        ? {
            settings: cloudAppSettings.some((s) => s.id === 'default'),
            focusSettings: cloudFocusSettings.some((f) => f.id === 'default'),
            focusDailyGoal: hasSavedDailyGoal,
            lifeProfile: cloudProfiles.some((p) => p.id === 'default'),
            areaSettings: cloudAreaSettings.some((a) => a.id === 'default'),
            bodySettings: cloudBodySettings.some((b) => b.id === 'default'),
            moneySettings: cloudMoneySettings.some((m) => m.id === 'default'),
          }
        : {
            focusSettings:
              typeof window !== 'undefined' &&
              window.localStorage.getItem('cadence_focus_settings') !== null,
            focusDailyGoal: hasSavedDailyGoal,
          };
      return parseAndPreviewBackup(
        { text, byteSize: file.size, fileName: file.name },
        snapshot,
        singletonPresence
      );
    },
    [
      buildCurrentWorkspaceSnapshot,
      uid,
      cloudAppSettings,
      cloudFocusSettings,
      cloudProfiles,
      cloudAreaSettings,
      cloudBodySettings,
      cloudMoneySettings,
    ]
  );

  const handleExecuteBackupImport = useCallback(
    async (
      preview: BackupImportPreview,
      overwriteDuplicates: boolean,
      onProgress: (progress: BackupImportProgress) => void
    ): Promise<BackupImportSummary> => {
      return executeSafeBackupImport({
        overwriteDuplicates,
        getWorkspaceSnapshot: buildCurrentWorkspaceSnapshot,
        onBackupDownloaded: (exportedIso) => {
          writeLastBackupAt(exportedIso, uid);
          setLastBackupAt(exportedIso);
        },
        onErrorToast: (message) => {
          showToast({
            message,
            variant: 'error',
            durationMs: DEFAULT_TOAST_DURATION_MS,
          });
        },
        runImport: async () => {
          if (uid) {
            debouncedWritesRef.current?.cancelKey('appSettings');
            debouncedWritesRef.current?.cancelKey('activeIntention');
            return importWorkspaceBackupToFirestore(uid, preview, {
              overwriteDuplicates,
              existingFocusDailyGoal: localFocusDailyGoal,
              existingFocusDailyGoalStored:
                typeof window !== 'undefined' &&
                window.localStorage.getItem(DAILY_GOAL_STORAGE_KEY) !== null,
              onProgress,
              onApplyLocalAppSettings: (value, shouldApply) => {
                if (shouldApply && value) {
                  const merged = mergeSyncedAndLocalAppSettings(value, storedSettings);
                  setStoredSettings(merged);
                  setCloudAppSettings([
                    { ...extractSyncedAppSettings(merged), ownerId: uid, id: 'default' },
                  ]);
                  setSettingsOwnerUid(uid);
                  writeSettingsOwnerUid(uid);
                }
              },
              onApplyLocalFocusSettings: (value, shouldApply) => {
                if (shouldApply) {
                  const clean = validateFocusSettings({ ...value, activeSession: null });
                  setLocalFocusSettings(clean);
                  setCloudFocusSettings([{ ...clean, id: 'default' }]);
                }
              },
              onApplyLocalFocusDailyGoal: (value, shouldApply) => {
                if (shouldApply) {
                  setLocalFocusDailyGoal(validateFocusDailyGoal(value));
                }
              },
            });
          }

          const totalOps = Math.max(1, preview.totals.valid);
          onProgress({ phase: 'preparing', completedOps: 0, totalOps, percent: 15 });

          const { nextWorkspace, summary } = applyBackupMergeToWorkspace(
            buildCurrentWorkspaceSnapshot(),
            preview,
            overwriteDuplicates
          );

          onProgress({
            phase: 'writing',
            completedOps: Math.floor(totalOps * 0.7),
            totalOps,
            percent: 70,
          });

          setStoredSettings(validateAndMigrateSettings(nextWorkspace.settings));
          if (nextWorkspace.focusSettings !== undefined) {
            setLocalFocusSettings(
              validateFocusSettings({ ...nextWorkspace.focusSettings, activeSession: null })
            );
          }
          if (nextWorkspace.focusDailyGoal !== undefined) {
            setLocalFocusDailyGoal(validateFocusDailyGoal(nextWorkspace.focusDailyGoal));
          }
          setLocalLifeProfile(validateLifeProfile(nextWorkspace.lifeProfile));
          setLocalAreaSettings(validateAreaSettings(nextWorkspace.areaSettings));
          setLocalBodySettings(validateBodySettings(nextWorkspace.bodySettings));
          setLocalMoneySettings(validateMoneySettings(nextWorkspace.moneySettings));
          setLocalTasks(migrateTasks(nextWorkspace.tasks));
          setLocalHabits(validateAndMigrateHabits(nextWorkspace.habits));
          setLocalFocusSessions(validateAndMigrateFocusSessions(nextWorkspace.focusSessions));
          setLocalMoodRatings(validateMoodRatings(nextWorkspace.moodRatings));
          setLocalChapters(validateChapters(nextWorkspace.chapters));
          setLocalCountdowns(validateCountdowns(nextWorkspace.countdowns));
          setLocalBodyLogs(validateBodyLogs(nextWorkspace.bodyLogs));
          setLocalJournalDocs(validateJournalDocs(nextWorkspace.journalDocs));
          setLocalJournalStats(validateJournalStats(nextWorkspace.journalStats));
          setLocalYearlyThemes(validateYearlyThemes(nextWorkspace.yearlyThemes));
          setLocalVisionGoals(validateVisionGoals(nextWorkspace.visionGoals));
          setLocalMoneyTransactions(validateMoneyTransactions(nextWorkspace.moneyTransactions));
          setLocalMoneySavingsGoals(validateMoneySavingsGoals(nextWorkspace.moneySavingsGoals));
          setLocalMoneySavingsEntries(validateMoneySavingsEntries(nextWorkspace.moneySavingsEntries));
          setLocalMoneyDues(validateMoneyDues(nextWorkspace.moneyDues));
          setLocalMoneyWishlist(validateMoneyWishlist(nextWorkspace.moneyWishlist));

          onProgress({ phase: 'finalizing', completedOps: totalOps, totalOps, percent: 100 });
          return summary;
        },
      });
    },
    [
      uid,
      localFocusDailyGoal,
      buildCurrentWorkspaceSnapshot,
      showToast,
      storedSettings,
      setStoredSettings,
      setLocalFocusSettings,
      setLocalFocusDailyGoal,
      setLocalLifeProfile,
      setLocalAreaSettings,
      setLocalBodySettings,
      setLocalMoneySettings,
      setLocalTasks,
      setLocalHabits,
      setLocalFocusSessions,
      setLocalMoodRatings,
      setLocalChapters,
      setLocalCountdowns,
      setLocalBodyLogs,
      setLocalJournalDocs,
      setLocalJournalStats,
      setLocalYearlyThemes,
      setLocalVisionGoals,
      setLocalMoneyTransactions,
      setLocalMoneySavingsGoals,
      setLocalMoneySavingsEntries,
      setLocalMoneyDues,
      setLocalMoneyWishlist,
    ]
  );

  // Track signed-out anonymous settings before cloud mirror overwrites storedSettings
  useEffect(() => {
    if (!uid && !settingsOwnerUid) {
      preMirrorLocalSettingsRef.current = storedSettings;
    } else if (!uid && settingsOwnerUid) {
      preMirrorLocalSettingsRef.current = null;
    }
  }, [uid, settingsOwnerUid, storedSettings]);

  const allCloudImportDataLoaded = Boolean(
    uid &&
      cloudReadyState.uid === uid &&
      REQUIRED_CLOUD_IMPORT_KEYS.every((key) => cloudReadyState.loaded[key] === true)
  );

  const localWorkspaceSnapshot = useMemo(
    (): CadenceWorkspaceSnapshot => ({
      settings: preMirrorLocalSettingsRef.current ?? storedSettings,
      focusSettings: {
        ...localFocusSettings,
        activeSession: null,
      },
      focusDailyGoal: localFocusDailyGoal,
      lifeProfile: localLifeProfile,
      areaSettings: localAreaSettings,
      bodySettings: localBodySettings,
      moneySettings: localMoneySettings,
      tasks: localTasks,
      habits: localHabits,
      focusSessions: localFocusSessions,
      moodRatings: localMoodRatings,
      chapters: localChapters,
      countdowns: localCountdowns,
      bodyLogs: localBodyLogs,
      journalDocs: localJournalDocs,
      journalStats: localJournalStats,
      yearlyThemes: localYearlyThemes,
      visionGoals: localVisionGoals,
      moneyTransactions: localMoneyTransactions,
      moneySavingsGoals: localMoneySavingsGoals,
      moneySavingsEntries: localMoneySavingsEntries,
      moneyDues: localMoneyDues,
      moneyWishlist: localMoneyWishlist,
    }),
    [
      storedSettings,
      localFocusSettings,
      localFocusDailyGoal,
      localLifeProfile,
      localAreaSettings,
      localBodySettings,
      localMoneySettings,
      localTasks,
      localHabits,
      localFocusSessions,
      localMoodRatings,
      localChapters,
      localCountdowns,
      localBodyLogs,
      localJournalDocs,
      localJournalStats,
      localYearlyThemes,
      localVisionGoals,
      localMoneyTransactions,
      localMoneySavingsGoals,
      localMoneySavingsEntries,
      localMoneyDues,
      localMoneyWishlist,
    ]
  );

  const cloudWorkspaceSnapshotForImport = useMemo(
    (): CadenceWorkspaceSnapshot => ({
      settings: appSettings,
      focusSettings: {
        ...focusSettings,
        activeSession: null,
      },
      focusDailyGoal: localFocusDailyGoal,
      lifeProfile: cloudProfiles[0] ?? DEFAULT_LIFE_PROFILE,
      areaSettings: cloudAreaSettings[0] ?? DEFAULT_AREA_SETTINGS,
      bodySettings: cloudBodySettings[0] ?? DEFAULT_BODY_SETTINGS,
      moneySettings: cloudMoneySettings[0] ?? DEFAULT_MONEY_SETTINGS,
      tasks: cloudTasks,
      habits: cloudHabits,
      focusSessions: cloudFocusSessions,
      moodRatings: cloudMoodRatings,
      chapters: cloudChapters,
      countdowns: cloudCountdowns,
      bodyLogs: cloudBodyLogs,
      journalDocs: cloudJournalDocs,
      journalStats: cloudJournalStats,
      yearlyThemes: cloudYearlyThemes,
      visionGoals: cloudVisionGoals,
      moneyTransactions: cloudMoneyTransactions,
      moneySavingsGoals: cloudMoneySavingsGoals,
      moneySavingsEntries: cloudMoneySavingsEntries,
      moneyDues: cloudMoneyDues,
      moneyWishlist: cloudMoneyWishlist,
    }),
    [
      appSettings,
      focusSettings,
      localFocusDailyGoal,
      cloudProfiles,
      cloudAreaSettings,
      cloudBodySettings,
      cloudMoneySettings,
      cloudTasks,
      cloudHabits,
      cloudFocusSessions,
      cloudMoodRatings,
      cloudChapters,
      cloudCountdowns,
      cloudBodyLogs,
      cloudJournalDocs,
      cloudJournalStats,
      cloudYearlyThemes,
      cloudVisionGoals,
      cloudMoneyTransactions,
      cloudMoneySavingsGoals,
      cloudMoneySavingsEntries,
      cloudMoneyDues,
      cloudMoneyWishlist,
    ]
  );

  const cloudSingletonPresenceForImport = useMemo(
    () => ({
      settings: cloudAppSettings.some((s) => s.id === 'default'),
      focusSettings: cloudFocusSettings.some((f) => f.id === 'default'),
      lifeProfile: cloudProfiles.some((p) => p.id === 'default'),
      areaSettings: cloudAreaSettings.some((a) => a.id === 'default'),
      bodySettings: cloudBodySettings.some((b) => b.id === 'default'),
      moneySettings: cloudMoneySettings.some((m) => m.id === 'default'),
    }),
    [
      cloudAppSettings,
      cloudFocusSettings,
      cloudProfiles,
      cloudAreaSettings,
      cloudBodySettings,
      cloudMoneySettings,
    ]
  );

  // Check once per sign-in (after cloud data finishes loading) if local device data needs import
  useEffect(() => {
    if (!uid || !user) {
      evaluatedLocalImportUidRef.current = null;
      setLocalImportModalOpen(false);
      setLocalImportDetection(null);
      setLocalImportError(null);
      setLocalImportProgress(null);
      setLocalImportInProgress(false);
      return;
    }
    if (!allCloudImportDataLoaded) {
      return;
    }
    if (evaluatedLocalImportUidRef.current === uid) {
      return;
    }
    evaluatedLocalImportUidRef.current = uid;

    const detection = detectLocalUserDataForImport({
      localSnapshot: localWorkspaceSnapshot,
      cloudSnapshot: cloudWorkspaceSnapshotForImport,
      cloudSingletons: cloudSingletonPresenceForImport,
      localSettingsOwnerUid: preMirrorLocalSettingsRef.current ? null : settingsOwnerUid,
      uid,
    });

    if (shouldPromptLocalImport(uid, detection)) {
      setLocalImportDetection(detection);
      setLocalImportError(null);
      setLocalImportProgress(null);
      setLocalImportModalOpen(true);
    }
  }, [
    uid,
    user,
    allCloudImportDataLoaded,
    localWorkspaceSnapshot,
    cloudWorkspaceSnapshotForImport,
    cloudSingletonPresenceForImport,
    settingsOwnerUid,
  ]);

  const handleConfirmLocalImport = useCallback(async () => {
    if (!uid || !localImportDetection || localImportInProgress) return;
    setLocalImportInProgress(true);
    setLocalImportError(null);
    setLocalImportProgress({ phase: 'preparing', completedOps: 0, totalOps: 1, percent: 5 });

    const serialized = JSON.stringify(localImportDetection.importPayload);
    const parsed = parseAndPreviewBackup(
      { text: serialized, fileName: 'local-device-data.json' },
      cloudWorkspaceSnapshotForImport,
      cloudSingletonPresenceForImport
    );

    if (!parsed.ok) {
      setLocalImportInProgress(false);
      setLocalImportProgress(null);
      setLocalImportError(parsed.error);
      showToast({
        message: `Unable to import local data: ${parsed.error}`,
        variant: 'error',
        durationMs: DEFAULT_TOAST_DURATION_MS,
      });
      return;
    }

    let importedSummary: BackupImportSummary | null = null;
    const ok = await runCloudWrite(async () => {
      debouncedWritesRef.current?.cancelKey('appSettings');
      importedSummary = await importWorkspaceBackupToFirestore(uid, parsed.preview, {
        overwriteDuplicates: false,
        onProgress: setLocalImportProgress,
        onApplyLocalAppSettings: (value, shouldApply) => {
          if (shouldApply && value) {
            const merged = mergeSyncedAndLocalAppSettings(value, storedSettings);
            setStoredSettings(merged);
            setCloudAppSettings([
              { ...extractSyncedAppSettings(merged), ownerId: uid, id: 'default' },
            ]);
            setSettingsOwnerUid(uid);
            writeSettingsOwnerUid(uid);
          }
        },
      });
      return importedSummary;
    }, 'local data import');

    setLocalImportInProgress(false);

    if (!ok || !importedSummary) {
      setLocalImportError(
        'Import could not complete. Your local data is still saved on this device—you can retry or download a backup.'
      );
      return;
    }

    markLocalImportCompleted(uid);
    setLocalImportModalOpen(false);
    setLocalImportDetection(null);
    setLocalImportProgress(null);

    const summary: BackupImportSummary = importedSummary;
    const importedTotal = summary.createdCount;
    const keptTotal = summary.keptExistingCount;
    const countLabel = `${importedTotal} ${importedTotal === 1 ? 'item' : 'items'}`;
    const message =
      keptTotal > 0
        ? `Imported ${countLabel} to your account (${keptTotal} existing cloud ${
            keptTotal === 1 ? 'item' : 'items'
          } kept).`
        : `Imported ${countLabel} to your account (${localImportDetection.summaryText}).`;

    showToast({
      message,
      variant: 'success',
      durationMs: DEFAULT_TOAST_DURATION_MS,
    });
  }, [
    uid,
    localImportDetection,
    localImportInProgress,
    cloudWorkspaceSnapshotForImport,
    cloudSingletonPresenceForImport,
    storedSettings,
    setStoredSettings,
    runCloudWrite,
    showToast,
  ]);

  const handleDownloadLocalBackupFromPrompt = useCallback((): boolean => {
    try {
      const now = new Date();
      const serialized = serializeWorkspaceBackup(localWorkspaceSnapshot, now);
      const filename = buildBackupFilename(getTodayKey());
      triggerBackupJsonDownload(serialized, filename);
      const exportedIso = now.toISOString();
      writeLastBackupAt(exportedIso, uid);
      setLastBackupAt(exportedIso);
      return true;
    } catch (err) {
      showToast({
        message:
          err instanceof Error
            ? `Couldn't download local backup: ${err.message}`
            : "Couldn't download local backup.",
        variant: 'error',
        durationMs: DEFAULT_TOAST_DURATION_MS,
      });
      return false;
    }
  }, [localWorkspaceSnapshot, uid, showToast]);

  const handleDismissLocalImport = useCallback(() => {
    if (localImportInProgress) return;
    if (uid && localImportDetection) {
      markLocalImportDismissed(uid, localImportDetection.fingerprint);
    }
    setLocalImportModalOpen(false);
    setLocalImportDetection(null);
    setLocalImportError(null);
    setLocalImportProgress(null);
  }, [localImportInProgress, uid, localImportDetection]);

  const openNewTaskModal = () => {
    setEditingTask(null);
    setTaskModalOpen(true);
  };

  const openEditTaskModal = (task: TaskItem) => {
    setEditingTask(task);
    setTaskModalOpen(true);
  };

  const pendingTaskCount = tasks.filter((t) => !t.completed).length;

  const userFirstName =
    user?.displayName?.trim().split(/\s+/)[0] ||
    user?.email?.split('@')[0] ||
    null;

  return (
    <div
      className={`cadence-shell min-h-screen flex bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100 relative ${
        styleCrossFading ? 'style-crossfade' : ''
      }`}
    >
      <SkipLink />
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {viewAnnouncement}
      </div>
      {activeStyleDef.id === 'celestial' && (
        <CelestialBackdrop reducedMotion={appSettings.reducedMotion} />
      )}
      {activeStyleDef.id === 'motion-3d' && (
        <Motion3DBackdrop reducedMotion={appSettings.reducedMotion} />
      )}

      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        isDark={isDark}
        supportedModes={activeStyleDef.supportedModes}
        onToggleTheme={() => handleUpdateSettings({ colorMode: isDark ? 'light' : 'dark' })}
        pendingCount={pendingTaskCount}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleSidebarCollapse}
        user={user}
        isSigningIn={isSigningIn}
        onSignIn={() => void handleGoogleSignIn()}
        onSignOut={() => void handleGoogleSignOut()}
      />

      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        <Header
          activeView={activeView}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          reminders={reminderRecords}
          unreadCount={unreadReminderCount}
          timeFormat={appSettings.timeFormat}
          onOpenReminderTask={openReminderTask}
          onMarkAllRemindersRead={() =>
            setReminderRecords((prev) => prev.map((r) => ({ ...r, read: true })))
          }
          onDismissReminder={(triggerKey) => {
            setReminderRecords((prev) => prev.filter((r) => r.triggerKey !== triggerKey));
            setToastQueue((prev) => prev.filter((t) => t.triggerKey !== triggerKey));
          }}
          onClearAllReminders={() => {
            setReminderRecords([]);
            setToastQueue([]);
          }}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className="cadence-main flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-8 py-6 sm:py-8"
        >
          <ErrorBoundary
            inline
            resetKey={`${activeView}:${selectedArea ?? ''}`}
            fallbackTitle="Unable to display this section"
          >
            <div
              key={
                activeView === DashboardView.Home && selectedArea
                  ? `area-${selectedArea}`
                  : activeView
              }
              className="tab-transition-enter cadence-stack space-y-6"
            >
              {activeView === DashboardView.Home && selectedArea !== null && (
                <AreaDetailView
                  areaId={selectedArea}
                  pulses={areaPulses}
                  tasks={tasks}
                  habits={habits}
                  focusSessions={focusSessions}
                  moodRatings={moodRatings}
                  journalStats={journalStats}
                  settings={appSettings}
                  areaSettings={areaSettings}
                  onSelectArea={setSelectedArea}
                  onBackHome={() => setSelectedArea(null)}
                  onToggleTask={handleToggleTask}
                  onEditTask={openEditTaskModal}
                  onToggleHabitDay={handleToggleHabitDay}
                  onNavigate={handleSelectView}
                />
              )}

              {activeView === DashboardView.Home && selectedArea === null && (
                <HomeView
                  tasks={tasks}
                  habits={habits}
                  focusSessions={focusSessions}
                  settings={appSettings}
                  activeChapter={activeChapter}
                  lifeProfile={lifeProfile}
                  areaSettings={areaSettings}
                  moodRatings={moodRatings}
                  countdowns={countdowns}
                  plannerBlocks={plannerBlocks}
                  bodyLogs={bodyLogs}
                  journalStats={journalStats}
                  journalDocs={journalDocs}
                  journalMonthTabIdsByYear={journalMonthTabIdsByYear}
                  userFirstName={userFirstName}
                  chapters={chapters}
                  onToggleTask={handleToggleTask}
                  onToggleHabitDay={handleToggleHabitDay}
                  onSetMoodRating={handleSetMoodRating}
                  onSelectArea={setSelectedArea}
                  onNavigate={handleSelectView}
                  onOpenLifeChapters={handleOpenLifeChapters}
                  onOpenMonthlyReport={handleOpenMonthlyReport}
                />
              )}

              {activeView === DashboardView.Planner && (
                <PlannerView
                  plannerBlocks={plannerBlocks}
                  plannerTemplates={plannerTemplates}
                  tasks={tasks}
                  focusSessions={focusSessions}
                  areaSettings={areaSettings}
                  countdowns={countdowns}
                  settings={appSettings}
                  onCreateBlock={handleCreatePlannerBlock}
                  onUpdateBlock={handleUpdatePlannerBlock}
                  onDeleteBlock={handleDeletePlannerBlock}
                  onApplyBlockBatch={handleApplyPlannerBlockBatch}
                  onCreateTemplate={handleCreatePlannerTemplate}
                  onUpdateTemplate={handleUpdatePlannerTemplate}
                  onDeleteTemplate={handleDeletePlannerTemplate}
                  onStartFocusFromBlock={handleStartFocusFromPlannerBlock}
                />
              )}

              {activeView === DashboardView.Life && (
                <LifeView
                  lifeProfile={lifeProfile}
                  chapters={chapters}
                  countdowns={countdowns}
                  moodRatings={moodRatings}
                  yearlyThemes={yearlyThemes}
                  visionGoals={visionGoals}
                  activeSubTab={lifeSubTab}
                  onSelectSubTab={setLifeSubTab}
                  onSetMoodRating={handleSetMoodRating}
                  onAddChapter={handleAddChapter}
                  onUpdateChapter={handleUpdateChapter}
                  onDeleteChapter={handleDeleteChapter}
                  onAddCountdown={handleAddCountdown}
                  onUpdateCountdown={handleUpdateCountdown}
                  onTogglePinCountdown={handleTogglePinCountdown}
                  onDeleteCountdown={handleDeleteCountdown}
                  onSaveYearlyTheme={handleSaveYearlyTheme}
                  onDeleteYearlyTheme={handleDeleteYearlyTheme}
                  onCreateVisionGoal={handleCreateVisionGoal}
                  onUpdateVisionGoal={handleUpdateVisionGoal}
                  onDeleteVisionGoal={handleDeleteVisionGoal}
                  onMoveReorderVisionGoal={handleMoveReorderVisionGoal}
                  onToggleBucketGoal={handleToggleBucketGoal}
                  onToggleVisionMilestone={handleToggleVisionMilestone}
                  onNavigate={handleSelectView}
                />
              )}

              {activeView === DashboardView.Body && (
                <BodyView
                  bodyLogs={bodyLogs}
                  bodySettings={bodySettings}
                  onUpsertBodyLog={handleUpsertBodyLog}
                  onDeleteBodyLog={handleDeleteBodyLog}
                  onUpdateBodySettings={handleUpdateBodySettings}
                />
              )}

              {activeView === DashboardView.Money && (
                <MoneyView
                  transactions={moneyTransactions}
                  savingsGoals={moneySavingsGoals}
                  savingsEntries={moneySavingsEntries}
                  dues={moneyDues}
                  wishlist={moneyWishlist}
                  moneySettings={moneySettings}
                  onUpdateMoneySettings={handleUpdateMoneySettings}
                  onCreateTransaction={handleCreateMoneyTransaction}
                  onUpdateTransaction={handleUpdateMoneyTransaction}
                  onDeleteTransaction={handleDeleteMoneyTransaction}
                  onCreateSavingsGoal={handleCreateSavingsGoal}
                  onUpdateSavingsGoal={handleUpdateSavingsGoal}
                  onDeleteSavingsGoal={handleDeleteSavingsGoal}
                  onRecordSavingsEntry={handleRecordSavingsEntry}
                  onCreateDue={handleCreateDue}
                  onUpdateDue={handleUpdateDue}
                  onToggleSettleDue={handleToggleSettleDue}
                  onDeleteDue={handleDeleteDue}
                  onCreateWishlistItem={handleCreateWishlistItem}
                  onUpdateWishlistItem={handleUpdateWishlistItem}
                  onDeleteWishlistItem={handleDeleteWishlistItem}
                  onMoveWishlistToSavings={handleMoveWishlistToSavings}
                  onMarkWishlistBought={handleMarkWishlistBought}
                />
              )}

              {activeView === DashboardView.Journal && (
                <JournalView
                  connectedDocs={journalDocs}
                  journalStats={journalStats}
                  liveEntries={journalLiveEntries}
                  monthTabIdsByYear={journalMonthTabIdsByYear}
                  diagnosticsByYear={journalDiagnosticsByYear}
                  isRefreshing={journalRefreshing}
                  syncError={journalSyncError}
                  authError={authError}
                  lastRefreshedAt={journalLastRefreshedAt}
                  hasGoogleToken={Boolean(accessToken)}
                  isSigningIn={isSigningIn}
                  onReconnectGoogle={() => void handleGoogleSignIn({ forceConsent: true })}
                  onRefresh={() => void refreshJournalDocs({ force: true })}
                  onConnectDoc={handleConnectJournalDoc}
                  onDisconnectDoc={handleDisconnectJournalDoc}
                />
              )}

              {activeView === DashboardView.Stats && (
                <StatsView
                  focusSessions={focusSessions}
                  tasks={tasks}
                  habits={habits}
                  bodyLogs={bodyLogs}
                  moodRatings={moodRatings}
                  journalStats={journalStats}
                  areaSettings={areaSettings}
                  reducedMotion={appSettings.reducedMotion}
                />
              )}

              {activeView === DashboardView.Reports && (
                <ReportsView
                  tasks={tasks}
                  habits={habits}
                  focusSessions={focusSessions}
                  moodRatings={moodRatings}
                  bodyLogs={bodyLogs}
                  journalStats={journalStats}
                  chapters={chapters}
                  areaSettings={areaSettings}
                  yearlyThemes={yearlyThemes}
                  moneyTransactions={moneyTransactions}
                  moneySavingsEntries={moneySavingsEntries}
                  moneyCurrency={moneySettings.currencySymbol}
                  selectedMonthKey={selectedReportMonthKey}
                  onSelectMonthKey={setSelectedReportMonthKey}
                />
              )}

              {activeView === DashboardView.Tasks && (
                <TasksView
                  tasks={tasks}
                  settings={appSettings}
                  onUpdateSettings={handleUpdateSettings}
                  onToggleTask={handleToggleTask}
                  onUpdateTask={handleUpdateTask}
                  onEditTask={openEditTaskModal}
                  onDeleteTask={handleDeleteTask}
                  onOpenNewTask={openNewTaskModal}
                  onOpenMultiAdd={() => {
                    setMultiAddInitialText('');
                    setMultiAddOpen(true);
                  }}
                  onOpenCategoryManager={() => setCategoryManagerOpen(true)}
                />
              )}

              {activeView === DashboardView.Focus && (
                <FocusView
                  focusSessions={focusSessions}
                  focusSettings={focusSettings}
                  tasks={tasks}
                  nowMs={focusNowMs}
                  lastOutcome={lastFocusOutcome}
                  notificationPermission={notificationPermission}
                  defaultFocusMinutes={appSettings.defaultFocusMinutes}
                  defaultFocusLabel={focusPrefillLabel ?? appSettings.defaultFocusLabel}
                  dailyGoalMinutes={localFocusDailyGoal}
                  style={appSettings.style}
                  reducedMotion={appSettings.reducedMotion}
                  onUpdateFocusSettings={handleUpdateFocusSettings}
                  onUpdateDailyGoal={(minutes) =>
                    setLocalFocusDailyGoal(validateFocusDailyGoal(minutes))
                  }
                  onStartFocusSession={handleStartFocusSession}
                  onUpdateActiveIntention={handleUpdateActiveIntention}
                  onStopStopwatchComplete={handleStopStopwatchComplete}
                  onGiveUpActiveSession={handleGiveUpActiveSession}
                  onExtendLastOutcome={handleExtendLastOutcome}
                  onDismissLastOutcome={() =>
                    setLastFocusOutcome((prev) => (prev ? { ...prev, dismissed: true } : null))
                  }
                  onContinueFromJustFive={handleContinueFromJustFive}
                  onUpdateSessionNote={handleUpdateFocusSessionNote}
                  onDeleteFocusSession={handleDeleteFocusSession}
                  onRequestNotificationPermission={handleRequestNotificationPermission}
                  onCompleteFocusSession={handleCompleteFocusSession}
                />
              )}

              {activeView === DashboardView.Habits && (
                <HabitsView
                  habits={habits}
                  style={appSettings.style}
                  reducedMotion={appSettings.reducedMotion}
                  onToggleHabitDay={handleToggleHabitDay}
                  onToggleHabitDate={handleToggleHabitDate}
                  onAddHabit={handleAddHabit}
                  onDeleteHabit={handleDeleteHabit}
                />
              )}

              {activeView === DashboardView.Settings && (
                <SettingsView
                  settings={appSettings}
                  tasks={tasks}
                  isDark={isDark}
                  notificationPermission={notificationPermission}
                  onRequestNotificationPermission={handleRequestNotificationPermission}
                  onUpdateSettings={handleUpdateSettings}
                  onAddCategory={handleAddCategory}
                  onUpdateCategory={handleUpdateCategory}
                  onReorderCategories={handleReorderCategories}
                  onDeleteCategory={handleDeleteCategory}
                  onResetSettings={handleResetSettings}
                  onResetWorkspace={handleResetWorkspace}
                  onExportWorkspace={handleExportWorkspace}
                  lastBackupAt={lastBackupAt}
                  onPreviewBackupFile={handlePreviewBackupFile}
                  onImportBackup={handleExecuteBackupImport}
                  lifeProfile={lifeProfile}
                  areaSettings={areaSettings}
                  moneySettings={moneySettings}
                  onUpdateLifeProfile={handleUpdateLifeProfile}
                  onUpdateAreaSettings={handleUpdateAreaSettings}
                  onUpdateMoneySettings={handleUpdateMoneySettings}
                  user={user}
                  hasWorkspaceToken={Boolean(accessToken)}
                  isSigningIn={isSigningIn}
                  onSignIn={() => void handleGoogleSignIn()}
                  onSignOut={() => void handleGoogleSignOut()}
                />
              )}
            </div>
          </ErrorBoundary>
        </main>
      </div>

      <OfflineBanner isCloudSignedIn={isCloudSignedIn} />

      <ReminderOverlay
        toasts={toastQueue}
        onOpenTask={openReminderTask}
        onDismissToast={(triggerKey) =>
          setToastQueue((prev) => prev.filter((t) => t.triggerKey !== triggerKey))
        }
      />

      <ToastViewport
        toasts={appToasts}
        reducedMotion={appSettings.reducedMotion}
        onDismiss={dismissToast}
      />

      <TaskModal
        isOpen={taskModalOpen}
        initialTask={editingTask}
        existingTasks={tasks}
        categories={appSettings.categories}
        defaultCategory={appSettings.defaultTaskCategory}
        defaultPriority={appSettings.defaultTaskPriority}
        timeFormat={appSettings.timeFormat}
        onOpenCategoryManager={() => setCategoryManagerOpen(true)}
        onClose={() => setTaskModalOpen(false)}
        onSave={handleSaveTaskModal}
      />

      <QuickMultiAddModal
        isOpen={multiAddOpen}
        initialText={multiAddInitialText}
        categories={appSettings.categories}
        defaultPriority={appSettings.defaultTaskPriority}
        existingTasks={tasks}
        onClose={() => setMultiAddOpen(false)}
        onSaveBatch={handleSaveMultiAddBatch}
      />

      <CategoryManagerModal
        isOpen={categoryManagerOpen}
        onClose={() => setCategoryManagerOpen(false)}
        categories={appSettings.categories}
        tasks={tasks}
        onAddCategory={handleAddCategory}
        onUpdateCategory={handleUpdateCategory}
        onReorderCategories={handleReorderCategories}
        onDeleteCategory={handleDeleteCategory}
      />

      <LocalImportModal
        isOpen={localImportModalOpen && Boolean(localImportDetection)}
        summaryText={localImportDetection?.summaryText ?? ''}
        breakdown={localImportDetection?.breakdown ?? []}
        isImporting={localImportInProgress}
        progress={localImportProgress}
        errorMessage={localImportError}
        onImport={handleConfirmLocalImport}
        onDownloadBackup={handleDownloadLocalBackupFromPrompt}
        onNotNow={handleDismissLocalImport}
      />
    </div>
  );
}
