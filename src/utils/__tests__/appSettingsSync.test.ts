import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_APP_SETTINGS,
  DashboardView,
  TaskPriority,
} from '../../types/dashboard';
import {
  CADENCE_CATEGORY_OVERFLOW_NOTICE_KEY,
  CADENCE_SETTINGS_OWNER_UID_KEY,
  DEVICE_LOCAL_APP_SETTINGS_KEYS,
  SYNCED_APP_SETTINGS_KEYS,
  extractDeviceLocalAppSettings,
  extractSyncedAppSettings,
  getCategoryOverflowNoticeMessage,
  hasSyncedAppSettingsKey,
  mergeSyncedAndLocalAppSettings,
  readSettingsOwnerUid,
  resolveSignedInAppSettings,
  writeSettingsOwnerUid,
} from '../appSettingsSync';
import { createDebouncedWriteQueue } from '../debouncedCloudWrites';

describe('appSettingsSync field partition', () => {
  it('partitions every AppSettings key cleanly into synced vs device-local with no overlap', () => {
    const allKeys = Object.keys(DEFAULT_APP_SETTINGS).sort();
    const syncedSet = new Set<string>(SYNCED_APP_SETTINGS_KEYS);
    const localSet = new Set<string>(DEVICE_LOCAL_APP_SETTINGS_KEYS);

    for (const key of syncedSet) {
      expect(localSet.has(key)).toBe(false);
    }

    const combined = [...SYNCED_APP_SETTINGS_KEYS, ...DEVICE_LOCAL_APP_SETTINGS_KEYS].sort();
    expect(combined).toEqual(allKeys);
  });

  it('excludes device-local fields from extractSyncedAppSettings and falls back removed styles to classic', () => {
    const synced = extractSyncedAppSettings({
      ...DEFAULT_APP_SETTINGS,
      colorMode: 'dark',
      density: 'compact',
      highContrast: true,
      reducedMotion: true,
      notificationSoundEnabled: false,
      style: 'aurora-glass',
      theme: 'rose',
      defaultView: 'overview',
      plannerDayStart: '07:00',
      plannerDayEnd: '22:00',
    });

    expect(synced.style).toBe('classic');
    expect(synced.theme).toBe('rose');
    expect(synced.defaultView).toBe(DashboardView.Home);
    expect(synced.plannerDayStart).toBe('07:00');
    expect(synced.plannerDayEnd).toBe('22:00');

    for (const localKey of DEVICE_LOCAL_APP_SETTINGS_KEYS) {
      expect(localKey in synced).toBe(false);
    }

    expect(hasSyncedAppSettingsKey({ colorMode: 'dark' })).toBe(false);
    expect(hasSyncedAppSettingsKey({ density: 'compact', reducedMotion: true })).toBe(false);
    expect(hasSyncedAppSettingsKey({ style: 'doodle' })).toBe(true);
    expect(hasSyncedAppSettingsKey({ plannerDayStart: '08:00' })).toBe(true);
  });
});

