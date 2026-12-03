import { describe, expect, it, vi } from 'vitest';
import {
  DashboardView,
  DEFAULT_APP_SETTINGS,
  DEFAULT_AREA_SETTINGS,
  DEFAULT_BODY_SETTINGS,
  DEFAULT_CHAPTER_COLOR,
  DEFAULT_FOCUS_SETTINGS,
  DEFAULT_LIFE_CHAPTER,
  DEFAULT_LIFE_PROFILE,
  DEFAULT_MONEY_SETTINGS,
  TaskPriority,
} from '../../types/dashboard';
import {
  applyBackupMergeToWorkspace,
  BACKUP_OVERDUE_DAYS,
  BACKUP_SCHEMA_VERSION,
  buildBackupFilename,
  buildPreImportBackupFilename,
  buildPreResetBackupFilename,
  buildWorkspaceBackupPayload,
  CadenceWorkspaceSnapshot,
  executeSafeBackupImport,
  executeSafeWorkspaceReset,
  getBackupReminderStatus,
  MAX_BACKUP_FILE_BYTES,
  MAX_BACKUP_RECORDS_PER_COLLECTION,
  parseAndPreviewBackup,
  resetLocalWorkspaceStorage,
  serializeWorkspaceBackup,
} from '../backupUtils';
import { DEFAULT_FOCUS_DAILY_GOAL } from '../focusUtils';
import { detectLocalUserDataForImport } from '../localImportPrompt';
import {
  INITIAL_FOCUS_SESSIONS,
  INITIAL_HABITS,
  INITIAL_TASKS,
} from '../../data/initialData';

