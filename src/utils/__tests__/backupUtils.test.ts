import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_AREA_SETTINGS,
  DEFAULT_BODY_SETTINGS,
  DEFAULT_LIFE_PROFILE,
  DEFAULT_MONEY_SETTINGS,
  TaskPriority,
} from '../../types/dashboard';
import {
  applyBackupMergeToWorkspace,
  BACKUP_OVERDUE_DAYS,
  BACKUP_SCHEMA_VERSION,
  buildBackupFilename,
  buildWorkspaceBackupPayload,
  CadenceWorkspaceSnapshot,
  getBackupReminderStatus,
  MAX_BACKUP_FILE_BYTES,
  MAX_BACKUP_RECORDS_PER_COLLECTION,
  parseAndPreviewBackup,
  serializeWorkspaceBackup,
} from '../backupUtils';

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
    scratchpad: '',
    tasks: [],
    habits: [],
    focusSessions: [],
    schedule: [],
    notes: [],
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
    scratchpad: 'Weekly intentions',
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
    schedule: [
      {
        id: 'sched-1',
        title: 'Architecture sync',
        startTime: '10:00',
        endTime: '11:00',
        category: 'Work',
      },
    ],
    notes: [
      {
        id: 'note-1',
        title: 'Reading notes',
        category: 'Personal',
        content: 'Key takeaways',
        updatedAt: '2026-11-28T12:00:00.000Z',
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
      'lifeProfile',
      'areaSettings',
      'bodySettings',
      'moneySettings',
      'scratchpad',
      'tasks',
      'habits',
      'focusSessions',
      'schedule',
      'notes',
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
      scratchpad: false,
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