describe('appSettingsSync first-time seed, cloud-wins, and account switching', () => {
  it('seeds cloud from local synced settings on first sign-in when no cloud doc exists yet', () => {
    const localSettings = {
      ...DEFAULT_APP_SETTINGS,
      style: 'doodle' as const,
      theme: 'emerald' as const,
      defaultFocusMinutes: 50 as const,
      colorMode: 'dark' as const,
      density: 'compact' as const,
      categories: [
        ...DEFAULT_APP_SETTINGS.categories,
        { id: 'cat-study', name: 'Study', icon: 'BookOpen', color: '#4f46e5' },
      ],
    };

    const result = resolveSignedInAppSettings({
      uid: 'user-new',
      localSettings,
      localOwnerUid: null,
      cloudDoc: undefined,
      cloudLoaded: true,
    });

    expect(result.shouldSeedCloud).toBe(true);
    expect(result.seedPayload.style).toBe('doodle');
    expect(result.seedPayload.theme).toBe('emerald');
    expect(result.seedPayload.defaultFocusMinutes).toBe(50);
    expect(result.seedPayload.categories.some((c) => c.name === 'Study')).toBe(true);
    expect('colorMode' in result.seedPayload).toBe(false);
    expect('density' in result.seedPayload).toBe(false);
    expect(result.resolvedSettings.colorMode).toBe('dark');
    expect(result.resolvedSettings.density).toBe('compact');
  });

  it('does not seed before cloud snapshot finishes loading on reload for same account', () => {
    const localSettings = {
      ...DEFAULT_APP_SETTINGS,
      style: 'celestial' as const,
      theme: 'nord' as const,
    };

    const result = resolveSignedInAppSettings({
      uid: 'user-1',
      localSettings,
      localOwnerUid: 'user-1',
      cloudDoc: undefined,
      cloudLoaded: false,
    });

    expect(result.shouldSeedCloud).toBe(false);
    expect(result.resolvedSettings.style).toBe('celestial');
    expect(result.resolvedSettings.theme).toBe('nord');
  });

  it('applies cloud-wins for synced fields while preserving device-local settings and falling back removed styles', () => {
    const localSettings = {
      ...DEFAULT_APP_SETTINGS,
      style: 'doodle' as const,
      theme: 'cobalt' as const,
      smartSortMode: 'balanced' as const,
      colorMode: 'dark' as const,
      density: 'compact' as const,
      highContrast: true,
      reducedMotion: true,
      notificationSoundEnabled: false,
    };

    const cloudDoc = {
      ...extractSyncedAppSettings({
        ...DEFAULT_APP_SETTINGS,
        theme: 'amber',
        smartSortMode: 'quick-wins',
        quickWinMinutes: 10,
        defaultTaskPriority: TaskPriority.High,
        plannerDayStart: '07:30',
        plannerDayEnd: '21:30',
        autoRaisePriorityEnabled: true,
      }),
      style: 'swiss', // Removed style stored in older/manual doc -> must fall back to classic
      // Even if a dirty doc had device-local fields, they must NOT override device-local values
      colorMode: 'light',
      density: 'comfortable',
      highContrast: false,
    };

    const result = resolveSignedInAppSettings({
      uid: 'user-1',
      localSettings,
      localOwnerUid: 'user-1',
      cloudDoc,
      cloudLoaded: true,
    });

    expect(result.shouldSeedCloud).toBe(false);
    expect(result.resolvedSettings.style).toBe('classic');
    expect(result.resolvedSettings.theme).toBe('amber');
    expect(result.resolvedSettings.smartSortMode).toBe('quick-wins');
    expect(result.resolvedSettings.quickWinMinutes).toBe(10);
    expect(result.resolvedSettings.defaultTaskPriority).toBe(TaskPriority.High);
    expect(result.resolvedSettings.plannerDayStart).toBe('07:30');
    expect(result.resolvedSettings.plannerDayEnd).toBe('21:30');
    expect(result.resolvedSettings.autoRaisePriorityEnabled).toBe(true);

    // Device-local fields stay from localSettings
    expect(result.resolvedSettings.colorMode).toBe('dark');
    expect(result.resolvedSettings.density).toBe('compact');
    expect(result.resolvedSettings.highContrast).toBe(true);
    expect(result.resolvedSettings.reducedMotion).toBe(true);
    expect(result.resolvedSettings.notificationSoundEnabled).toBe(false);
  });

  it('prevents a different Google account from inheriting the previous account synced settings', () => {
    const accountALocalCache = {
      ...DEFAULT_APP_SETTINGS,
      style: 'brutalism' as const,
      theme: 'rose' as const,
      defaultFocusMinutes: 50 as const,
      categories: [
        { id: 'cat-a-only', name: 'Account A Secret Project', icon: 'Briefcase', color: '#e11d48' },
      ],
      colorMode: 'dark' as const,
      reducedMotion: true,
    };

    // Account B loads before cloud snapshot resolves -> sees defaults, NOT Account A synced settings
    const beforeLoad = resolveSignedInAppSettings({
      uid: 'user-B',
      localSettings: accountALocalCache,
      localOwnerUid: 'user-A',
      cloudDoc: undefined,
      cloudLoaded: false,
    });

    expect(beforeLoad.resolvedSettings.style).toBe(DEFAULT_APP_SETTINGS.style);
    expect(beforeLoad.resolvedSettings.theme).toBe(DEFAULT_APP_SETTINGS.theme);
    expect(beforeLoad.resolvedSettings.categories.some((c) => c.name === 'Account A Secret Project')).toBe(
      false
    );
    expect(beforeLoad.resolvedSettings.colorMode).toBe('dark');
    expect(beforeLoad.resolvedSettings.reducedMotion).toBe(true);

    // Account B has no cloud doc yet -> seeds defaults, NOT Account A's synced settings
    const newAccountBSeed = resolveSignedInAppSettings({
      uid: 'user-B',
      localSettings: accountALocalCache,
      localOwnerUid: 'user-A',
      cloudDoc: undefined,
      cloudLoaded: true,
    });

    expect(newAccountBSeed.shouldSeedCloud).toBe(true);
    expect(newAccountBSeed.seedPayload.style).toBe(DEFAULT_APP_SETTINGS.style);
    expect(newAccountBSeed.seedPayload.theme).toBe(DEFAULT_APP_SETTINGS.theme);
    expect(
      newAccountBSeed.seedPayload.categories.some((c) => c.name === 'Account A Secret Project')
    ).toBe(false);

    // Account B has its own cloud doc -> uses Account B cloud doc
    const existingAccountB = resolveSignedInAppSettings({
      uid: 'user-B',
      localSettings: accountALocalCache,
      localOwnerUid: 'user-A',
      cloudDoc: extractSyncedAppSettings({
        ...DEFAULT_APP_SETTINGS,
        style: 'motion-3d',
        theme: 'indigo',
      }),
      cloudLoaded: true,
    });

    expect(existingAccountB.shouldSeedCloud).toBe(false);
    expect(existingAccountB.resolvedSettings.style).toBe('motion-3d');
    expect(existingAccountB.resolvedSettings.theme).toBe('indigo');
    expect(existingAccountB.resolvedSettings.colorMode).toBe('dark');
  });

  it('merges imported backup synced settings onto current device-local preferences', () => {
    const currentLocal = {
      ...DEFAULT_APP_SETTINGS,
      colorMode: 'dark' as const,
      density: 'compact' as const,
      notificationSoundEnabled: false,
    };

    const importedBackupSettings = {
      ...DEFAULT_APP_SETTINGS,
      style: 'minimalism', // removed -> classic
      theme: 'emerald',
      smartSortMode: 'deadline',
      colorMode: 'light',
      density: 'comfortable',
      notificationSoundEnabled: true,
    };

    const merged = mergeSyncedAndLocalAppSettings(importedBackupSettings, currentLocal);
    expect(merged.style).toBe('classic');
    expect(merged.theme).toBe('emerald');
    expect(merged.smartSortMode).toBe('deadline');
    expect(merged.colorMode).toBe('dark');
    expect(merged.density).toBe('compact');
    expect(merged.notificationSoundEnabled).toBe(false);
    expect(extractDeviceLocalAppSettings(merged)).toEqual({
      colorMode: 'dark',
      density: 'compact',
      highContrast: false,
      reducedMotion: false,
      notificationSoundEnabled: false,
    });
  });

  it('reads and writes settings owner UID safely in storage', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };

    expect(readSettingsOwnerUid(storage)).toBeNull();
    writeSettingsOwnerUid('user-123', storage);
    expect(map.get(CADENCE_SETTINGS_OWNER_UID_KEY)).toBe('user-123');
    expect(readSettingsOwnerUid(storage)).toBe('user-123');
    writeSettingsOwnerUid(null, storage);
    expect(readSettingsOwnerUid(storage)).toBeNull();
  });

  it('cancels pending debounced appSettings writes via cancelKey on reset without dropping other queued writes', () => {
    vi.useFakeTimers();
    try {
      const queue = createDebouncedWriteQueue();
      const saveSettingsOp = vi.fn();
      const saveIntentionOp = vi.fn();

      queue.schedule('appSettings', 450, saveSettingsOp);
      queue.schedule('activeIntention', 450, saveIntentionOp);
      expect(queue.pendingCount()).toBe(2);

      // Reset Settings cancels only pending 'appSettings'
      queue.cancelKey('appSettings');
      expect(queue.pendingCount()).toBe(1);

      const flushed = queue.flush();
      expect(flushed).toBe(1);
      expect(saveSettingsOp).not.toHaveBeenCalled();
      expect(saveIntentionOp).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps existing local categories over 30 when signed out while capping synced payload at 30', () => {
    const thirtyThree = Array.from({ length: 33 }, (_, idx) => ({
      id: `cat-${idx + 1}`,
      name: `Category ${idx + 1}`,
      icon: 'Folder',
      color: '#2563eb',
    }));

    const localSettings = {
      ...DEFAULT_APP_SETTINGS,
      categories: thirtyThree,
    };

    const signedOutResolved = resolveSignedInAppSettings({
      uid: null,
      localSettings,
      localOwnerUid: null,
      cloudDoc: undefined,
      cloudLoaded: false,
    });

    expect(signedOutResolved.resolvedSettings.categories).toHaveLength(33);
    expect(signedOutResolved.resolvedSettings.categories[32].name).toBe('Category 33');
    expect(signedOutResolved.seedPayload.categories).toHaveLength(30);
    expect(signedOutResolved.seedPayload.categories[29].name).toBe('Category 30');
  });

  it('shows a one-time notice when local categories exceed 30', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };

    expect(getCategoryOverflowNoticeMessage(30, storage)).toBeNull();
    expect(map.get(CADENCE_CATEGORY_OVERFLOW_NOTICE_KEY)).toBeUndefined();

    const first = getCategoryOverflowNoticeMessage(34, storage);
    expect(first).toContain('34');
    expect(first).toContain('first 30 will sync');
    expect(map.get(CADENCE_CATEGORY_OVERFLOW_NOTICE_KEY)).toBe('1');

    // Second call must not repeat
    expect(getCategoryOverflowNoticeMessage(34, storage)).toBeNull();
  });

  it('falls back legacy defaultView values (overview, schedule, notes, workspace) in cloud settings to home', () => {
    const legacyViews = ['overview', 'schedule', 'notes', 'workspace'] as const;
    for (const legacyView of legacyViews) {
      const extracted = extractSyncedAppSettings({
        ...DEFAULT_APP_SETTINGS,
        defaultView: legacyView,
      });
      expect(extracted.defaultView).toBe(DashboardView.Home);

      const resolvedFromCloud = resolveSignedInAppSettings({
        uid: 'user-1',
        localSettings: DEFAULT_APP_SETTINGS,
        localOwnerUid: 'user-1',
        cloudDoc: {
          ...extractSyncedAppSettings(DEFAULT_APP_SETTINGS),
          defaultView: legacyView,
        },
        cloudLoaded: true,
      });
      expect(resolvedFromCloud.resolvedSettings.defaultView).toBe(DashboardView.Home);

      const merged = mergeSyncedAndLocalAppSettings(
        {
          ...DEFAULT_APP_SETTINGS,
          defaultView: legacyView,
        },
        DEFAULT_APP_SETTINGS
      );
      expect(merged.defaultView).toBe(DashboardView.Home);
    }

    const activeResolved = resolveSignedInAppSettings({
      uid: 'user-1',
      localSettings: DEFAULT_APP_SETTINGS,
      localOwnerUid: 'user-1',
      cloudDoc: {
        ...extractSyncedAppSettings(DEFAULT_APP_SETTINGS),
        defaultView: DashboardView.Tasks,
      },
      cloudLoaded: true,
    });
    expect(activeResolved.resolvedSettings.defaultView).toBe(DashboardView.Tasks);
  });
});
