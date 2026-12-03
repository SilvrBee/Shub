import { describe, expect, it } from 'vitest';
import {
  INITIAL_FOCUS_SESSIONS,
  INITIAL_HABITS,
  INITIAL_TASKS,
} from '../../data/initialData';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_AREA_SETTINGS,
  DEFAULT_BODY_SETTINGS,
  DEFAULT_CHAPTER_COLOR,
  DEFAULT_LIFE_CHAPTER,
  DEFAULT_LIFE_PROFILE,
  DEFAULT_MONEY_SETTINGS,
  TaskPriority,
} from '../../types/dashboard';
import {
  CadenceWorkspaceSnapshot,
  applyBackupMergeToWorkspace,
  parseAndPreviewBackup,
} from '../backupUtils';
import {
  detectLocalUserDataForImport,
  markLocalImportCompleted,
  markLocalImportDismissed,
  readLocalImportDecision,
  shouldPromptLocalImport,
} from '../localImportPrompt';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function makeStarterLocalSnapshot(): CadenceWorkspaceSnapshot {
  return {
    settings: { ...DEFAULT_APP_SETTINGS },
    lifeProfile: { ...DEFAULT_LIFE_PROFILE },
    areaSettings: { ...DEFAULT_AREA_SETTINGS },
    bodySettings: { ...DEFAULT_BODY_SETTINGS },
    moneySettings: { ...DEFAULT_MONEY_SETTINGS },
    tasks: INITIAL_TASKS.map((t) => ({ ...t })),
    habits: INITIAL_HABITS.map((h) => ({
      ...h,
      completedDays: [...h.completedDays],
      completedDates: [...(h.completedDates ?? [])],
    })),
    focusSessions: INITIAL_FOCUS_SESSIONS.map((f) => ({ ...f })),
    moodRatings: [],
    chapters: [
      {
        id: 'drop_year',
        name: DEFAULT_LIFE_CHAPTER.name,
        theme: DEFAULT_LIFE_CHAPTER.theme,
        startDate: DEFAULT_LIFE_CHAPTER.startDate,
        endDate: DEFAULT_LIFE_CHAPTER.endDate,
        color: DEFAULT_CHAPTER_COLOR,
        goals: [...DEFAULT_LIFE_CHAPTER.goals],
      },
    ],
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
}

function makeEmptyCloudSnapshot(): CadenceWorkspaceSnapshot {
  return {
    settings: { ...DEFAULT_APP_SETTINGS },
    lifeProfile: { ...DEFAULT_LIFE_PROFILE },
    areaSettings: { ...DEFAULT_AREA_SETTINGS },
    bodySettings: { ...DEFAULT_BODY_SETTINGS },
    moneySettings: { ...DEFAULT_MONEY_SETTINGS },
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
}

describe('detectLocalUserDataForImport', () => {
  it('returns hasData=false when localStorage contains only starter defaults and empty collections', () => {
    const localSnapshot = makeStarterLocalSnapshot();
    const cloudSnapshot = makeEmptyCloudSnapshot();
    const result = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot,
      cloudSingletons: { settings: true },
      uid: 'user-1',
    });

    expect(result.hasData).toBe(false);
    expect(result.totalCount).toBe(0);
    expect(result.breakdown).toEqual([]);
    expect(result.summaryText).toBe('');
    expect(shouldPromptLocalImport('user-1', result, createMemoryStorage())).toBe(false);
  });

  it('ignores date and timestamp drift on old seeded starter data', () => {
    const localSnapshot = makeStarterLocalSnapshot();
    // Simulate starter items created weeks earlier with older dates/timestamps
    localSnapshot.tasks = localSnapshot.tasks.map((t) => ({
      ...t,
      dueDate: t.dueDate ? '2025-01-10' : undefined,
      deadlineDate: t.deadlineDate ? '2025-01-12' : undefined,
      createdAt: '2025-01-10T09:00:00.000Z',
    }));
    localSnapshot.habits = localSnapshot.habits.map((h) => ({
      ...h,
      completedDates: ['2025-01-06', '2025-01-07'],
    }));
    localSnapshot.focusSessions = localSnapshot.focusSessions.map((f) => ({
      ...f,
      dateKey: '2025-01-09',
      completedAt: '2025-01-09T14:30:00.000Z',
    }));

    const result = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot: makeEmptyCloudSnapshot(),
      cloudSingletons: { settings: true },
      uid: 'user-1',
    });

    expect(result.hasData).toBe(false);
    expect(result.totalCount).toBe(0);
  });

  it('detects user-created items across collections and formats summary counts accurately', () => {
    const localSnapshot = makeStarterLocalSnapshot();
    localSnapshot.tasks.push(
      {
        id: 'user-task-1',
        title: 'Write thesis draft',
        category: 'Study',
        priority: TaskPriority.High,
        completed: false,
        repeat: 'none',
        createdAt: '2026-04-01T10:00:00.000Z',
      },
      {
        id: 'user-task-2',
        title: 'Buy groceries',
        category: 'Personal',
        priority: TaskPriority.Low,
        completed: true,
        repeat: 'none',
        createdAt: '2026-04-01T11:00:00.000Z',
      }
    );
    localSnapshot.habits.push({
      id: 'user-habit-1',
      name: 'Stretch 10m',
      category: 'Health',
      targetDaysPerWeek: 5,
      completedDays: [true, false, false, false, false, false, false],
      completedDates: ['2026-04-01'],
    });
    localSnapshot.focusSessions.push({
      id: 'user-focus-1',
      label: 'Deep thesis writing',
      minutes: 50,
      dateKey: '2026-04-01',
      completedAt: '2026-04-01T12:00:00.000Z',
      type: 'work',
      status: 'completed',
      mode: 'pomodoro',
    });
    localSnapshot.countdowns.push({
      id: 'user-cd-1',
      title: 'Thesis defense',
      targetDate: '2026-06-15',
      icon: 'Flag',
      pinned: true,
    });

    const result = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot: makeEmptyCloudSnapshot(),
      cloudSingletons: { settings: true },
      uid: 'user-1',
    });

    expect(result.hasData).toBe(true);
    expect(result.totalCount).toBe(5);
    expect(result.summaryText).toBe('2 tasks, 1 habit, 1 focus session, 1 countdown');
    // Sample starter items must not leak into importPayload
    expect(result.importPayload.tasks).toHaveLength(2);
    expect(result.importPayload.habits).toHaveLength(1);
    expect(result.importPayload.focusSessions).toHaveLength(1);
    expect(result.importPayload.countdowns).toHaveLength(1);
    expect(result.importPayload.chapters).toBeUndefined();
  });

  it('detects when a built-in starter item was modified by the user', () => {
    const localSnapshot = makeStarterLocalSnapshot();
    localSnapshot.tasks[0] = {
      ...localSnapshot.tasks[0],
      title: 'Edited starter task title',
    };

    const result = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot: makeEmptyCloudSnapshot(),
      cloudSingletons: { settings: true },
      uid: 'user-1',
    });

    expect(result.hasData).toBe(true);
    expect(result.totalCount).toBe(1);
    expect(result.summaryText).toBe('1 task');
    expect(result.importPayload.tasks?.map((t) => t.id)).toEqual(['task-1']);
  });

  it('excludes items whose IDs already exist in cloud and merges cleanly without overwriting', () => {
    const localSnapshot = makeStarterLocalSnapshot();
    localSnapshot.tasks.push(
      {
        id: 'shared-task-id',
        title: 'Local older version',
        priority: TaskPriority.Low,
        completed: false,
        repeat: 'none',
        createdAt: '2026-04-01T08:00:00.000Z',
      },
      {
        id: 'local-only-task',
        title: 'Only on device',
        priority: TaskPriority.High,
        completed: false,
        repeat: 'none',
        createdAt: '2026-04-01T09:00:00.000Z',
      }
    );

    const cloudSnapshot = makeEmptyCloudSnapshot();
    cloudSnapshot.tasks.push({
      id: 'shared-task-id',
      title: 'Cloud authoritative version',
      priority: TaskPriority.High,
      completed: true,
      repeat: 'none',
      createdAt: '2026-04-01T12:00:00.000Z',
    });

    const detection = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot,
      cloudSingletons: { settings: true },
      uid: 'user-1',
    });

    expect(detection.hasData).toBe(true);
    expect(detection.summaryText).toBe('1 task');
    expect(detection.importPayload.tasks?.map((t) => t.id)).toEqual(['local-only-task']);

    // Verify merge import via backup pipeline preserves existing cloud task without overwriting
    const parsed = parseAndPreviewBackup(
      JSON.stringify(detection.importPayload),
      cloudSnapshot,
      { settings: true }
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const merged = applyBackupMergeToWorkspace(cloudSnapshot, parsed.preview, false);
    expect(merged.summary.createdCount).toBe(1);
    expect(merged.summary.overwrittenCount).toBe(0);
    expect(merged.nextWorkspace.tasks).toHaveLength(2);
    expect(merged.nextWorkspace.tasks.find((t) => t.id === 'shared-task-id')?.title).toBe(
      'Cloud authoritative version'
    );
    expect(merged.nextWorkspace.tasks.find((t) => t.id === 'local-only-task')?.title).toBe(
      'Only on device'
    );
  });

  it('ignores non-new user items when everything created locally is already in cloud', () => {
    const localSnapshot = makeStarterLocalSnapshot();
    localSnapshot.countdowns.push({
      id: 'my-cd-1',
      title: 'Synced countdown',
      targetDate: '2026-06-15',
      icon: 'Flag',
      pinned: true,
    });
    const cloudSnapshot = makeEmptyCloudSnapshot();
    cloudSnapshot.countdowns.push({
      id: 'my-cd-1',
      title: 'Synced countdown (cloud edit)',
      targetDate: '2026-06-20',
      icon: 'Flag',
      pinned: true,
    });

    const result = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot,
      cloudSingletons: { settings: true },
      uid: 'user-1',
    });

    expect(result.hasData).toBe(false);
  });
});