function createEmptySnapshot(): CadenceWorkspaceSnapshot {
  return {
    settings: { ...DEFAULT_APP_SETTINGS },
    lifeProfile: { ...DEFAULT_LIFE_PROFILE },
    areaSettings: {
      ...DEFAULT_AREA_SETTINGS,
      categoryAreaMap: { ...DEFAULT_AREA_SETTINGS.categoryAreaMap },
      journalOpenedDates: [...DEFAULT_AREA_SETTINGS.journalOpenedDates],
    },
    bodySettings: { ...DEFAULT_BODY_SETTINGS },
    moneySettings: {
      ...DEFAULT_MONEY_SETTINGS,
      categories: [...DEFAULT_MONEY_SETTINGS.categories],
      categoryBudgets: { ...DEFAULT_MONEY_SETTINGS.categoryBudgets },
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
}

function createPopulatedSnapshot(): CadenceWorkspaceSnapshot {
  const base = createEmptySnapshot();
  return {
    ...base,
    tasks: [
      {
        id: 'task-1',
        title: 'Prepare design review',
        category: 'Work',
        priority: TaskPriority.High,
        dueDate: '2026-11-29',
        dueTime: '14:00',
        completed: false,
        createdAt: '2026-11-28T09:00:00.000Z',
      },
    ],
    habits: [
      {
        id: 'habit-1',
        name: 'Morning walk',
        category: 'Health',
        targetDaysPerWeek: 5,
        completedDays: [true, true, false, true, false, false, false],
        completedDates: ['2026-11-28', '2026-11-29'],
      },
    ],
    focusSessions: [
      {
        id: 'focus-1',
        label: 'Deep work sprint',
        minutes: 25,
        completedAt: '2026-11-29T10:00:00.000Z',
        dateKey: '2026-11-29',
      },
    ],
    moodRatings: [
      {
        id: '2026-11-29',
        dateKey: '2026-11-29',
        rating: 4.5,
        updatedAt: '2026-11-29T18:00:00.000Z',
      },
    ],
    chapters: [
      {
        id: 'chap-1',
        name: 'Autumn Semester',
        theme: 'Consistency',
        startDate: '2026-09-01',
        endDate: '2026-12-20',
        color: 'violet',
        goals: ['Finish thesis draft'],
      },
    ],
    countdowns: [
      {
        id: 'cd-1',
        title: 'Demo Day',
        targetDate: '2026-12-15',
        icon: 'Flag',
        pinned: true,
      },
    ],
    bodyLogs: [
      {
        id: '2026-11-29',
        dateKey: '2026-11-29',
        source: 'manual',
        steps: 8500,
        sleepHours: 7.5,
        weight: 68.5,
        waterGlasses: 8,
      },
    ],
    journalDocs: [
      {
        id: '2026',
        year: 2026,
        docId: 'gdoc-12345',
        docUrl: 'https://docs.google.com/document/d/gdoc-12345/edit',
        docTitle: 'Cadence Journal 2026',
      },
    ],
    journalStats: [
      {
        id: '2026-11-29',
        dateKey: '2026-11-29',
        year: 2026,
        words: 420,
        letters: 1980,
        characters: 2400,
        paragraphs: 6,
        docId: 'gdoc-12345',
      },
    ],
    yearlyThemes: [
      {
        id: '2026',
        year: 2026,
        phrase: 'Steady Craft',
        description: 'Build deliberate habits',
        color: 'emerald',
      },
    ],
    visionGoals: [
      {
        id: 'vg-1',
        title: 'Ship personal toolkit',
        areaId: 'projects',
        emoji: '🚀',
        status: 'in-progress',
        horizon: 'this-year',
        order: 0,
        milestones: [{ id: 'ms-1', title: 'Complete backup module', completed: true }],
      },
    ],
    moneyTransactions: [
      {
        id: 'tx-1',
        type: 'expense',
        amount: 450,
        category: 'Food',
        dateKey: '2026-11-29',
      },
    ],
    moneySavingsGoals: [
      {
        id: 'goal-1',
        title: 'Emergency Buffer',
        targetAmount: 50000,
        savedAmount: 12000,
      },
    ],
    moneySavingsEntries: [
      {
        id: 'entry-1',
        goalId: 'goal-1',
        kind: 'add',
        amount: 2000,
        dateKey: '2026-11-29',
      },
    ],
    moneyDues: [
      {
        id: 'due-1',
        personName: 'Aarav',
        direction: 'lent',
        amount: 600,
        dateKey: '2026-11-20',
        status: 'pending',
      },
    ],
    moneyWishlist: [
      {
        id: 'wish-1',
        name: 'Mechanical Keyboard',
        estimatedPrice: 6500,
        link: 'https://example.com/kb',
        category: 'Shopping',
        priority: 'medium',
        status: 'wanted',
        dateAdded: '2026-11-15',
      },
    ],
  };
}

describe('backupUtils export shape and filename', () => {
  it('generates standard cadence-backup-YYYY-MM-DD.json filenames', () => {
    expect(buildBackupFilename('2026-11-29')).toBe('cadence-backup-2026-11-29.json');
  });

  it('includes schemaVersion, exportedAt, all collections and settings without secrets or journal text', () => {
    const snapshot = createPopulatedSnapshot();
    // Simulate unexpected extra properties on runtime objects (tokens, API keys, journal text, ownerId)
    const dirtySnapshot = {
      ...snapshot,
      tasks: [
        {
          ...snapshot.tasks[0],
          ownerId: 'uid-secret-123',
          accessToken: 'ya29.secret-token',
          apiKey: 'AIza-secret-key',
        },
      ],
      journalStats: [
        {
          ...snapshot.journalStats[0],
          entryText: 'Private diary entry should never export',
          snippet: 'Private snippet',
          entrySnippet: 'Another private snippet',
          ownerId: 'uid-secret-123',
        },
      ],
      journalDocs: [
        {
          ...snapshot.journalDocs[0],
          accessToken: 'token-should-strip',
          refreshToken: 'refresh-should-strip',
          journalLiveEntries: ['Private live text'],
        },
      ],
    } as unknown as CadenceWorkspaceSnapshot;

    const fixedNow = new Date('2026-11-29T11:15:20.000Z');
    const payload = buildWorkspaceBackupPayload(dirtySnapshot, fixedNow);

    expect(payload.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(payload.exportedAt).toBe('2026-11-29T11:15:20.000Z');

    // Verify all expected top-level sections exist
    const expectedKeys = [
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
    ];
    expect(Object.keys(payload).sort()).toEqual([...expectedKeys].sort());

    const serialized = serializeWorkspaceBackup(dirtySnapshot, fixedNow);
    expect(serialized).not.toContain('ya29.secret-token');
    expect(serialized).not.toContain('AIza-secret-key');
    expect(serialized).not.toContain('token-should-strip');
    expect(serialized).not.toContain('refresh-should-strip');
    expect(serialized).not.toContain('Private diary entry');
    expect(serialized).not.toContain('Private snippet');
    expect(serialized).not.toContain('journalLiveEntries');
    expect(serialized).not.toContain('uid-secret-123');

    // Export should round-trip cleanly through parseAndPreviewBackup
    const previewRes = parseAndPreviewBackup(serialized, createEmptySnapshot());
    expect(previewRes.ok).toBe(true);
    if (previewRes.ok) {
      expect(previewRes.preview.totals.invalidRecords).toBe(0);
      expect(previewRes.preview.totals.valid).toBeGreaterThan(15);
    }
  });
});

describe('backupUtils rejection of malformed files', () => {
  const emptyWorkspace = createEmptySnapshot();

  it('rejects empty files, invalid JSON, and non-object JSON roots', () => {
    expect(parseAndPreviewBackup('', emptyWorkspace).ok).toBe(false);
    expect(parseAndPreviewBackup('   ', emptyWorkspace).ok).toBe(false);
    expect(parseAndPreviewBackup('{not-json', emptyWorkspace).ok).toBe(false);
    expect(parseAndPreviewBackup('[]', emptyWorkspace).ok).toBe(false);
    expect(parseAndPreviewBackup('"hello"', emptyWorkspace).ok).toBe(false);
  });

  it('rejects missing or unknown schemaVersion values', () => {
    const missingVersion = JSON.stringify({ exportedAt: '2026-11-29T10:00:00.000Z', tasks: [] });
    const unknownVersion = JSON.stringify({
      schemaVersion: 99,
      exportedAt: '2026-11-29T10:00:00.000Z',
      tasks: [],
    });
    const stringVersion = JSON.stringify({
      schemaVersion: '1',
      exportedAt: '2026-11-29T10:00:00.000Z',
      tasks: [],
    });

    const r1 = parseAndPreviewBackup(missingVersion, emptyWorkspace);
    const r2 = parseAndPreviewBackup(unknownVersion, emptyWorkspace);
    const r3 = parseAndPreviewBackup(stringVersion, emptyWorkspace);

    expect(r1.ok).toBe(false);
    expect(r2.ok).toBe(false);
    expect(r3.ok).toBe(false);
    if (!r2.ok) {
      expect(r2.error).toContain('schemaVersion');
    }
  });

  it('rejects missing/invalid exportedAt and unsupported or forbidden root keys', () => {
    const badExportedAt = JSON.stringify({
      schemaVersion: 1,
      exportedAt: 'not-a-timestamp',
      tasks: [],
    });
    expect(parseAndPreviewBackup(badExportedAt, emptyWorkspace).ok).toBe(false);

    const unknownRootKey = JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-11-29T10:00:00.000Z',
      unknownSection: [],
    });
    const unknownRes = parseAndPreviewBackup(unknownRootKey, emptyWorkspace);
    expect(unknownRes.ok).toBe(false);
    if (!unknownRes.ok) expect(unknownRes.error).toContain('unsupported top-level key');

    const forbiddenTokenKey = JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-11-29T10:00:00.000Z',
      accessToken: 'secret',
    });
    expect(parseAndPreviewBackup(forbiddenTokenKey, emptyWorkspace).ok).toBe(false);
  });

  it('rejects files exceeding MAX_BACKUP_FILE_BYTES or per-collection limits', () => {
    const oversized = parseAndPreviewBackup(
      { text: '{}', byteSize: MAX_BACKUP_FILE_BYTES + 1, fileName: 'huge.json' },
      emptyWorkspace
    );
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) {
      expect(oversized.error).toContain('exceeds the maximum allowed size');
    }

    const nonArrayTasks = JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-11-29T10:00:00.000Z',
      tasks: { bad: true },
    });
    expect(parseAndPreviewBackup(nonArrayTasks, emptyWorkspace).ok).toBe(false);

    const tooManyTasks = JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-11-29T10:00:00.000Z',
      tasks: new Array(MAX_BACKUP_RECORDS_PER_COLLECTION + 1).fill({ id: 'x' }),
    });
    const limitRes = parseAndPreviewBackup(tooManyTasks, emptyWorkspace);
    expect(limitRes.ok).toBe(false);
    if (!limitRes.ok) {
      expect(limitRes.error).toContain('limit');
    }
  });
});

