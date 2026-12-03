import { describe, expect, it, vi } from 'vitest';
import {
  addMonthsClamped,
  buildNextRecurrenceTask,
  buildRecurringTaskChildId,
  completeTaskWithRecurrence,
  computeAutoPriorityEscalations,
  computeCategoryDeletion,
  estimateTaskDuration,
  findSimilarOpenTasks,
  migrateTask,
  migrateTasks,
  parseDateKeyLocal,
  performTaskToggle,
  sanitizeDurationMinutes,
  sortTasksSmart,
  undoAutoPriorityEscalation,
  validateAndMigrateFocusSessions,
  validateAndMigrateHabits,
  validateAndMigrateSettings,
} from '../taskUtils';
import { executeCloudWrite } from '../cloudWrite';
import {
  CategoryItem,
  DashboardView,
  DEFAULT_APP_SETTINGS,
  TaskItem,
  TaskPriority,
} from '../../types/dashboard';

function makeTask(overrides: Partial<TaskItem> & { id: string }): TaskItem {
  return {
    title: 'Sample Task',
    priority: TaskPriority.None,
    prioritySource: 'user',
    completed: false,
    repeat: 'none',
    pinned: false,
    createdAt: '2026-05-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('taskUtils — dates, durations, sorting & ties', () => {
  it('rejects invalid rollover calendar dates like Feb 31 and accepts valid leap dates', () => {
    expect(parseDateKeyLocal('2026-02-31')).toBeNull();
    expect(parseDateKeyLocal('2026-04-31')).toBeNull();
    expect(parseDateKeyLocal('2025-02-29')).toBeNull();
    expect(parseDateKeyLocal('2024-02-29')).not.toBeNull();
    expect(parseDateKeyLocal('not-a-date')).toBeNull();
  });

  it('sanitizes zero, negative, NaN, and huge task durations safely', () => {
    expect(sanitizeDurationMinutes(0)).toBeUndefined();
    expect(sanitizeDurationMinutes(-15)).toBeUndefined();
    expect(sanitizeDurationMinutes(Number.NaN)).toBeUndefined();
    expect(sanitizeDurationMinutes(Number.POSITIVE_INFINITY)).toBeUndefined();
    expect(sanitizeDurationMinutes(1.4)).toBe(1);
    expect(sanitizeDurationMinutes(99999)).toBe(1440);
  });

  it('orders overdue tasks ahead of due-today and undated tasks', () => {
    const today = '2026-05-15';
    const tasks: TaskItem[] = [
      makeTask({ id: 'no-date', title: 'Backlog', priority: TaskPriority.High }),
      makeTask({ id: 'future', title: 'Next week', dueDate: '2026-05-25', priority: TaskPriority.High }),
      makeTask({ id: 'today', title: 'Due today', dueDate: today, priority: TaskPriority.Medium }),
      makeTask({ id: 'overdue', title: 'Overdue item', dueDate: '2026-05-10', priority: TaskPriority.Medium }),
    ];

    const sorted = sortTasksSmart(tasks, 'balanced', 5, today);
    expect(sorted.map((t) => t.id)).toEqual(['overdue', 'today', 'future', 'no-date']);
  });

  it('keeps deterministic stable ordering on exact score/date/duration ties', () => {
    const tasks: TaskItem[] = [
      makeTask({ id: 't1', title: 'First', createdAt: '2026-05-01T09:00:00.000Z' }),
      makeTask({ id: 't2', title: 'Second', createdAt: '2026-05-01T09:00:00.000Z' }),
      makeTask({ id: 't3', title: 'Third', createdAt: '2026-05-01T09:00:00.000Z' }),
    ];

    const sorted = sortTasksSmart(tasks, 'balanced', 5, '2026-05-15');
    expect(sorted.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
  });
});

describe('taskUtils — repeating task edge cases', () => {
  it('completing a repeating task twice quickly creates only ONE next occurrence', () => {
    const initial: TaskItem[] = [
      makeTask({
        id: 'rep-1',
        title: 'Daily standup',
        dueDate: '2026-05-15',
        repeat: 'daily',
      }),
    ];

    let counter = 0;
    const makeId = () => `rep-child-${++counter}`;

    const first = completeTaskWithRecurrence(initial, 'rep-1', makeId, {
      targetCompleted: true,
      todayKey: '2026-05-15',
      nowIso: '2026-05-15T12:00:00.000Z',
    });

    expect(first.nextOccurrence?.id).toBe('rep-child-1');
    expect(first.nextOccurrence?.dueDate).toBe('2026-05-16');
    expect(first.tasks).toHaveLength(2);

    // Immediate second completion click on the same task
    const second = completeTaskWithRecurrence(first.tasks, 'rep-1', makeId, {
      targetCompleted: true,
      todayKey: '2026-05-15',
      nowIso: '2026-05-15T12:00:00.100Z',
    });

    expect(second.nextOccurrence).toBeNull();
    expect(second.tasks).toHaveLength(2);

    // Even if uncompleted and re-completed while active child still exists, skips creating duplicate
    const uncompleted = completeTaskWithRecurrence(second.tasks, 'rep-1', makeId, {
      targetCompleted: false,
      todayKey: '2026-05-15',
    });
    const recompleted = completeTaskWithRecurrence(uncompleted.tasks, 'rep-1', makeId, {
      targetCompleted: true,
      todayKey: '2026-05-15',
    });
    expect(recompleted.nextOccurrence).toBeNull();
    expect(recompleted.tasks).toHaveLength(2);
  });

  it('clamps monthly repeats on the 31st cleanly across short months & leap years', () => {
    expect(addMonthsClamped('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsClamped('2024-01-31', 1)).toBe('2024-02-29'); // leap year
    expect(addMonthsClamped('2026-03-31', 1)).toBe('2026-04-30');

    const jan31Task = makeTask({
      id: 'bill-31',
      title: 'Month-end close',
      dueDate: '2026-01-31',
      repeat: 'monthly',
    });
    const nextFeb = buildNextRecurrenceTask(jan31Task, 'bill-feb', '2026-01-31');
    expect(nextFeb?.dueDate).toBe('2026-02-28');

    const mar31Task = makeTask({
      id: 'bill-mar',
      title: 'Month-end close',
      dueDate: '2026-03-31',
      repeat: 'monthly',
    });
    const nextApr = buildNextRecurrenceTask(mar31Task, 'bill-apr', '2026-03-31');
    expect(nextApr?.dueDate).toBe('2026-04-30');
  });

  it('derives deterministic Firestore-valid child IDs (<= 128 chars, [a-zA-Z0-9_-] only) from parent ID and next due date', () => {
    const idA = buildRecurringTaskChildId('task_1700_abc', '2026-12-02');
    const idB = buildRecurringTaskChildId('task_1700_abc', '2026-12-02');
    const idNextDay = buildRecurringTaskChildId('task_1700_abc', '2026-12-03');

    expect(idA).toBe(idB);
    expect(idA).toBe('task_1700_abc_2026-12-02');
    expect(idNextDay).not.toBe(idA);
    expect(idA).toMatch(/^[a-zA-Z0-9_-]{1,128}$/);

    const veryLongParent = 'p'.repeat(126);
    const longChildId = buildRecurringTaskChildId(veryLongParent, '2026-12-02');
    expect(longChildId.length).toBeLessThanOrEqual(128);
    expect(longChildId).toMatch(/^[a-zA-Z0-9_-]{1,128}$/);
    expect(longChildId.endsWith('_2026-12-02')).toBe(true);
    expect(longChildId).toBe(buildRecurringTaskChildId(veryLongParent, '2026-12-02'));
  });

  it('does not create another occurrence when completing a parent that already has recurrenceChildId even if child was removed', () => {
    const tasks: TaskItem[] = [
      makeTask({
        id: 'rep-with-ref',
        title: 'Daily review',
        dueDate: '2026-12-01',
        repeat: 'daily',
        completed: false,
        recurrenceChildId: 'rep-with-ref_2026-12-02',
      }),
    ];

    const res = completeTaskWithRecurrence(tasks, 'rep-with-ref', buildRecurringTaskChildId, {
      todayKey: '2026-12-01',
      nowIso: '2026-12-01T10:00:00.000Z',
    });

    expect(res.nextOccurrence).toBeNull();
    expect(res.updatedTask?.completed).toBe(true);
    expect(res.updatedTask?.recurrenceChildId).toBe('rep-with-ref_2026-12-02');
    expect(res.tasks).toHaveLength(1);
  });
});

describe('performTaskToggle — signed-in atomic batch vs signed-out localStorage', () => {
  it('normal completion (signed-in) runs a single atomic batch with deterministic child ID', async () => {
    const task = makeTask({
      id: 'task_daily_1',
      title: 'Take vitamins',
      dueDate: '2026-12-01',
      repeat: 'daily',
      completed: false,
    });
    const completeInCloudBatch = vi.fn().mockResolvedValue(undefined);
    const updateInCloud = vi.fn().mockResolvedValue(undefined);
    const onErrorToast = vi.fn();
    const setLocalTasks = vi.fn();

    const promise = performTaskToggle({
      taskId: 'task_daily_1',
      uid: 'user-1',
      tasks: [task],
      completeInCloudBatch,
      updateInCloud,
      runCloudWrite: (op, label) =>
        executeCloudWrite(op, { itemLabel: label, onErrorToast }),
      setLocalTasks,
      todayKey: '2026-12-01',
      nowIso: '2026-12-01T09:00:00.000Z',
    });

    expect(promise).not.toBeNull();
    const ok = await promise!;
    expect(ok).toBe(true);
    expect(completeInCloudBatch).toHaveBeenCalledTimes(1);
    expect(updateInCloud).not.toHaveBeenCalled();
    expect(setLocalTasks).not.toHaveBeenCalled();
    expect(onErrorToast).not.toHaveBeenCalled();

    const [uidArg, parentIdArg, parentPatchArg, nextOccArg] = completeInCloudBatch.mock.calls[0];
    expect(uidArg).toBe('user-1');
    expect(parentIdArg).toBe('task_daily_1');
    expect(parentPatchArg).toEqual({
      completed: true,
      recurrenceChildId: 'task_daily_1_2026-12-02',
    });
    expect(nextOccArg.id).toBe('task_daily_1_2026-12-02');
    expect(nextOccArg.dueDate).toBe('2026-12-02');
    expect(nextOccArg.completed).toBe(false);
  });

  it('completing twice (completed -> uncompleted -> completed) never creates a second occurrence in cloud mode', async () => {
    const initial = makeTask({
      id: 'task_weekly_1',
      title: 'Weekly sync',
      dueDate: '2026-12-01',
      repeat: 'weekly',
      completed: false,
    });

    const completeInCloudBatch = vi.fn().mockResolvedValue(undefined);
    const updateInCloud = vi.fn().mockResolvedValue(undefined);
    const onErrorToast = vi.fn();
    const setLocalTasks = vi.fn();

    // 1. First completion -> creates batch
    await performTaskToggle({
      taskId: 'task_weekly_1',
      uid: 'user-1',
      tasks: [initial],
      completeInCloudBatch,
      updateInCloud,
      runCloudWrite: (op, label) =>
        executeCloudWrite(op, { itemLabel: label, onErrorToast }),
      setLocalTasks,
      todayKey: '2026-12-01',
    });
    expect(completeInCloudBatch).toHaveBeenCalledTimes(1);

    const childCreated = completeInCloudBatch.mock.calls[0][3] as TaskItem;
    const completedParent: TaskItem = {
      ...initial,
      completed: true,
      recurrenceChildId: childCreated.id,
    };

    // 2. Un-complete parent (keeps recurrenceChildId) -> update only
    await performTaskToggle({
      taskId: 'task_weekly_1',
      uid: 'user-1',
      tasks: [childCreated, completedParent],
      completeInCloudBatch,
      updateInCloud,
      runCloudWrite: (op, label) =>
        executeCloudWrite(op, { itemLabel: label, onErrorToast }),
      setLocalTasks,
      todayKey: '2026-12-01',
    });
    expect(updateInCloud).toHaveBeenCalledWith('user-1', 'task_weekly_1', { completed: false });
    expect(completeInCloudBatch).toHaveBeenCalledTimes(1);

    // 3. Re-complete parent -> update only, NO duplicate child created
    const uncompletedParent: TaskItem = { ...completedParent, completed: false };
    await performTaskToggle({
      taskId: 'task_weekly_1',
      uid: 'user-1',
      tasks: [childCreated, uncompletedParent],
      completeInCloudBatch,
      updateInCloud,
      runCloudWrite: (op, label) =>
        executeCloudWrite(op, { itemLabel: label, onErrorToast }),
      setLocalTasks,
      todayKey: '2026-12-01',
    });
    expect(updateInCloud).toHaveBeenLastCalledWith('user-1', 'task_weekly_1', { completed: true });
    expect(completeInCloudBatch).toHaveBeenCalledTimes(1);
    expect(onErrorToast).not.toHaveBeenCalled();
  });

  it('failed batch surfaces error toast through runCloudWrite and leaves no partial writes', async () => {
    const task = makeTask({
      id: 'task_fail_1',
      title: 'Pay rent',
      dueDate: '2026-12-01',
      repeat: 'monthly',
      completed: false,
    });

    const completeInCloudBatch = vi
      .fn()
      .mockRejectedValue(new Error('Batch rejected by security rules'));
    const updateInCloud = vi.fn();
    const onErrorToast = vi.fn();
    const logError = vi.fn();
    const setLocalTasks = vi.fn();

    const ok = await performTaskToggle({
      taskId: 'task_fail_1',
      uid: 'user-1',
      tasks: [task],
      completeInCloudBatch,
      updateInCloud,
      runCloudWrite: (op, label) =>
        executeCloudWrite(op, { itemLabel: label, onErrorToast, logError }),
      setLocalTasks,
      todayKey: '2026-12-01',
    });

    expect(ok).toBe(false);
    expect(completeInCloudBatch).toHaveBeenCalledTimes(1);
    expect(updateInCloud).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledTimes(1);
    expect(onErrorToast).toHaveBeenCalledWith(
      "Couldn't save that task change. It may not be synced.",
      'cloud-write-error:task'
    );
  });

  it('signed-out path creates deterministic next occurrence once and prevents duplicates when toggled again', () => {
    let localTasks: TaskItem[] = [
      makeTask({
        id: 'local_rep_1',
        title: 'Water plants',
        dueDate: '2026-12-01',
        repeat: 'daily',
        completed: false,
      }),
    ];

    const completeInCloudBatch = vi.fn();
    const updateInCloud = vi.fn();
    const runCloudWrite = vi.fn();
    const setLocalTasks = (updater: (prev: TaskItem[]) => TaskItem[]) => {
      localTasks = updater(localTasks);
    };

    // 1. First completion in signed-out mode
    const res1 = performTaskToggle({
      taskId: 'local_rep_1',
      uid: null,
      tasks: localTasks,
      completeInCloudBatch,
      updateInCloud,
      runCloudWrite,
      setLocalTasks,
      todayKey: '2026-12-01',
    });
    expect(res1).toBeNull();
    expect(completeInCloudBatch).not.toHaveBeenCalled();
    expect(updateInCloud).not.toHaveBeenCalled();
    expect(runCloudWrite).not.toHaveBeenCalled();
    expect(localTasks).toHaveLength(2);
    expect(localTasks[0].id).toBe('local_rep_1_2026-12-02');
    expect(localTasks[0].completed).toBe(false);
    expect(localTasks[1].completed).toBe(true);
    expect(localTasks[1].recurrenceChildId).toBe('local_rep_1_2026-12-02');

    // 2. Un-complete and re-complete -> still only 2 tasks, no duplicate occurrence
    performTaskToggle({
      taskId: 'local_rep_1',
      uid: null,
      tasks: localTasks,
      completeInCloudBatch,
      updateInCloud,
      runCloudWrite,
      setLocalTasks,
      todayKey: '2026-12-01',
    });
    performTaskToggle({
      taskId: 'local_rep_1',
      uid: null,
      tasks: localTasks,
      completeInCloudBatch,
      updateInCloud,
      runCloudWrite,
      setLocalTasks,
      todayKey: '2026-12-01',
    });

    expect(localTasks).toHaveLength(2);
    expect(localTasks.filter((t) => t.id === 'local_rep_1_2026-12-02')).toHaveLength(1);
  });
});

describe('taskUtils — categories, duration estimation, auto-priority & duplicates', () => {
  it('reassigns tasks and default category when deleting a category, and blocks deleting last category', () => {
    const categories: CategoryItem[] = [
      { id: 'c1', name: 'Work', icon: 'Briefcase', color: '#2563eb' },
      { id: 'c2', name: 'Errands', icon: 'ShoppingBag', color: '#059669' },
    ];
    const tasks: TaskItem[] = [
      makeTask({ id: 't1', title: 'Buy coffee', category: 'Errands' }),
      makeTask({ id: 't2', title: 'Write spec', category: 'Work' }),
    ];

    const res = computeCategoryDeletion(categories, tasks, 'Errands', 'c2', 'Work');
    expect(res.deleted).toBe(true);
    expect(res.categories).toHaveLength(1);
    expect(res.defaultTaskCategory).toBe('Work');
    expect(res.tasks.every((t) => t.category === 'Work')).toBe(true);

    // Attempt to delete the last remaining category
    const blocked = computeCategoryDeletion(
      res.categories,
      res.tasks,
      res.defaultTaskCategory,
      'c1'
    );
    expect(blocked.deleted).toBe(false);
    expect(blocked.categories).toHaveLength(1);
  });

  it('estimates duration from category median when >= 3 completed samples exist, otherwise falls back', () => {
    const tasks: TaskItem[] = [
      makeTask({ id: 'd1', category: 'Work', completed: true, durationMinutes: 15 }),
      makeTask({ id: 'd2', category: 'Work', completed: true, durationMinutes: 30 }),
      makeTask({ id: 'd3', category: 'Work', completed: true, durationMinutes: 90 }),
      makeTask({ id: 'open-work', category: 'Work', completed: false }),
      makeTask({ id: 'd4', category: 'Health', completed: true, durationMinutes: 45 }),
      makeTask({ id: 'open-health', category: 'Health', completed: false }),
    ];

    const workEst = estimateTaskDuration(tasks[3], tasks, 20);
    expect(workEst.source).toBe('category-median');
    expect(workEst.minutes).toBe(30);
    expect(workEst.sampleCount).toBe(3);

    const healthEst = estimateTaskDuration(tasks[5], tasks, 20);
    expect(healthEst.source).toBe('default');
    expect(healthEst.minutes).toBe(20);
    expect(healthEst.sampleCount).toBe(1);
  });

  it('auto-raises approaching deadlines, skips pinned tasks, never lowers, and supports Undo lock', () => {
    const today = '2026-05-15';
    const tasks: TaskItem[] = [
      makeTask({
        id: 'urgent-none',
        priority: TaskPriority.None,
        deadlineDate: '2026-05-16', // 1 day -> High
      }),
      makeTask({
        id: 'soon-low',
        priority: TaskPriority.Low,
        deadlineDate: '2026-05-18', // 3 days -> Medium
      }),
      makeTask({
        id: 'already-high',
        priority: TaskPriority.High,
        deadlineDate: '2026-05-18', // stays High (never lowers)
      }),
      makeTask({
        id: 'pinned-none',
        priority: TaskPriority.None,
        pinned: true,
        deadlineDate: '2026-05-15', // skipped because pinned
      }),
    ];

    const settings = {
      autoRaisePriorityEnabled: true,
      autoRaiseHighDays: 1,
      autoRaiseMediumDays: 3,
    };

    const { tasks: escalated, changes } = computeAutoPriorityEscalations(tasks, settings, today);
    expect(changes).toHaveLength(2);
    expect(escalated[0].priority).toBe(TaskPriority.High);
    expect(escalated[0].prioritySource).toBe('auto');
    expect(escalated[0].priorityAutoPrev).toBe(TaskPriority.None);

    expect(escalated[1].priority).toBe(TaskPriority.Medium);
    expect(escalated[2].priority).toBe(TaskPriority.High);
    expect(escalated[3].priority).toBe(TaskPriority.None);

    // Undo restores prior priority and locks against further auto-escalation
    const undoPatch = undoAutoPriorityEscalation(escalated[0]);
    const afterUndo = escalated.map((t, idx) => (idx === 0 ? { ...t, ...undoPatch } : t));
    expect(afterUndo[0].priority).toBe(TaskPriority.None);
    expect(afterUndo[0].prioritySource).toBe('user');
    expect(afterUndo[0].priorityAutoLocked).toBe(true);

    const secondPass = computeAutoPriorityEscalations(afterUndo, settings, today);
    expect(secondPass.changes).toHaveLength(0);
  });

  it('detects duplicate open task titles without matching completed tasks', () => {
    const existing: TaskItem[] = [
      makeTask({ id: 't1', title: 'Prepare quarterly product roadmap', completed: false }),
      makeTask({ id: 't2', title: 'Submit expense report', completed: true }),
    ];

    expect(findSimilarOpenTasks('prepare quarterly product roadmap', existing).map((t) => t.id)).toEqual([
      't1',
    ]);
    expect(findSimilarOpenTasks('Submit expense report', existing)).toHaveLength(0);
  });
});

describe('taskUtils — corrupted and legacy stored data recovery', () => {
  it('safely migrates tasks with missing fields, legacy ai markers, invalid dates/times, and out-of-range durations', () => {
    const migrated = migrateTask({
      title: '   ',
      priority: 'ai-high', // unknown string
      prioritySource: 'ai',
      dueDate: '2026-02-30', // invalid rollover date
      dueTime: '27:99', // invalid time
      durationMinutes: 999999,
      notes: 'Legacy note body',
      repeat: 'every-hour', // invalid repeat
      subtasks: [{ title: '' }, { title: 'Valid step', completed: 'yes' }],
    });

    expect(migrated.title).toBe('Untitled Task');
    expect(migrated.priority).toBe(TaskPriority.None);
    expect(migrated.prioritySource).toBe('user');
    expect(migrated.dueDate).toBeUndefined();
    expect(migrated.dueTime).toBeUndefined();
    expect(migrated.durationMinutes).toBe(1440);
    expect(migrated.details).toBe('Legacy note body');
    expect(migrated.repeat).toBe('none');
    expect(migrated.subtasks).toHaveLength(1);
    expect(migrated.subtasks?.[0].title).toBe('Valid step');

    // Non-array or garbage entries in tasks array are discarded without throwing
    expect(migrateTasks('corrupted-string')).toEqual([]);
    expect(migrateTasks([null, 42, { id: 'ok', title: 'Valid' }])).toHaveLength(1);
  });

  it('validates and recovers corrupted settings and workspace collections', () => {
    const safeSettings = validateAndMigrateSettings({
      style: 'editorial-atelier', // removed legacy alias -> classic
      colorMode: 'neon', // invalid
      defaultReminderOffset: '999', // invalid
      morningReminderTime: '99:00', // invalid
      autoRaiseHighDays: 5,
      autoRaiseMediumDays: 2, // less than highDays -> clamped >= highDays
      defaultDurationEstimateMinutes: -10,
      categories: 'corrupt',
    });

    expect(safeSettings.style).toBe('classic');
    expect(validateAndMigrateSettings({ style: 'classic' }).style).toBe('classic');
    expect(validateAndMigrateSettings({ style: 'celestial' }).style).toBe('celestial');
    expect(validateAndMigrateSettings({ style: 'doodle' }).style).toBe('doodle');
    expect(validateAndMigrateSettings({ style: 'editorial-style' }).style).toBe('editorial-style');
    expect(validateAndMigrateSettings({ style: 'brutalism' }).style).toBe('brutalism');
    expect(validateAndMigrateSettings({ style: 'motion-3d' }).style).toBe('motion-3d');
    // Removed styles silently fall back to classic
    expect(validateAndMigrateSettings({ style: 'editorial' }).style).toBe('classic');
    expect(validateAndMigrateSettings({ style: 'aurora' }).style).toBe('classic');
    expect(validateAndMigrateSettings({ style: 'aurora-glass' }).style).toBe('classic');
    expect(validateAndMigrateSettings({ style: 'minimalism' }).style).toBe('classic');
    expect(validateAndMigrateSettings({ style: 'bento' }).style).toBe('classic');
    expect(validateAndMigrateSettings({ style: 'swiss' }).style).toBe('classic');
    expect(validateAndMigrateSettings({ style: 'retro' }).style).toBe('classic');
    expect(safeSettings.colorMode).toBe(DEFAULT_APP_SETTINGS.colorMode);
    expect(safeSettings.defaultReminderOffset).toBe('30');
    expect(safeSettings.morningReminderTime).toBe('09:00');
    expect(safeSettings.autoRaiseMediumDays).toBe(5);
    expect(safeSettings.defaultDurationEstimateMinutes).toBe(1);
    expect(safeSettings.categories.length).toBeGreaterThan(0);

    expect(validateAndMigrateHabits([{ name: 'Meditate', completedDates: ['2026-02-31', '2026-05-01'] }])[0].completedDates).toEqual([
      '2026-05-01',
    ]);
    expect(validateAndMigrateFocusSessions([{ minutes: -5 }])[0].minutes).toBe(25);
  });

  it('falls back legacy defaultView values (overview, schedule, notes, workspace) to home while keeping active views', () => {
    const legacyViews = ['overview', 'schedule', 'notes', 'workspace'] as const;
    for (const legacyView of legacyViews) {
      expect(
        validateAndMigrateSettings({ defaultView: legacyView }).defaultView,
        `Expected local defaultView "${legacyView}" to fall back to home`
      ).toBe(DashboardView.Home);
      expect(
        validateAndMigrateSettings(
          { defaultView: legacyView },
          { preserveCategoryOverflow: true }
        ).defaultView
      ).toBe(DashboardView.Home);
    }

    expect(validateAndMigrateSettings({ defaultView: 'planner' }).defaultView).toBe(
      DashboardView.Planner
    );
  });
});