describe('per-account local import decision persistence', () => {
  it('remembers Not now with fingerprint and only re-prompts when new local data appears', () => {
    const storage = createMemoryStorage();
    const localSnapshot = makeStarterLocalSnapshot();
    localSnapshot.tasks.push({
      id: 'local-task-a',
      title: 'Draft outline',
      priority: TaskPriority.Medium,
      completed: false,
      repeat: 'none',
      createdAt: '2026-04-01T10:00:00.000Z',
    });

    const firstDetection = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot: makeEmptyCloudSnapshot(),
      cloudSingletons: { settings: true },
      uid: 'uid-alice',
    });

    expect(shouldPromptLocalImport('uid-alice', firstDetection, storage)).toBe(true);

    markLocalImportDismissed('uid-alice', firstDetection.fingerprint, storage);
    expect(readLocalImportDecision('uid-alice', storage)?.status).toBe('dismissed');

    // Signing in again with identical local data must NOT re-prompt
    const repeatDetection = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot: makeEmptyCloudSnapshot(),
      cloudSingletons: { settings: true },
      uid: 'uid-alice',
    });
    expect(repeatDetection.fingerprint).toBe(firstDetection.fingerprint);
    expect(shouldPromptLocalImport('uid-alice', repeatDetection, storage)).toBe(false);

    // Adding new local data while signed out produces a new fingerprint -> re-prompts
    localSnapshot.countdowns.push({
      id: 'local-cd-b',
      title: 'New local milestone',
      targetDate: '2026-07-01',
      icon: 'Flag',
      pinned: false,
    });
    const updatedDetection = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot: makeEmptyCloudSnapshot(),
      cloudSingletons: { settings: true },
      uid: 'uid-alice',
    });
    expect(updatedDetection.fingerprint).not.toBe(firstDetection.fingerprint);
    expect(shouldPromptLocalImport('uid-alice', updatedDetection, storage)).toBe(true);
  });

  it('never prompts again for the same uid after Import succeeds, while keeping decisions isolated across accounts', () => {
    const storage = createMemoryStorage();
    const localSnapshot = makeStarterLocalSnapshot();
    localSnapshot.tasks.push({
      id: 'local-task-shared',
      title: 'Offline work item',
      priority: TaskPriority.High,
      completed: false,
      repeat: 'none',
      createdAt: '2026-04-01T10:00:00.000Z',
    });

    const detectionForAlice = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot: makeEmptyCloudSnapshot(),
      cloudSingletons: { settings: true },
      uid: 'uid-alice',
    });

    markLocalImportCompleted('uid-alice', storage);
    expect(shouldPromptLocalImport('uid-alice', detectionForAlice, storage)).toBe(false);

    // Even if more local data is created later, Alice chose Import once on this device
    localSnapshot.countdowns.push({
      id: 'local-cd-extra',
      title: 'Extra local milestone',
      targetDate: '2026-08-01',
      icon: 'Calendar',
      pinned: false,
    });
    const nextDetectionForAlice = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot: makeEmptyCloudSnapshot(),
      cloudSingletons: { settings: true },
      uid: 'uid-alice',
    });
    expect(shouldPromptLocalImport('uid-alice', nextDetectionForAlice, storage)).toBe(false);

    // Signing in with a different Google account (Bob) on the same browser STILL asks Bob cleanly
    const detectionForBob = detectLocalUserDataForImport({
      localSnapshot,
      cloudSnapshot: makeEmptyCloudSnapshot(),
      cloudSingletons: { settings: true },
      uid: 'uid-bob',
    });
    expect(shouldPromptLocalImport('uid-bob', detectionForBob, storage)).toBe(true);
  });
});
