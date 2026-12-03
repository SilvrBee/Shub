import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_AREA_SETTINGS,
  DEFAULT_BODY_SETTINGS,
  DEFAULT_FOCUS_SETTINGS,
  DEFAULT_LIFE_PROFILE,
  DEFAULT_MONEY_SETTINGS,
} from '../../types/dashboard';
import { executeCloudWrite } from '../../utils/cloudWrite';

const {
  mockCollection,
  mockDoc,
  mockGetDoc,
  mockGetDocFromCache,
  mockGetDocs,
  mockQuery,
  mockWhere,
  mockSetDoc,
  mockUpdateDoc,
  mockDeleteField,
  mockIncrement,
  mockServerTimestamp,
  mockWriteBatch,
  mockBatchDelete,
  mockBatchUpdate,
  mockBatchSet,
  mockBatchCommit,
  mockDb,
} = vi.hoisted(() => ({
  mockCollection: vi.fn((_db: unknown, ...segments: string[]) => ({
    path: segments.join('/'),
  })),
  mockDoc: vi.fn((_db: unknown, ...segments: string[]) => ({
    path: segments.join('/'),
    id: segments[segments.length - 1],
  })),
  mockGetDoc: vi.fn(),
  mockGetDocFromCache: vi.fn(),
  mockGetDocs: vi.fn(),
  mockQuery: vi.fn((colRef: { path?: string }) => colRef),
  mockWhere: vi.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
  mockSetDoc: vi.fn(),
  mockUpdateDoc: vi.fn(),
  mockDeleteField: vi.fn(() => ({ __deleteField: true })),
  mockIncrement: vi.fn((n: number) => ({ __increment: n })),
  mockServerTimestamp: vi.fn(() => ({ __serverTimestamp: true })),
  mockBatchDelete: vi.fn(),
  mockBatchUpdate: vi.fn(),
  mockBatchSet: vi.fn(),
  mockBatchCommit: vi.fn(),
  mockWriteBatch: vi.fn(),
  mockDb: { __mockFirestore: true },
}));

vi.mock('firebase/firestore', () => ({
  collection: mockCollection,
  deleteDoc: vi.fn(),
  deleteField: mockDeleteField,
  doc: mockDoc,
  getDoc: mockGetDoc,
  getDocFromCache: mockGetDocFromCache,
  getDocs: mockGetDocs,
  increment: mockIncrement,
  onSnapshot: vi.fn(),
  query: mockQuery,
  serverTimestamp: mockServerTimestamp,
  setDoc: mockSetDoc,
  updateDoc: mockUpdateDoc,
  where: mockWhere,
  writeBatch: mockWriteBatch,
}));

vi.mock('../googleAuth', () => ({
  auth: {
    currentUser: {
      uid: 'user-1',
      email: 'user@example.com',
      emailVerified: true,
      isAnonymous: false,
      tenantId: null,
      providerData: [],
    },
  },
  db: mockDb,
}));

import {
  fsAppSettings,
  fsAreaSettings,
  fsBodyLogs,
  fsBodySettings,
  fsFocusSettings,
  fsJournalDocs,
  fsLifeProfile,
  fsMoneySettings,
  fsMoneySavingsGoals,
  fsMoodRatings,
  fsTasks,
  fsYearlyThemes,
  importWorkspaceBackupToFirestore,
  resetUserWorkspaceInFirestore,
  WORKSPACE_RESET_COLLECTION_NAMES,
} from '../firestoreService';
import {
  DEVICE_LOCAL_APP_SETTINGS_KEYS,
  extractSyncedAppSettings,
} from '../../utils/appSettingsSync';
import { parseAndPreviewBackup } from '../../utils/backupUtils';
import { MoneySavingsGoal, TaskPriority } from '../../types/dashboard';

function makeSnapshot(exists: boolean) {
  return {
    exists: () => exists,
    data: () => (exists ? { ownerId: 'user-1' } : undefined),
  };
}

