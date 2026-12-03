import {
  AppSettings,
  DashboardView,
  DEFAULT_APP_SETTINGS,
} from '../types/dashboard';
import { validateAndMigrateSettings } from './taskUtils';
import { MAX_CATEGORIES } from './categoryUtils';

export const CADENCE_SETTINGS_STORAGE_KEY = 'cadence_settings';
export const CADENCE_SETTINGS_OWNER_UID_KEY = 'cadence_settings_owner_uid';
export const CADENCE_CATEGORY_OVERFLOW_NOTICE_KEY = 'cadence_category_overflow_notice_shown';

export const SYNCED_APP_SETTINGS_KEYS = [
  'style',
  'theme',
  'defaultView',
  'timeFormat',
  'defaultFocusMinutes',
  'defaultFocusLabel',
  'defaultTaskCategory',
  'defaultTaskPriority',
  'smartSortMode',
  'quickWinMinutes',
  'matrixImportantRule',
  'matrixUrgentDays',
  'categories',
  'showFocusChart',
  'showFocusTimer',
  'showScratchpad',
  'showGoogleCard',
  'notificationsEnabled',
  'defaultReminderOffset',
  'morningReminderTime',
  'deadlineHeadsUpEnabled',
  'autoRaisePriorityEnabled',
  'autoRaiseHighDays',
  'autoRaiseMediumDays',
  'defaultDurationEstimateMinutes',
  'plannerDayStart',
  'plannerDayEnd',
] as const;

export const DEVICE_LOCAL_APP_SETTINGS_KEYS = [
  'colorMode',
  'density',
  'highContrast',
  'reducedMotion',
  'notificationSoundEnabled',
] as const;

export type SyncedAppSettingsKey = (typeof SYNCED_APP_SETTINGS_KEYS)[number];
export type DeviceLocalAppSettingsKey = (typeof DEVICE_LOCAL_APP_SETTINGS_KEYS)[number];

export type SyncedAppSettings = Pick<AppSettings, SyncedAppSettingsKey>;
export type DeviceLocalAppSettings = Pick<AppSettings, DeviceLocalAppSettingsKey>;

const SYNCED_KEY_SET = new Set<string>(SYNCED_APP_SETTINGS_KEYS);

/**
 * Extracts and normalizes all synced app settings fields for Firestore persistence.
 * Ensures unknown/removed visual styles fall back to 'classic', categories stay within
 * security-rule bounds (1..30), and legacy landing tabs resolve to 'home'.
 */
const LEGACY_SYNCED_VIEWS = new Set<string>([
  'overview',
  'schedule',
  'notes',
  'workspace',
]);

export function extractSyncedAppSettings(raw: unknown): SyncedAppSettings {
  const validated = validateAndMigrateSettings(raw);
  const categories = validated.categories.slice(0, 30).map((cat) => ({
    id: cat.id.trim().slice(0, 128) || 'cat-item',
    name: cat.name.trim().slice(0, 60) || 'Work',
    icon: cat.icon.trim().slice(0, 60) || 'Folder',
    color: cat.color.trim().slice(0, 32) || '#2563eb',
  }));
  const defaultTaskCategory = categories.some((c) => c.name === validated.defaultTaskCategory)
    ? validated.defaultTaskCategory
    : categories[0].name;
  const defaultView = LEGACY_SYNCED_VIEWS.has(validated.defaultView)
    ? DashboardView.Home
    : validated.defaultView;

  return {
    style: validated.style,
    theme: validated.theme,
    defaultView,
    timeFormat: validated.timeFormat,
    defaultFocusMinutes: validated.defaultFocusMinutes,
    defaultFocusLabel:
      validated.defaultFocusLabel.trim().slice(0, 120) ||
      DEFAULT_APP_SETTINGS.defaultFocusLabel,
    defaultTaskCategory,
    defaultTaskPriority: validated.defaultTaskPriority,
    smartSortMode: validated.smartSortMode,
    quickWinMinutes: validated.quickWinMinutes,
    matrixImportantRule: validated.matrixImportantRule,
    matrixUrgentDays: validated.matrixUrgentDays,
    categories,
    showFocusChart: validated.showFocusChart,
    showFocusTimer: validated.showFocusTimer,
    showScratchpad: validated.showScratchpad,
    showGoogleCard: validated.showGoogleCard,
    notificationsEnabled: validated.notificationsEnabled,
    defaultReminderOffset: validated.defaultReminderOffset,
    morningReminderTime: validated.morningReminderTime,
    deadlineHeadsUpEnabled: validated.deadlineHeadsUpEnabled,
    autoRaisePriorityEnabled: validated.autoRaisePriorityEnabled,
    autoRaiseHighDays: validated.autoRaiseHighDays,
    autoRaiseMediumDays: validated.autoRaiseMediumDays,
    defaultDurationEstimateMinutes: validated.defaultDurationEstimateMinutes,
    plannerDayStart: validated.plannerDayStart,
    plannerDayEnd: validated.plannerDayEnd,
  };
}