describe('backupUtils strict import validation & preview counts', () => {
  it('classifies new, existing, and invalid records with clear reasons', () => {
    const existing = createPopulatedSnapshot();

    const backupObj = {
      schemaVersion: 1,
      exportedAt: '2026-11-29T12:00:00.000Z',
      tasks: [
        // Existing id (task-1 already exists in workspace)
        {
          id: 'task-1',
          title: 'Updated title from backup',
          priority: TaskPriority.Low,
          completed: true,
          createdAt: '2026-11-28T09:00:00.000Z',
        },
        // New valid task
        {
          id: 'task-2',
          title: 'Brand new task',
          priority: TaskPriority.Medium,
          completed: false,
          createdAt: '2026-11-29T09:00:00.000Z',
        },
        // Duplicate id inside backup -> skipped invalid
        {
          id: 'task-2',
          title: 'Duplicate inside backup',
          priority: TaskPriority.Medium,
          completed: false,
          createdAt: '2026-11-29T09:00:00.000Z',
        },
        // Invalid priority
        {
          id: 'task-bad-prio',
          title: 'Bad prio',
          priority: 'Urgent',
          completed: false,
          createdAt: '2026-11-29T09:00:00.000Z',
        },
        // Disallowed field
        {
          id: 'task-bad-field',
          title: 'Injected field',
          priority: TaskPriority.Low,
          completed: false,
          isAdmin: true,
          createdAt: '2026-11-29T09:00:00.000Z',
        },
      ],
      habits: [
        {
          id: 'habit-bad-days',
          name: 'Broken habit',
          category: 'Health',
          targetDaysPerWeek: 3,
          completedDays: [true, false], // must be 7 booleans
        },
      ],
      focusSessions: [
        {
          id: 'focus-bad-min',
          label: 'Too long',
          minutes: 999, // max 600
          completedAt: '2026-11-29T10:00:00.000Z',
          dateKey: '2026-11-29',
        },
      ],
      moodRatings: [
        {
          id: '2026-11-28',
          dateKey: '2026-11-28',
          rating: 4.3, // must be 0.5 step
        },
      ],
      chapters: [
        {
          id: 'chap-bad-dates',
          name: 'Backwards',
          theme: 'Test',
          startDate: '2026-12-10',
          endDate: '2026-12-01', // end before start
          color: 'blue',
          goals: [],
        },
      ],
      bodyLogs: [
        {
          id: '2026-11-28',
          dateKey: '2026-11-28',
          source: 'manual',
          sleepHours: 30, // max 24
        },
      ],
      journalStats: [
        {
          id: '2026-11-28',
          dateKey: '2026-11-28',
          year: 2025, // mismatches dateKey year
          words: 100,
          letters: 400,
          characters: 500,
          paragraphs: 2,
        },
      ],
      moneyTransactions: [
        {
          id: 'tx-neg',
          type: 'expense',
          amount: -25, // must be > 0
          category: 'Food',
          dateKey: '2026-11-29',
        },
      ],
      moneySavingsEntries: [
        // Valid entry referencing existing workspace goal-1
        {
          id: 'entry-new',
          goalId: 'goal-1',
          kind: 'add',
          amount: 500,
          dateKey: '2026-11-29',
        },
        // Orphan entry referencing non-existent goal
        {
          id: 'entry-orphan',
          goalId: 'missing-goal',
          kind: 'add',
          amount: 500,
          dateKey: '2026-11-29',
        },
      ],
      moneyWishlist: [
        {
          id: 'wish-xss',
          name: 'Unsafe link',
          estimatedPrice: 1000,
          link: 'javascript:alert(1)',
          category: 'Shopping',
          priority: 'low',
          status: 'wanted',
          dateAdded: '2026-11-29',
        },
      ],
    };

    const res = parseAndPreviewBackup(JSON.stringify(backupObj), existing, {
      settings: false,
      areaSettings: false,
      lifeProfile: false,
      bodySettings: false,
      moneySettings: false,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const tasksPreview = res.preview.collections.find((c) => c.key === 'tasks')!;
    expect(tasksPreview.totalCount).toBe(5);
    expect(tasksPreview.validCount).toBe(2);
    expect(tasksPreview.existingCount).toBe(1);
    expect(tasksPreview.newCount).toBe(1);
    expect(tasksPreview.invalidCount).toBe(3);
    expect(tasksPreview.invalidRecords.map((r) => r.reason)).toEqual([
      'Duplicate id "task-2" inside backup file',
      'Invalid priority value',
      'Disallowed field "isAdmin"',
    ]);

    const entriesPreview = res.preview.collections.find((c) => c.key === 'moneySavingsEntries')!;
    expect(entriesPreview.validCount).toBe(1);
    expect(entriesPreview.invalidCount).toBe(1);
    expect(entriesPreview.invalidRecords[0].reason).toContain('unknown savings goal');

    expect(res.preview.collections.find((c) => c.key === 'habits')!.invalidCount).toBe(1);
    expect(res.preview.collections.find((c) => c.key === 'focusSessions')!.invalidCount).toBe(1);
    expect(res.preview.collections.find((c) => c.key === 'moodRatings')!.invalidCount).toBe(1);
    expect(res.preview.collections.find((c) => c.key === 'chapters')!.invalidCount).toBe(1);
    expect(res.preview.collections.find((c) => c.key === 'bodyLogs')!.invalidCount).toBe(1);
    expect(res.preview.collections.find((c) => c.key === 'journalStats')!.invalidCount).toBe(1);
    expect(res.preview.collections.find((c) => c.key === 'moneyTransactions')!.invalidCount).toBe(1);
    expect(res.preview.collections.find((c) => c.key === 'moneyWishlist')!.invalidCount).toBe(1);

    expect(res.preview.totals.newRecords).toBe(2); // task-2 + entry-new
    expect(res.preview.totals.existingRecords).toBe(1); // task-1
    expect(res.preview.totals.invalidRecords).toBe(12);
  });
});

describe('backupUtils merge and overwrite behavior', () => {
  it('keeps existing records on duplicate id by default (merge mode) and adds new ones', () => {
    const existing = createPopulatedSnapshot();
    const backup = {
      schemaVersion: 1,
      exportedAt: '2026-11-29T12:00:00.000Z',
      settings: {
        ...DEFAULT_APP_SETTINGS,
        theme: 'rose',
      },
      tasks: [
        {
          id: 'task-1',
          title: 'Overwritten Title Should Be Ignored In Merge Mode',
          priority: TaskPriority.Low,
          completed: true,
          createdAt: '2026-11-28T09:00:00.000Z',
        },
        {
          id: 'task-2',
          title: 'Imported New Task',
          priority: TaskPriority.Medium,
          completed: false,
          createdAt: '2026-11-29T09:00:00.000Z',
        },
        {
          id: 'task-invalid',
          title: '',
          priority: TaskPriority.Low,
          completed: false,
        },
      ],
    };

    const parsed = parseAndPreviewBackup(JSON.stringify(backup), existing);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { nextWorkspace, summary } = applyBackupMergeToWorkspace(existing, parsed.preview, false);

    expect(summary.overwriteDuplicates).toBe(false);
    expect(summary.createdCount).toBe(1); // task-2
    expect(summary.overwrittenCount).toBe(0);
    expect(summary.keptExistingCount).toBe(2); // task-1 + settings
    expect(summary.skippedInvalidCount).toBe(1);

    // Original task-1 preserved
    expect(nextWorkspace.tasks.find((t) => t.id === 'task-1')?.title).toBe('Prepare design review');
    // New task-2 added
    expect(nextWorkspace.tasks.find((t) => t.id === 'task-2')?.title).toBe('Imported New Task');
    // Existing settings preserved in merge mode
    expect(nextWorkspace.settings.theme).toBe('cobalt');
  });

  it('overwrites duplicate IDs and settings when overwriteDuplicates is true while preserving non-colliding records', () => {
    const existing = createPopulatedSnapshot();
    const backup = {
      schemaVersion: 1,
      exportedAt: '2026-11-29T12:00:00.000Z',
      settings: {
        ...DEFAULT_APP_SETTINGS,
        theme: 'rose',
      },
      tasks: [
        {
          id: 'task-1',
          title: 'Replaced Task Title',
          priority: TaskPriority.Low,
          completed: true,
          createdAt: '2026-11-28T09:00:00.000Z',
        },
        {
          id: 'task-2',
          title: 'Added Task Title',
          priority: TaskPriority.High,
          completed: false,
          createdAt: '2026-11-29T09:00:00.000Z',
        },
      ],
    };

    const parsed = parseAndPreviewBackup(JSON.stringify(backup), existing);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { nextWorkspace, summary } = applyBackupMergeToWorkspace(existing, parsed.preview, true);

    expect(summary.overwriteDuplicates).toBe(true);
    expect(summary.createdCount).toBe(1); // task-2
    expect(summary.overwrittenCount).toBe(2); // task-1 + settings
    expect(summary.keptExistingCount).toBe(0);

    expect(nextWorkspace.tasks.find((t) => t.id === 'task-1')?.title).toBe('Replaced Task Title');
    expect(nextWorkspace.tasks.find((t) => t.id === 'task-2')?.title).toBe('Added Task Title');
    expect(nextWorkspace.settings.theme).toBe('rose');
    // Unrelated collections not present in partial backup remain untouched
    expect(nextWorkspace.habits).toHaveLength(1);
    expect(nextWorkspace.moneySavingsGoals).toHaveLength(1);
  });

  it('silently falls back removed styles in imported backup settings to classic', () => {
    const existing = createPopulatedSnapshot();
    const removedStyles = [
      'editorial',
      'editorial-atelier',
      'aurora',
      'aurora-glass',
      'minimalism',
      'bento',
      'swiss',
      'retro',
    ];

    for (const removedStyle of removedStyles) {
      const backup = {
        schemaVersion: 1,
        exportedAt: '2026-11-29T12:00:00.000Z',
        settings: {
          ...DEFAULT_APP_SETTINGS,
          style: removedStyle,
        },
      };

      const parsed = parseAndPreviewBackup(JSON.stringify(backup), existing);
      expect(parsed.ok, `Expected backup with style "${removedStyle}" to parse`).toBe(true);
      if (!parsed.ok) continue;

      const settingsPreview = parsed.preview.singletons.find((s) => s.key === 'settings');
      expect(settingsPreview?.valid).toBe(true);
      expect((settingsPreview?.value as { style?: string } | undefined)?.style).toBe('classic');

      const { nextWorkspace } = applyBackupMergeToWorkspace(existing, parsed.preview, true);
      expect(nextWorkspace.settings.style).toBe('classic');
    }
  });

  it('silently falls back legacy defaultView values (overview, schedule, notes, workspace) in imported backup settings to home', () => {
    const existing = createPopulatedSnapshot();
    const legacyViews = ['overview', 'schedule', 'notes', 'workspace'] as const;

    for (const legacyView of legacyViews) {
      const backup = {
        schemaVersion: 2,
        exportedAt: '2026-11-29T12:00:00.000Z',
        settings: {
          ...DEFAULT_APP_SETTINGS,
          defaultView: legacyView,
        },
      };

      const parsed = parseAndPreviewBackup(JSON.stringify(backup), existing);
      expect(parsed.ok, `Expected backup with defaultView "${legacyView}" to parse`).toBe(true);
      if (!parsed.ok) continue;

      const settingsPreview = parsed.preview.singletons.find((s) => s.key === 'settings');
      expect(settingsPreview?.valid).toBe(true);
      expect((settingsPreview?.value as { defaultView?: string } | undefined)?.defaultView).toBe(
        DashboardView.Home
      );

      const { nextWorkspace } = applyBackupMergeToWorkspace(existing, parsed.preview, true);
      expect(nextWorkspace.settings.defaultView).toBe(DashboardView.Home);
    }

    const activeBackup = {
      schemaVersion: 2,
      exportedAt: '2026-11-29T12:00:00.000Z',
      settings: {
        ...DEFAULT_APP_SETTINGS,
        defaultView: DashboardView.Planner,
      },
    };
    const activeParsed = parseAndPreviewBackup(JSON.stringify(activeBackup), existing);
    expect(activeParsed.ok).toBe(true);
    if (activeParsed.ok) {
      const { nextWorkspace } = applyBackupMergeToWorkspace(existing, activeParsed.preview, true);
      expect(nextWorkspace.settings.defaultView).toBe(DashboardView.Planner);
    }
  });

  it('accepts older backups containing removed scratchpad, schedule, and notes fields without errors and ignores them', () => {
    const existing = createEmptySnapshot();
    const legacyBackup = JSON.stringify({
      schemaVersion: 2,
      exportedAt: '2026-11-15T10:00:00.000Z',
      scratchpad: 'Old quick thoughts that should be ignored',
      schedule: [
        {
          id: 'sched-legacy-1',
          title: 'Morning standup',
          startTime: '09:00',
          endTime: '09:30',
          category: 'Work',
        },
      ],
      notes: [
        {
          id: 'note-legacy-1',
          title: 'Old note',
          category: 'General',
          content: 'Legacy note body',
          updatedAt: '2026-11-15T09:00:00.000Z',
        },
      ],
      tasks: [
        {
          id: 'task-kept-1',
          title: 'Task from older backup',
          priority: TaskPriority.Medium,
          completed: false,
          createdAt: '2026-11-15T08:00:00.000Z',
        },
      ],
    });

    const parsed = parseAndPreviewBackup(legacyBackup, existing);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.preview.totals.invalidRecords).toBe(0);
    expect(parsed.preview.totals.valid).toBe(1);
    expect(parsed.preview.collections.some((c) => c.key === ('schedule' as string))).toBe(false);
    expect(parsed.preview.collections.some((c) => c.key === ('notes' as string))).toBe(false);
    expect(parsed.preview.singletons.some((s) => s.key === ('scratchpad' as string))).toBe(false);

    const { nextWorkspace, summary } = applyBackupMergeToWorkspace(existing, parsed.preview, false);
    expect(summary.createdCount).toBe(1);
    expect(nextWorkspace.tasks.some((t) => t.id === 'task-kept-1')).toBe(true);
  });
});

describe('backupUtils reminder nudge status', () => {
  it('formats never, recent, boundary (30d), and overdue (>30d) statuses correctly', () => {
    const now = new Date('2026-11-29T12:00:00.000Z');

    expect(getBackupReminderStatus(null, now)).toEqual({
      lastBackupAt: null,
      daysAgo: null,
      isOverdue: false,
      label: 'Last backup: Never',
    });

    expect(getBackupReminderStatus('2026-11-29T10:00:00.000Z', now)).toMatchObject({
      daysAgo: 0,
      isOverdue: false,
      label: 'Last backup: 0 days ago',
    });

    expect(getBackupReminderStatus('2026-11-28T10:00:00.000Z', now)).toMatchObject({
      daysAgo: 1,
      isOverdue: false,
      label: 'Last backup: 1 day ago',
    });

    const thirtyDaysMs = BACKUP_OVERDUE_DAYS * 24 * 60 * 60 * 1000;
    const exactBoundary = new Date(now.getTime() - thirtyDaysMs).toISOString();
    expect(getBackupReminderStatus(exactBoundary, now)).toMatchObject({
      daysAgo: 30,
      isOverdue: false,
      label: 'Last backup: 30 days ago',
    });

    const overdueIso = new Date(now.getTime() - (BACKUP_OVERDUE_DAYS + 1) * 24 * 60 * 60 * 1000).toISOString();
    expect(getBackupReminderStatus(overdueIso, now)).toMatchObject({
      daysAgo: 31,
      isOverdue: true,
      label: 'Last backup: 31 days ago',
    });
  });
});

describe('backupUtils safe overwrite import', () => {
  it('formats pre-import filenames as cadence-pre-import-YYYY-MM-DD-HHMM.json', () => {
    const dt = new Date(2026, 11, 1, 3, 7, 45);
    expect(buildPreImportBackupFilename(dt)).toBe('cadence-pre-import-2026-12-01-0307.json');
  });

  it('downloads a full pre-import backup before running overwrite import', async () => {
    const snapshot = createPopulatedSnapshot();
    const fixedNow = new Date(2026, 11, 1, 9, 45, 0);
    const callOrder: string[] = [];
    let downloadedContent = '';
    let downloadedFilename = '';

    const summary = await executeSafeBackupImport({
      overwriteDuplicates: true,
      now: () => fixedNow,
      getWorkspaceSnapshot: () => snapshot,
      downloadBackupFile: (serialized, filename) => {
        callOrder.push('download');
        downloadedContent = serialized;
        downloadedFilename = filename;
      },
      onBackupDownloaded: (_iso, filename) => {
        callOrder.push(`recorded:${filename}`);
      },
      onErrorToast: vi.fn(),
      runImport: async () => {
        callOrder.push('import');
        return {
          overwriteDuplicates: true,
          createdCount: 0,
          overwrittenCount: 1,
          keptExistingCount: 0,
          skippedInvalidCount: 0,
          collections: [],
        };
      },
    });

    expect(downloadedFilename).toBe('cadence-pre-import-2026-12-01-0945.json');
    expect(callOrder).toEqual([
      'download',
      'recorded:cadence-pre-import-2026-12-01-0945.json',
      'import',
    ]);
    expect(summary.overwrittenCount).toBe(1);

    const parsed = parseAndPreviewBackup(downloadedContent, createEmptySnapshot());
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.preview.totals.valid).toBeGreaterThan(15);
    }
  });

  it('stops before importing and shows error toast if pre-import backup download fails', async () => {
    const snapshot = createPopulatedSnapshot();
    const runImport = vi.fn();
    const onBackupDownloaded = vi.fn();
    const onErrorToast = vi.fn();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      await expect(
        executeSafeBackupImport({
          overwriteDuplicates: true,
          getWorkspaceSnapshot: () => snapshot,
          downloadBackupFile: () => {
            throw new Error('Blob download blocked');
          },
          onBackupDownloaded,
          onErrorToast,
          runImport,
        })
      ).rejects.toThrow("Couldn't generate the pre-import backup file");

      expect(runImport).not.toHaveBeenCalled();
      expect(onBackupDownloaded).not.toHaveBeenCalled();
      expect(onErrorToast).toHaveBeenCalledTimes(1);
      expect(onErrorToast.mock.calls[0][0]).toContain("Couldn't generate the pre-import backup file");
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('surfaces a recovery message naming the pre-import backup file when overwrite import fails midway', async () => {
    const snapshot = createPopulatedSnapshot();
    const fixedNow = new Date(2026, 11, 1, 14, 5, 0);
    const onErrorToast = vi.fn();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      await expect(
        executeSafeBackupImport({
          overwriteDuplicates: true,
          now: () => fixedNow,
          getWorkspaceSnapshot: () => snapshot,
          downloadBackupFile: vi.fn(),
          onErrorToast,
          runImport: async () => {
            throw new Error('Batch write interrupted');
          },
        })
      ).rejects.toThrow('cadence-pre-import-2026-12-01-1405.json');

      expect(onErrorToast).toHaveBeenCalledTimes(1);
      expect(onErrorToast.mock.calls[0][0]).toContain('The import did not finish');
      expect(onErrorToast.mock.calls[0][0]).toContain('cadence-pre-import-2026-12-01-1405.json');
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('keeps non-overwrite merge imports unchanged without downloading a pre-import backup', async () => {
    const downloadBackupFile = vi.fn();
    const onBackupDownloaded = vi.fn();
    const onErrorToast = vi.fn();
    const expectedSummary = {
      overwriteDuplicates: false,
      createdCount: 2,
      overwrittenCount: 0,
      keptExistingCount: 1,
      skippedInvalidCount: 0,
      collections: [],
    };

    const result = await executeSafeBackupImport({
      overwriteDuplicates: false,
      getWorkspaceSnapshot: createPopulatedSnapshot,
      downloadBackupFile,
      onBackupDownloaded,
      onErrorToast,
      runImport: async () => expectedSummary,
    });

    expect(result).toEqual(expectedSummary);
    expect(downloadBackupFile).not.toHaveBeenCalled();
    expect(onBackupDownloaded).not.toHaveBeenCalled();
    expect(onErrorToast).not.toHaveBeenCalled();

    const originalError = new Error('Merge network error');
    await expect(
      executeSafeBackupImport({
        overwriteDuplicates: false,
        getWorkspaceSnapshot: createPopulatedSnapshot,
        downloadBackupFile,
        onErrorToast,
        runImport: async () => {
          throw originalError;
        },
      })
    ).rejects.toBe(originalError);
    expect(onErrorToast).not.toHaveBeenCalled();
  });
});

describe('backupUtils v2 focusSettings & focusDailyGoal coverage + v1 compatibility', () => {
  it('round-trips focusSettings (always forcing activeSession: null) and focusDailyGoal', () => {
    const customFocusSettings = {
      ...DEFAULT_FOCUS_SETTINGS,
      pomodoroWorkMinutes: 45,
      pomodoroShortBreakMinutes: 10,
      pomodoroAutoStartNext: true,
      chimeVolume: 0.4,
      activeSession: {
        id: 'active-1',
        mode: 'pomodoro' as const,
        phase: 'work' as const,
        startTimestampMs: 1_764_583_200_000,
        targetDurationSeconds: 2700,
        intention: 'Sensitive active sprint',
      },
    };
    const snapshot: CadenceWorkspaceSnapshot = {
      ...createEmptySnapshot(),
      focusSettings: customFocusSettings,
      focusDailyGoal: 180,
    };

    const payload = buildWorkspaceBackupPayload(snapshot, new Date('2026-12-01T10:10:00.000Z'));
    expect(payload.schemaVersion).toBe(2);
    expect(payload.focusSettings).toEqual({
      ...customFocusSettings,
      activeSession: null,
    });
    expect(payload.focusDailyGoal).toBe(180);

    const existing = {
      ...createEmptySnapshot(),
      focusSettings: { ...DEFAULT_FOCUS_SETTINGS, activeSession: null },
      focusDailyGoal: DEFAULT_FOCUS_DAILY_GOAL,
    };
    const parsed = parseAndPreviewBackup(JSON.stringify(payload), existing, {
      focusSettings: false,
      focusDailyGoal: false,
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const fsPreview = parsed.preview.singletons.find((s) => s.key === 'focusSettings');
    const goalPreview = parsed.preview.singletons.find((s) => s.key === 'focusDailyGoal');
    expect(fsPreview).toMatchObject({ present: true, valid: true });
    expect(goalPreview).toMatchObject({ present: true, valid: true, value: 180 });

    const { nextWorkspace } = applyBackupMergeToWorkspace(existing, parsed.preview, false);
    expect(nextWorkspace.focusSettings).toEqual({
      ...customFocusSettings,
      activeSession: null,
    });
    expect(nextWorkspace.focusDailyGoal).toBe(180);
  });

  it('strips any activeSession inside imported focusSettings and rejects invalid daily goals', () => {
    const existing = createEmptySnapshot();
    const rawBackup = JSON.stringify({
      schemaVersion: 2,
      exportedAt: '2026-12-01T10:00:00.000Z',
      focusSettings: {
        ...DEFAULT_FOCUS_SETTINGS,
        pomodoroWorkMinutes: 35,
        pomodoroShortBreakMinutes: 7,
        chimeVolume: 0.85,
        activeSession: {
          id: 'injected-active',
          mode: 'custom',
          phase: 'work',
          startTimestampMs: 1_764_583_200_000,
          targetDurationSeconds: 1800,
          intention: 'Injected',
        },
      },
      focusDailyGoal: 9000, // out of bounds (15..600)
    });

    const parsed = parseAndPreviewBackup(rawBackup, existing);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const fsPreview = parsed.preview.singletons.find((s) => s.key === 'focusSettings');
    const goalPreview = parsed.preview.singletons.find((s) => s.key === 'focusDailyGoal');
    expect(fsPreview?.valid).toBe(true);
    expect((fsPreview?.value as { activeSession: unknown })?.activeSession).toBeNull();
    expect(goalPreview?.valid).toBe(false);
    expect(goalPreview?.reason).toContain('focusDailyGoal');
  });

  it('imports older schemaVersion 1 backups without focusSettings or focusDailyGoal cleanly', () => {
    const customExistingFocus = {
      ...DEFAULT_FOCUS_SETTINGS,
      pomodoroWorkMinutes: 50,
      pomodoroShortBreakMinutes: 10,
      pomodoroAutoStartNext: true,
      activeSession: null,
    };
    const existing: CadenceWorkspaceSnapshot = {
      ...createEmptySnapshot(),
      focusSettings: customExistingFocus,
      focusDailyGoal: 210,
    };

    const legacyV1Backup = JSON.stringify({
      schemaVersion: 1,
      exportedAt: '2026-11-01T08:00:00.000Z',
      tasks: [
        {
          id: 'legacy-task-1',
          title: 'Imported from v1',
          priority: TaskPriority.Medium,
          completed: false,
          createdAt: '2026-11-01T08:00:00.000Z',
        },
      ],
    });

    const parsed = parseAndPreviewBackup(legacyV1Backup, existing);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const fsPreview = parsed.preview.singletons.find((s) => s.key === 'focusSettings');
    const goalPreview = parsed.preview.singletons.find((s) => s.key === 'focusDailyGoal');
    expect(fsPreview?.present).toBe(false);
    expect(goalPreview?.present).toBe(false);

    const { nextWorkspace, summary } = applyBackupMergeToWorkspace(existing, parsed.preview, true);
    expect(summary.createdCount).toBe(1);
    expect(nextWorkspace.tasks.some((t) => t.id === 'legacy-task-1')).toBe(true);
    expect(nextWorkspace.focusSettings).toEqual(existing.focusSettings);
    expect(nextWorkspace.focusDailyGoal).toBe(210);
  });
});

describe('backupUtils safe workspace reset and local reset helper', () => {
  it('formats pre-reset filenames as cadence-pre-reset-YYYY-MM-DD-HHMM.json', () => {
    const dt = new Date(2026, 11, 2, 5, 9, 30);
    expect(buildPreResetBackupFilename(dt)).toBe('cadence-pre-reset-2026-12-02-0509.json');
  });

  it('downloads full backup before resetting, aborts if backup fails, and supports retry without re-downloading', async () => {
    const snapshot = createPopulatedSnapshot();
    const fixedNow = new Date(2026, 11, 2, 8, 15, 0);
    const callOrder: string[] = [];
    let downloadedName = '';
    let downloadedJson = '';

    const okResult = await executeSafeWorkspaceReset({
      now: () => fixedNow,
      getWorkspaceSnapshot: () => snapshot,
      downloadBackupFile: (serialized, filename) => {
        callOrder.push('download');
        downloadedJson = serialized;
        downloadedName = filename;
      },
      onBackupDownloaded: (_iso, filename) => callOrder.push(`recorded:${filename}`),
      runReset: async () => {
        callOrder.push('reset');
      },
    });

    expect(okResult.backupFilename).toBe('cadence-pre-reset-2026-12-02-0815.json');
    expect(downloadedName).toBe('cadence-pre-reset-2026-12-02-0815.json');
    expect(callOrder).toEqual([
      'download',
      'recorded:cadence-pre-reset-2026-12-02-0815.json',
      'reset',
    ]);
    expect(parseAndPreviewBackup(downloadedJson, createEmptySnapshot()).ok).toBe(true);

    // Failure during backup stops reset
    const runResetFailBackup = vi.fn();
    const onErrorToast = vi.fn();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(
        executeSafeWorkspaceReset({
          getWorkspaceSnapshot: () => snapshot,
          downloadBackupFile: () => {
            throw new Error('Download blocked');
          },
          onErrorToast,
          runReset: runResetFailBackup,
        })
      ).rejects.toThrow("Couldn't generate the pre-reset backup file");
      expect(runResetFailBackup).not.toHaveBeenCalled();

      // Partial reset failure surfaces exact recovery message and retry can skip re-download
      await expect(
        executeSafeWorkspaceReset({
          now: () => fixedNow,
          getWorkspaceSnapshot: () => snapshot,
          downloadBackupFile: vi.fn(),
          onErrorToast,
          runReset: async () => {
            throw new Error('Network interrupted');
          },
        })
      ).rejects.toThrow('Reset did not finish. Your backup was downloaded. Try again.');

      const downloadOnRetry = vi.fn();
      const retryRes = await executeSafeWorkspaceReset({
        getWorkspaceSnapshot: () => snapshot,
        downloadBackupFile: downloadOnRetry,
        skipBackupDownload: true,
        existingBackupFilename: 'cadence-pre-reset-2026-12-02-0815.json',
        runReset: async () => {},
      });
      expect(downloadOnRetry).not.toHaveBeenCalled();
      expect(retryRes.backupFilename).toBe('cadence-pre-reset-2026-12-02-0815.json');
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('resets all signed-out localStorage workspace keys while preserving app settings and avoiding local import prompt', () => {
    const store = new Map<string, string>([
      ['cadence_settings', JSON.stringify({ ...DEFAULT_APP_SETTINGS, theme: 'rose' })],
      ['cadence_tasks', JSON.stringify([{ id: 'user-task', title: 'Custom' }])],
      ['cadence_habits', JSON.stringify([{ id: 'user-habit' }])],
      ['cadence_focus_sessions', JSON.stringify([{ id: 'user-focus' }])],
      ['cadence_focus_settings', JSON.stringify({ workDuration: 55, breakDuration: 15, soundEnabled: false, activeSession: null })],
      ['cadence_focus_daily_goal', '240'],
      ['cadence_chapters', JSON.stringify([{ id: 'chap-custom' }])],
      ['cadence_life_chapter', JSON.stringify({ id: 'legacy' })],
      ['cadence_life_profile', JSON.stringify({ birthDate: '1995-05-05', lifeExpectancy: 90 })],
      ['cadence_mood_ratings', JSON.stringify([{ id: '2026-12-01', dateKey: '2026-12-01', rating: 5 }])],
      ['cadence_area_settings', JSON.stringify({ studyWeeklyGoalHours: 20, categoryAreaMap: {}, journalOpenedDates: [] })],
      ['cadence_countdowns', JSON.stringify([{ id: 'cd-1' }])],
      ['cadence_body_logs', JSON.stringify([{ id: '2026-12-01', dateKey: '2026-12-01', source: 'manual', steps: 5000 }])],
      ['cadence_body_settings', JSON.stringify({ dailyStepsGoal: 12000 })],
      ['cadence_journal_docs', JSON.stringify([{ id: '2026', year: 2026, docId: 'abc' }])],
      ['cadence_journal_stats', JSON.stringify([{ id: '2026-12-01', dateKey: '2026-12-01', year: 2026, words: 100, letters: 400, characters: 500, paragraphs: 2 }])],
      ['cadence_yearly_themes', JSON.stringify([{ id: '2026', year: 2026, phrase: 'Bold', description: '', color: 'amber' }])],
      ['cadence_vision_goals', JSON.stringify([{ id: 'vg-1', title: 'Run marathon' }])],
      ['cadence_money_settings', JSON.stringify({ ...DEFAULT_MONEY_SETTINGS, currencySymbol: '€' })],
      ['cadence_money_transactions', JSON.stringify([{ id: 'tx-1' }])],
      ['cadence_money_savings_goals', JSON.stringify([{ id: 'g-1' }])],
      ['cadence_money_savings_entries', JSON.stringify([{ id: 'e-1' }])],
      ['cadence_money_dues', JSON.stringify([{ id: 'd-1' }])],
      ['cadence_money_wishlist', JSON.stringify([{ id: 'w-1' }])],
      ['cadence_planner_blocks', JSON.stringify([{ id: 'pb-1' }])],
      ['cadence_planner_templates', JSON.stringify([{ id: 'pt-1' }])],
      ['cadence_reminder_records', JSON.stringify([{ triggerKey: 'r-1' }])],
      ['cadence_fired_reminders', JSON.stringify({ 'r-1': 123 })],
    ]);

    const fakeStorage = {
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };

    const freshChapter = {
      id: 'drop_year',
      name: DEFAULT_LIFE_CHAPTER.name,
      theme: DEFAULT_LIFE_CHAPTER.theme,
      startDate: DEFAULT_LIFE_CHAPTER.startDate,
      endDate: DEFAULT_LIFE_CHAPTER.endDate,
      color: DEFAULT_CHAPTER_COLOR,
      goals: [...DEFAULT_LIFE_CHAPTER.goals],
    };

    resetLocalWorkspaceStorage(fakeStorage, {
      tasks: INITIAL_TASKS,
      habits: INITIAL_HABITS,
      focusSessions: INITIAL_FOCUS_SESSIONS,
      focusSettings: DEFAULT_FOCUS_SETTINGS,
      focusDailyGoal: DEFAULT_FOCUS_DAILY_GOAL,
      chapters: [freshChapter],
      lifeProfile: DEFAULT_LIFE_PROFILE,
      areaSettings: DEFAULT_AREA_SETTINGS,
      bodySettings: DEFAULT_BODY_SETTINGS,
      moneySettings: DEFAULT_MONEY_SETTINGS,
    });

    // App settings stayed intact!
    expect(JSON.parse(store.get('cadence_settings')!).theme).toBe('rose');
    // Legacy & reminder keys removed / cleared
    expect(store.has('cadence_life_chapter')).toBe(false);
    expect(store.has('cadence_fired_reminders')).toBe(false);
    expect(store.get('cadence_chapters_migrated')).toBe('1');
    expect(JSON.parse(store.get('cadence_reminder_records')!)).toEqual([]);
    // Focus settings & daily goal reset cleanly
    expect(JSON.parse(store.get('cadence_focus_settings')!)).toEqual(DEFAULT_FOCUS_SETTINGS);
    expect(JSON.parse(store.get('cadence_focus_daily_goal')!)).toBe(DEFAULT_FOCUS_DAILY_GOAL);
    // All collections reset to fresh starter/empty defaults
    expect(JSON.parse(store.get('cadence_tasks')!)).toEqual(INITIAL_TASKS);
    expect(JSON.parse(store.get('cadence_planner_blocks')!)).toEqual([]);
    expect(JSON.parse(store.get('cadence_planner_templates')!)).toEqual([]);
    expect(JSON.parse(store.get('cadence_mood_ratings')!)).toEqual([]);
    expect(JSON.parse(store.get('cadence_body_logs')!)).toEqual([]);
    expect(JSON.parse(store.get('cadence_money_transactions')!)).toEqual([]);
    expect(JSON.parse(store.get('cadence_money_wishlist')!)).toEqual([]);

    // Verify detectLocalUserDataForImport will not offer deleted data after reset
    const postResetDetection = detectLocalUserDataForImport({
      localSnapshot: {
        settings: DEFAULT_APP_SETTINGS,
        focusSettings: DEFAULT_FOCUS_SETTINGS,
        focusDailyGoal: DEFAULT_FOCUS_DAILY_GOAL,
        lifeProfile: DEFAULT_LIFE_PROFILE,
        areaSettings: DEFAULT_AREA_SETTINGS,
        bodySettings: DEFAULT_BODY_SETTINGS,
        moneySettings: DEFAULT_MONEY_SETTINGS,
        tasks: INITIAL_TASKS,
        habits: INITIAL_HABITS,
        focusSessions: INITIAL_FOCUS_SESSIONS,
        moodRatings: [],
        chapters: [freshChapter],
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
      },
    });
    expect(postResetDetection.hasData).toBe(false);
  });
});