function makeFirestoreError(code: string, message: string) {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

const HELPER_CASES: Array<{
  name: string;
  label: string;
  run: () => Promise<void>;
}> = [
  {
    name: 'fsFocusSettings.saveDefault',
    label: 'focus settings',
    run: () => fsFocusSettings.saveDefault('user-1', DEFAULT_FOCUS_SETTINGS),
  },
  {
    name: 'fsMoodRatings.upsert',
    label: 'mood rating',
    run: () => fsMoodRatings.upsert('user-1', '2026-12-01', 8),
  },
  {
    name: 'fsBodyLogs.upsert',
    label: 'body log',
    run: () =>
      fsBodyLogs.upsert('user-1', {
        id: '2026-12-01',
        dateKey: '2026-12-01',
        source: 'manual',
        steps: 8500,
      }),
  },
  {
    name: 'fsBodySettings.saveDefault',
    label: 'body settings',
    run: () => fsBodySettings.saveDefault('user-1', DEFAULT_BODY_SETTINGS),
  },
  {
    name: 'fsLifeProfile.saveDefault',
    label: 'life profile',
    run: () => fsLifeProfile.saveDefault('user-1', DEFAULT_LIFE_PROFILE),
  },
  {
    name: 'fsAreaSettings.saveDefault',
    label: 'life area settings',
    run: () => fsAreaSettings.saveDefault('user-1', DEFAULT_AREA_SETTINGS),
  },
  {
    name: 'fsJournalDocs.upsert',
    label: 'journal connection',
    run: () =>
      fsJournalDocs.upsert('user-1', {
        id: '2026',
        year: 2026,
        docId: 'doc_abc_123',
        docUrl: 'https://docs.google.com/document/d/doc_abc_123/edit',
      }),
  },
  {
    name: 'fsYearlyThemes.upsert',
    label: 'yearly theme',
    run: () =>
      fsYearlyThemes.upsert('user-1', {
        id: '2026',
        year: 2026,
        phrase: 'Steady Momentum',
        description: 'Focus and consistency',
        color: 'blue',
      }),
  },
  {
    name: 'fsMoneySettings.saveDefault',
    label: 'money settings',
    run: () => fsMoneySettings.saveDefault('user-1', DEFAULT_MONEY_SETTINGS),
  },
  {
    name: 'fsAppSettings.saveDefault',
    label: 'app settings',
    run: () => fsAppSettings.saveDefault('user-1', DEFAULT_APP_SETTINGS),
  },
];

describe('offline-safe read-first-then-write Firestore helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSetDoc.mockResolvedValue(undefined);
    mockUpdateDoc.mockResolvedValue(undefined);
  });

  describe('online normal behavior', () => {
    it.each(HELPER_CASES)(
      '$name calls updateDoc and skips getDocFromCache when getDoc finds existing doc',
      async ({ run }) => {
        mockGetDoc.mockResolvedValue(makeSnapshot(true));

        await run();

        expect(mockGetDoc).toHaveBeenCalledTimes(1);
        expect(mockGetDocFromCache).not.toHaveBeenCalled();
        expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
        expect(mockSetDoc).not.toHaveBeenCalled();

        const updatePayload = mockUpdateDoc.mock.calls[0][1] as Record<string, unknown>;
        expect(updatePayload.updatedAt).toEqual({ __serverTimestamp: true });
        expect('createdAt' in updatePayload).toBe(false);
        expect('ownerId' in updatePayload).toBe(false);
      }
    );

    it.each(HELPER_CASES)(
      '$name calls setDoc and skips getDocFromCache when getDoc finds no doc',
      async ({ run }) => {
        mockGetDoc.mockResolvedValue(makeSnapshot(false));

        await run();

        expect(mockGetDoc).toHaveBeenCalledTimes(1);
        expect(mockGetDocFromCache).not.toHaveBeenCalled();
        expect(mockSetDoc).toHaveBeenCalledTimes(1);
        expect(mockUpdateDoc).not.toHaveBeenCalled();

        const createPayload = mockSetDoc.mock.calls[0][1] as Record<string, unknown>;
        expect(createPayload.ownerId).toBe('user-1');
        expect(createPayload.createdAt).toEqual({ __serverTimestamp: true });
        expect(createPayload.updatedAt).toEqual({ __serverTimestamp: true });
      }
    );
  });

  describe('offline with cached doc', () => {
    it.each(HELPER_CASES)(
      '$name falls back to getDocFromCache and queues updateDoc when cached doc exists',
      async ({ run }) => {
        mockGetDoc.mockRejectedValue(
          makeFirestoreError('unavailable', 'Failed to get document because the client is offline.')
        );
        mockGetDocFromCache.mockResolvedValue(makeSnapshot(true));

        await run();

        expect(mockGetDoc).toHaveBeenCalledTimes(1);
        expect(mockGetDocFromCache).toHaveBeenCalledTimes(1);
        expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
        expect(mockSetDoc).not.toHaveBeenCalled();

        const updatePayload = mockUpdateDoc.mock.calls[0][1] as Record<string, unknown>;
        expect(updatePayload.updatedAt).toEqual({ __serverTimestamp: true });
        expect('createdAt' in updatePayload).toBe(false);
      }
    );

    it('queues setDoc when getDoc fails offline and getDocFromCache explicitly shows no doc', async () => {
      mockGetDoc.mockRejectedValue(
        makeFirestoreError('unavailable', 'Failed to get document because the client is offline.')
      );
      mockGetDocFromCache.mockResolvedValue(makeSnapshot(false));

      await fsMoodRatings.upsert('user-1', '2026-12-01', 9);

      expect(mockGetDocFromCache).toHaveBeenCalledTimes(1);
      expect(mockSetDoc).toHaveBeenCalledTimes(1);
      expect(mockUpdateDoc).not.toHaveBeenCalled();
    });

    it('uses updateDoc when Firestore SDK returns cached snapshot directly from getDoc offline', async () => {
      mockGetDoc.mockResolvedValue(makeSnapshot(true));

      await fsFocusSettings.saveDefault('user-1', DEFAULT_FOCUS_SETTINGS);

      expect(mockGetDocFromCache).not.toHaveBeenCalled();
      expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
      expect(mockSetDoc).not.toHaveBeenCalled();
    });
  });

  describe('offline with no cached doc', () => {
    it.each(HELPER_CASES)(
      '$name falls back to getDocFromCache and queues setDoc create when cache also misses',
      async ({ run }) => {
        mockGetDoc.mockRejectedValue(
          makeFirestoreError('unavailable', 'Failed to get document because the client is offline.')
        );
        mockGetDocFromCache.mockRejectedValue(
          makeFirestoreError('unavailable', 'Failed to get document from cache.')
        );

        await run();

        expect(mockGetDoc).toHaveBeenCalledTimes(1);
        expect(mockGetDocFromCache).toHaveBeenCalledTimes(1);
        expect(mockSetDoc).toHaveBeenCalledTimes(1);
        expect(mockUpdateDoc).not.toHaveBeenCalled();

        const createPayload = mockSetDoc.mock.calls[0][1] as Record<string, unknown>;
        expect(createPayload.ownerId).toBe('user-1');
        expect(createPayload.createdAt).toEqual({ __serverTimestamp: true });
        expect(createPayload.updatedAt).toEqual({ __serverTimestamp: true });
      }
    );

    it('keeps create queued while offline and surfaces reconnect rejection via runCloudWrite', async () => {
      mockGetDoc.mockRejectedValue(
        makeFirestoreError('unavailable', 'Failed to get document because the client is offline.')
      );
      mockGetDocFromCache.mockRejectedValue(
        makeFirestoreError('unavailable', 'Failed to get document from cache.')
      );

      let rejectQueuedWrite!: (err: unknown) => void;
      mockSetDoc.mockImplementation(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectQueuedWrite = reject;
          })
      );

      const onErrorToast = vi.fn();
      const logError = vi.fn();
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const writePromise = executeCloudWrite(
          () => fsMoodRatings.upsert('user-1', '2026-12-01', 7),
          {
            itemLabel: 'mood rating',
            onErrorToast,
            logError,
          }
        );

        // Give async getDoc + getDocFromCache fallback microtasks time to queue setDoc
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();

        expect(mockSetDoc).toHaveBeenCalledTimes(1);
        // No error toast while offline write is still pending
        expect(onErrorToast).not.toHaveBeenCalled();

        // Simulate reconnecting when the doc actually exists on server -> rules reject setDoc
        rejectQueuedWrite(
          makeFirestoreError('permission-denied', 'Missing or insufficient permissions.')
        );

        const ok = await writePromise;
        expect(ok).toBe(false);
        expect(logError).toHaveBeenCalledTimes(1);
        expect(onErrorToast).toHaveBeenCalledWith(
          "Couldn't save that mood rating change. It may not be synced.",
          'cloud-write-error:mood rating'
        );
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('does not swallow permission-denied errors on getDoc or fall back to setDoc', async () => {
      mockGetDoc.mockRejectedValue(
        makeFirestoreError('permission-denied', 'Missing or insufficient permissions.')
      );

      const onErrorToast = vi.fn();
      const logError = vi.fn();
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const ok = await executeCloudWrite(
          () => fsBodySettings.saveDefault('user-1', DEFAULT_BODY_SETTINGS),
          {
            itemLabel: 'body settings',
            onErrorToast,
            logError,
          }
        );

        expect(ok).toBe(false);
        expect(mockGetDocFromCache).not.toHaveBeenCalled();
        expect(mockSetDoc).not.toHaveBeenCalled();
        expect(mockUpdateDoc).not.toHaveBeenCalled();
        expect(onErrorToast).toHaveBeenCalledWith(
          "Couldn't save that body settings change. It may not be synced.",
          'cloud-write-error:body settings'
        );
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });
});