export function extractDeviceLocalAppSettings(raw: unknown): DeviceLocalAppSettings {
  const validated = validateAndMigrateSettings(raw);
  return {
    colorMode: validated.colorMode,
    density: validated.density,
    highContrast: validated.highContrast,
    reducedMotion: validated.reducedMotion,
    notificationSoundEnabled: validated.notificationSoundEnabled,
  };
}

export function hasSyncedAppSettingsKey(patch: Partial<AppSettings>): boolean {
  return Object.keys(patch).some((key) => SYNCED_KEY_SET.has(key));
}

export function mergeSyncedAndLocalAppSettings(
  cloudSyncedRaw: unknown,
  localSettingsRaw: unknown
): AppSettings {
  const synced = extractSyncedAppSettings(cloudSyncedRaw);
  const deviceLocal = extractDeviceLocalAppSettings(localSettingsRaw);
  return validateAndMigrateSettings({
    ...synced,
    ...deviceLocal,
  });
}

export interface ResolveSignedInAppSettingsInput {
  uid: string | null;
  localSettings: AppSettings;
  localOwnerUid: string | null;
  cloudDoc: unknown | null | undefined;
  cloudLoaded: boolean;
}

export interface ResolveSignedInAppSettingsResult {
  resolvedSettings: AppSettings;
  shouldSeedCloud: boolean;
  seedPayload: SyncedAppSettings;
}

/**
 * Resolves effective AppSettings across signed-out, offline cache, first-time seed,
 * cloud-wins, and account-switching scenarios.
 */
export function resolveSignedInAppSettings({
  uid,
  localSettings,
  localOwnerUid,
  cloudDoc,
  cloudLoaded,
}: ResolveSignedInAppSettingsInput): ResolveSignedInAppSettingsResult {
  const validatedLocal = validateAndMigrateSettings(localSettings, {
    preserveCategoryOverflow: true,
  });
  const deviceLocal = extractDeviceLocalAppSettings(validatedLocal);

  if (!uid) {
    return {
      resolvedSettings: validatedLocal,
      shouldSeedCloud: false,
      seedPayload: extractSyncedAppSettings(validatedLocal),
    };
  }

  // If cached local settings belong to a different signed-in Google account,
  // never inherit or seed that previous account's synced settings.
  const isForeignCachedOwner = Boolean(localOwnerUid && localOwnerUid !== uid);
  const localSyncedBaseline = isForeignCachedOwner
    ? extractSyncedAppSettings(DEFAULT_APP_SETTINGS)
    : extractSyncedAppSettings(validatedLocal);

  if (cloudDoc && typeof cloudDoc === 'object') {
    const cloudSynced = extractSyncedAppSettings(cloudDoc);
    return {
      resolvedSettings: validateAndMigrateSettings({
        ...cloudSynced,
        ...deviceLocal,
      }),
      shouldSeedCloud: false,
      seedPayload: cloudSynced,
    };
  }

  return {
    resolvedSettings: validateAndMigrateSettings({
      ...localSyncedBaseline,
      ...deviceLocal,
    }),
    shouldSeedCloud: cloudLoaded,
    seedPayload: localSyncedBaseline,
  };
}

export function readSettingsOwnerUid(
  storage?: Pick<Storage, 'getItem'> | null
): string | null {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!store) return null;
    const val = store.getItem(CADENCE_SETTINGS_OWNER_UID_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function writeSettingsOwnerUid(
  ownerUid: string | null,
  storage?: Pick<Storage, 'setItem' | 'removeItem'> | null
): void {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!store) return;
    if (ownerUid && ownerUid.trim()) {
      store.setItem(CADENCE_SETTINGS_OWNER_UID_KEY, ownerUid.trim());
    } else {
      store.removeItem(CADENCE_SETTINGS_OWNER_UID_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getCategoryOverflowNoticeMessage(
  categoriesCount: number,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): string | null {
  if (categoriesCount <= MAX_CATEGORIES) return null;
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (store?.getItem(CADENCE_CATEGORY_OVERFLOW_NOTICE_KEY)) {
      return null;
    }
    store?.setItem(CADENCE_CATEGORY_OVERFLOW_NOTICE_KEY, '1');
  } catch {
    // Ignore storage errors and still show the notice once per session
  }
  return `You have ${categoriesCount} categories saved locally. Only the first ${MAX_CATEGORIES} will sync.`;
}