describe('fsTasks.completeWithRecurrence atomic batch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBatchCommit.mockResolvedValue(undefined);
    mockWriteBatch.mockReturnValue({
      update: mockBatchUpdate,
      set: mockBatchSet,
      commit: mockBatchCommit,
    });
  });

  it('commits parent update (completed, recurrenceChildId, updatedAt) and child create in one atomic writeBatch', async () => {
    await fsTasks.completeWithRecurrence(
      'user-1',
      'task_parent_1',
      {
        completed: true,
        recurrenceChildId: 'task_parent_1_2026-12-02',
      },
      {
        id: 'task_parent_1_2026-12-02',
        title: 'Daily standup',
        priority: TaskPriority.Medium,
        prioritySource: 'user',
        completed: false,
        repeat: 'daily',
        dueDate: '2026-12-02',
        pinned: false,
        createdAt: '2026-12-01T10:00:00.000Z',
      }
    );

    expect(mockWriteBatch).toHaveBeenCalledTimes(1);
    expect(mockBatchUpdate).toHaveBeenCalledTimes(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);

    const [parentRef, parentPayload] = mockBatchUpdate.mock.calls[0];
    expect(parentRef.path).toBe('users/user-1/tasks/task_parent_1');
    expect(Object.keys(parentPayload).sort()).toEqual([
      'completed',
      'recurrenceChildId',
      'updatedAt',
    ]);
    expect(parentPayload).toEqual({
      completed: true,
      recurrenceChildId: 'task_parent_1_2026-12-02',
      updatedAt: { __serverTimestamp: true },
    });

    const [childRef, childPayload] = mockBatchSet.mock.calls[0];
    expect(childRef.path).toBe('users/user-1/tasks/task_parent_1_2026-12-02');
    expect(childPayload.ownerId).toBe('user-1');
    expect(childPayload.title).toBe('Daily standup');
    expect(childPayload.completed).toBe(false);
    expect(childPayload.dueDate).toBe('2026-12-02');
    expect(childPayload.repeat).toBe('daily');
    expect(childPayload.createdAt).toEqual({ __serverTimestamp: true });
    expect(childPayload.updatedAt).toEqual({ __serverTimestamp: true });
  });

  it('throws on failed batch.commit and surfaces error toast via executeCloudWrite', async () => {
    mockBatchCommit.mockRejectedValue(
      makeFirestoreError('permission-denied', 'Missing or insufficient permissions.')
    );

    const onErrorToast = vi.fn();
    const logError = vi.fn();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const ok = await executeCloudWrite(
        () =>
          fsTasks.completeWithRecurrence(
            'user-1',
            'task_parent_1',
            {
              completed: true,
              recurrenceChildId: 'task_parent_1_2026-12-02',
            },
            {
              id: 'task_parent_1_2026-12-02',
              title: 'Daily standup',
              priority: TaskPriority.None,
              prioritySource: 'user',
              completed: false,
              repeat: 'daily',
              dueDate: '2026-12-02',
              pinned: false,
              createdAt: '2026-12-01T10:00:00.000Z',
            }
          ),
        {
          itemLabel: 'task',
          onErrorToast,
          logError,
        }
      );

      expect(ok).toBe(false);
      expect(mockBatchCommit).toHaveBeenCalledTimes(1);
      expect(logError).toHaveBeenCalledTimes(1);
      expect(onErrorToast).toHaveBeenCalledWith(
        "Couldn't save that task change. It may not be synced.",
        'cloud-write-error:task'
      );
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

describe('fsMoneySavingsGoals.recordEntry atomic increment', () => {
  const sampleGoal: MoneySavingsGoal = {
    id: 'goal_1',
    title: 'Emergency Fund',
    targetAmount: 10000,
    savedAmount: 1500,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockBatchCommit.mockResolvedValue(undefined);
    mockWriteBatch.mockReturnValue({
      update: mockBatchUpdate,
      set: mockBatchSet,
      commit: mockBatchCommit,
    });
  });

  it('records a deposit using positive increment() inside the writeBatch with the entry', async () => {
    await fsMoneySavingsGoals.recordEntry(
      'user-1',
      sampleGoal,
      'add',
      500,
      '2026-12-01',
      'entry_dep_1',
      'Payday'
    );

    expect(mockWriteBatch).toHaveBeenCalledTimes(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    expect(mockBatchUpdate).toHaveBeenCalledTimes(1);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);

    const [entryRef, entryPayload] = mockBatchSet.mock.calls[0];
    expect(entryRef.path).toBe('users/user-1/moneySavingsEntries/entry_dep_1');
    expect(entryPayload).toEqual({
      ownerId: 'user-1',
      goalId: 'goal_1',
      kind: 'add',
      amount: 500,
      dateKey: '2026-12-01',
      note: 'Payday',
      createdAt: { __serverTimestamp: true },
    });

    const [goalRef, goalPayload] = mockBatchUpdate.mock.calls[0];
    expect(goalRef.path).toBe('users/user-1/moneySavingsGoals/goal_1');
    expect(mockIncrement).toHaveBeenCalledWith(500);
    expect(goalPayload).toEqual({
      savedAmount: { __increment: 500 },
      updatedAt: { __serverTimestamp: true },
    });
  });

  it('records a withdrawal using negative increment() inside the writeBatch with the entry', async () => {
    await fsMoneySavingsGoals.recordEntry(
      'user-1',
      sampleGoal,
      'withdraw',
      350,
      '2026-12-01',
      'entry_wd_1',
      'Repairs'
    );

    expect(mockWriteBatch).toHaveBeenCalledTimes(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    expect(mockBatchUpdate).toHaveBeenCalledTimes(1);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);

    const [entryRef, entryPayload] = mockBatchSet.mock.calls[0];
    expect(entryRef.path).toBe('users/user-1/moneySavingsEntries/entry_wd_1');
    expect(entryPayload).toEqual({
      ownerId: 'user-1',
      goalId: 'goal_1',
      kind: 'withdraw',
      amount: 350,
      dateKey: '2026-12-01',
      note: 'Repairs',
      createdAt: { __serverTimestamp: true },
    });

    const [goalRef, goalPayload] = mockBatchUpdate.mock.calls[0];
    expect(goalRef.path).toBe('users/user-1/moneySavingsGoals/goal_1');
    expect(mockIncrement).toHaveBeenCalledWith(-350);
    expect(goalPayload).toEqual({
      savedAmount: { __increment: -350 },
      updatedAt: { __serverTimestamp: true },
    });
  });

  it('rejects a withdrawal larger than the current saved balance without committing a batch', async () => {
    await expect(
      fsMoneySavingsGoals.recordEntry(
        'user-1',
        sampleGoal,
        'withdraw',
        2000,
        '2026-12-01',
        'entry_wd_too_much'
      )
    ).rejects.toThrow(/Cannot withdraw more than the current saved balance/);

    expect(mockWriteBatch).not.toHaveBeenCalled();
    expect(mockBatchSet).not.toHaveBeenCalled();
    expect(mockBatchUpdate).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });
});

describe('fsAppSettings sync, reset, and backup import', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSetDoc.mockResolvedValue(undefined);
    mockUpdateDoc.mockResolvedValue(undefined);
    mockBatchCommit.mockResolvedValue(undefined);
    mockWriteBatch.mockReturnValue({
      delete: mockBatchDelete,
      update: mockBatchUpdate,
      set: mockBatchSet,
      commit: mockBatchCommit,
    });
  });

  it('strips device-local keys, falls back removed style to classic, and writes to users/{uid}/appSettings/default', async () => {
    mockGetDoc.mockResolvedValue(makeSnapshot(true));

    await fsAppSettings.saveDefault('user-1', {
      ...DEFAULT_APP_SETTINGS,
      colorMode: 'dark',
      density: 'compact',
      highContrast: true,
      reducedMotion: true,
      notificationSoundEnabled: false,
      style: 'aurora-glass' as unknown as typeof DEFAULT_APP_SETTINGS.style,
      theme: 'rose',
      smartSortMode: 'quick-wins',
    });

    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    const [docRef, payload] = mockUpdateDoc.mock.calls[0];
    expect(docRef.path).toBe('users/user-1/appSettings/default');
    expect(payload.style).toBe('classic');
    expect(payload.theme).toBe('rose');
    expect(payload.smartSortMode).toBe('quick-wins');
    for (const localKey of DEVICE_LOCAL_APP_SETTINGS_KEYS) {
      expect(localKey in payload).toBe(false);
    }
  });

  it('resets synced settings in Firestore back to DEFAULT_APP_SETTINGS defaults', async () => {
    mockGetDoc.mockResolvedValue(makeSnapshot(true));

    await fsAppSettings.saveDefault(
      'user-1',
      extractSyncedAppSettings(DEFAULT_APP_SETTINGS)
    );

    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    const [docRef, payload] = mockUpdateDoc.mock.calls[0];
    expect(docRef.path).toBe('users/user-1/appSettings/default');
    expect(payload.style).toBe(DEFAULT_APP_SETTINGS.style);
    expect(payload.theme).toBe(DEFAULT_APP_SETTINGS.theme);
    expect(payload.categories).toEqual(DEFAULT_APP_SETTINGS.categories);
  });

  it('imports synced settings to users/{uid}/appSettings/default during Firestore backup overwrite', async () => {
    const emptySnapshot = {
      settings: { ...DEFAULT_APP_SETTINGS },
      lifeProfile: { ...DEFAULT_LIFE_PROFILE },
      areaSettings: {
        ...DEFAULT_AREA_SETTINGS,
        categoryAreaMap: {},
        journalOpenedDates: [],
      },
      bodySettings: { ...DEFAULT_BODY_SETTINGS },
      moneySettings: {
        ...DEFAULT_MONEY_SETTINGS,
        categories: [...DEFAULT_MONEY_SETTINGS.categories],
        categoryBudgets: {},
      },
      tasks: [],
      habits: [],
      focusSessions: [],
      moodRatings: [],
      chapters: [],
      countdowns: [],
      bodyLogs: [],
      journalDocs: [],
      journalStats: [],
      yearlyThemes: [],
      visionGoals: [],
      moneyTransactions: [],
      moneySavingsGoals: [],
      moneySavingsEntries: [],
      moneyDues: [],
      moneyWishlist: [],
    };

    const backupJson = JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-12-01T10:00:00.000Z',
      settings: {
        ...DEFAULT_APP_SETTINGS,
        style: 'retro',
        theme: 'indigo',
        defaultFocusMinutes: 50,
      },
    });

    const parsed = parseAndPreviewBackup(backupJson, emptySnapshot, {
      settings: true,
      lifeProfile: false,
      areaSettings: false,
      bodySettings: false,
      moneySettings: false,
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    mockGetDoc.mockResolvedValue(makeSnapshot(true));
    const onApplyLocalAppSettings = vi.fn();

    const summary = await importWorkspaceBackupToFirestore('user-1', parsed.preview, {
      overwriteDuplicates: true,
      onApplyLocalAppSettings,
    });

    expect(summary.overwrittenCount).toBe(1);
    expect(mockBatchDelete).toHaveBeenCalledTimes(1);
    expect(mockBatchDelete.mock.calls[0][0].path).toBe('users/user-1/appSettings/default');
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    const [createdRef, createdPayload] = mockBatchSet.mock.calls[0];
    expect(createdRef.path).toBe('users/user-1/appSettings/default');
    expect(createdPayload.ownerId).toBe('user-1');
    expect(createdPayload.style).toBe('classic');
    expect(createdPayload.theme).toBe('indigo');
    expect(createdPayload.defaultFocusMinutes).toBe(50);
    expect(onApplyLocalAppSettings).toHaveBeenCalledTimes(1);
  });

  it('imports focusSettings (activeSession: null) and focusDailyGoal during Firestore backup overwrite', async () => {
    const emptySnapshot = {
      settings: { ...DEFAULT_APP_SETTINGS },
      focusSettings: { ...DEFAULT_FOCUS_SETTINGS, activeSession: null },
      focusDailyGoal: 120,
      lifeProfile: { ...DEFAULT_LIFE_PROFILE },
      areaSettings: {
        ...DEFAULT_AREA_SETTINGS,
        categoryAreaMap: {},
        journalOpenedDates: [],
      },
      bodySettings: { ...DEFAULT_BODY_SETTINGS },
      moneySettings: {
        ...DEFAULT_MONEY_SETTINGS,
        categories: [...DEFAULT_MONEY_SETTINGS.categories],
        categoryBudgets: {},
      },
      tasks: [],
      habits: [],
      focusSessions: [],
      moodRatings: [],
      chapters: [],
      countdowns: [],
      bodyLogs: [],
      journalDocs: [],
      journalStats: [],
      yearlyThemes: [],
      visionGoals: [],
      moneyTransactions: [],
      moneySavingsGoals: [],
      moneySavingsEntries: [],
      moneyDues: [],
      moneyWishlist: [],
    };

    const backupJson = JSON.stringify({
      schemaVersion: 2,
      exportedAt: '2026-12-01T10:00:00.000Z',
      focusSettings: {
        ...DEFAULT_FOCUS_SETTINGS,
        pomodoroWorkMinutes: 40,
        pomodoroShortBreakMinutes: 10,
        pomodoroAutoStartNext: true,
        activeSession: null,
      },
      focusDailyGoal: 180,
    });

    const parsed = parseAndPreviewBackup(backupJson, emptySnapshot, {
      focusSettings: true,
      focusDailyGoal: false,
      settings: false,
      lifeProfile: false,
      areaSettings: false,
      bodySettings: false,
      moneySettings: false,
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    mockGetDoc.mockResolvedValue(makeSnapshot(true));
    const onApplyLocalFocusSettings = vi.fn();
    const onApplyLocalFocusDailyGoal = vi.fn();

    const summary = await importWorkspaceBackupToFirestore('user-1', parsed.preview, {
      overwriteDuplicates: true,
      existingFocusDailyGoal: 120,
      existingFocusDailyGoalStored: false,
      onApplyLocalFocusSettings,
      onApplyLocalFocusDailyGoal,
    });

    expect(summary.overwrittenCount).toBe(1);
    expect(summary.createdCount).toBe(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    const [focusRef, focusPayload] = mockBatchSet.mock.calls[0];
    expect(focusRef.path).toBe('users/user-1/focusSettings/default');
    expect(focusPayload).toMatchObject({
      ownerId: 'user-1',
      pomodoroWorkMinutes: 40,
      pomodoroShortBreakMinutes: 10,
      pomodoroAutoStartNext: true,
      activeSession: null,
    });
    expect(onApplyLocalFocusSettings).toHaveBeenCalledWith(
      expect.objectContaining({ pomodoroWorkMinutes: 40, activeSession: null }),
      true
    );
    expect(onApplyLocalFocusDailyGoal).toHaveBeenCalledWith(180, true);
  });
});

describe('resetUserWorkspaceInFirestore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateDoc.mockResolvedValue(undefined);
    mockBatchCommit.mockResolvedValue(undefined);
    mockWriteBatch.mockReturnValue({
      delete: mockBatchDelete,
      update: mockBatchUpdate,
      set: mockBatchSet,
      commit: mockBatchCommit,
    });
  });

  it('includes all 34 active and legacy collections and excludes appSettings', () => {
    expect(WORKSPACE_RESET_COLLECTION_NAMES).toHaveLength(34);
    expect(WORKSPACE_RESET_COLLECTION_NAMES).not.toContain('appSettings');
    for (const expected of [
      'tasks',
      'schedule',
      'habits',
      'focusSessions',
      'focusSettings',
      'notes',
      'plannerBlocks',
      'plannerTemplates',
      'chapters',
      'countdowns',
      'visionGoals',
      'moodRatings',
      'bodyLogs',
      'bodySettings',
      'lifeProfiles',
      'areaSettings',
      'yearlyThemes',
      'journalDocs',
      'journalStats',
      'moneySettings',
      'moneyTransactions',
      'moneySavingsGoals',
      'moneySavingsEntries',
      'moneyDues',
      'moneyWishlist',
      'lifeChapters',
      'journalEntries',
      'reviewSuggestions',
      'activityLogs',
      'people',
      'peopleSuggestions',
      'commitments',
      'timelineEvents',
      'vaultItems',
    ]) {
      expect(WORKSPACE_RESET_COLLECTION_NAMES).toContain(expected);
    }
  });

  it('deletes all documents across collections in batches of at most 400 and clears scratchpad without deleting users/{uid} or appSettings', async () => {
    const docsByCol: Record<string, Array<{ id: string; ref: { path: string } }>> = {
      tasks: Array.from({ length: 450 }, (_, idx) => ({
        id: `t-${idx}`,
        ref: { path: `users/user-1/tasks/t-${idx}` },
      })),
      habits: Array.from({ length: 100 }, (_, idx) => ({
        id: `h-${idx}`,
        ref: { path: `users/user-1/habits/h-${idx}` },
      })),
      journalEntries: [
        { id: 'je-1', ref: { path: 'users/user-1/journalEntries/je-1' } },
      ],
    };

    mockGetDocs.mockImplementation(async (qRef: { path: string }) => {
      const colName = qRef.path.split('/').pop() ?? '';
      return { docs: docsByCol[colName] ?? [] };
    });
    mockGetDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ scratchpad: 'Important notes to clear' }),
    });

    const progressUpdates: Array<{ phase: string; percent: number }> = [];
    const res = await resetUserWorkspaceInFirestore('user-1', {
      onProgress: (p) => progressUpdates.push({ phase: p.phase, percent: p.percent }),
    });

    expect(res).toEqual({ deletedDocsCount: 551, clearedScratchpad: true });
    // Queried all 34 collections
    expect(mockCollection).toHaveBeenCalledTimes(34);
    expect(mockCollection.mock.calls.some((c) => c[3] === 'appSettings')).toBe(false);
    // 551 docs -> 2 batches: 400 + 151
    expect(mockWriteBatch).toHaveBeenCalledTimes(2);
    expect(mockBatchDelete).toHaveBeenCalledTimes(551);
    expect(mockBatchCommit).toHaveBeenCalledTimes(2);
    // Scratchpad cleared on users/{uid}, profile doc itself never deleted
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    expect(mockUpdateDoc.mock.calls[0][0].path).toBe('users/user-1');
    expect(mockUpdateDoc.mock.calls[0][1]).toMatchObject({ scratchpad: '' });
    expect(progressUpdates[progressUpdates.length - 1]).toEqual({
      phase: 'finalizing',
      percent: 100,
    });
  });

  it('is idempotent when retried after a partial failure', async () => {
    let batchAttempt = 0;
    const initialTasks = Array.from({ length: 450 }, (_, idx) => ({
      id: `t-${idx}`,
      ref: { path: `users/user-1/tasks/t-${idx}` },
    }));
    let remainingTasks = [...initialTasks];
    let currentScratchpad = 'Pending wipe';

    mockGetDocs.mockImplementation(async (qRef: { path: string }) => {
      const colName = qRef.path.split('/').pop() ?? '';
      return { docs: colName === 'tasks' ? remainingTasks : [] };
    });
    mockGetDoc.mockImplementation(async () => ({
      exists: () => true,
      data: () => ({ scratchpad: currentScratchpad }),
    }));

    mockBatchCommit.mockImplementation(async () => {
      batchAttempt += 1;
      if (batchAttempt === 1) {
        // First 400 succeeded on server
        remainingTasks = remainingTasks.slice(400);
        return undefined;
      }
      if (batchAttempt === 2) {
        // Second batch fails midway
        throw new Error('Transient network failure');
      }
      // Retry commits remaining 50
      remainingTasks = [];
      return undefined;
    });
    mockUpdateDoc.mockImplementation(async (_ref: unknown, data: { scratchpad?: string }) => {
      if (data.scratchpad === '') {
        currentScratchpad = '';
      }
    });

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(resetUserWorkspaceInFirestore('user-1')).rejects.toThrow();
    } finally {
      consoleSpy.mockRestore();
    }

    expect(remainingTasks).toHaveLength(50);
    expect(currentScratchpad).toBe('Pending wipe');

    // Retry cleanly completes the remaining 50 + clears scratchpad
    const retryRes = await resetUserWorkspaceInFirestore('user-1');
    expect(retryRes).toEqual({ deletedDocsCount: 50, clearedScratchpad: true });
    expect(currentScratchpad).toBe('');

    // Re-running a third time when clean is a safe no-op
    mockBatchCommit.mockClear();
    mockUpdateDoc.mockClear();
    const idempotentRes = await resetUserWorkspaceInFirestore('user-1');
    expect(idempotentRes).toEqual({ deletedDocsCount: 0, clearedScratchpad: false });
    expect(mockBatchCommit).not.toHaveBeenCalled();
    expect(mockUpdateDoc).not.toHaveBeenCalled();
  });
});


