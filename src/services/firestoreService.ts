import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  type DocumentReference,
  getDoc,
  getDocFromCache,
  getDocs,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { auth, db } from './googleAuth';
import {
  AppSettings,
  AreaSettings,
  BodyLogEntry,
  BodySettings,
  ChapterColorId,
  ChapterItem,
  CountdownItem,
  DEFAULT_CHAPTER_COLOR,
  FocusSession,
  FocusSettings,
  HabitItem,
  JournalConfig,
  JournalDayStat,
  JournalDocConnection,
  LifeChapter,
  LifeProfileSettings,
  MoneyDueItem,
  MoneySavingsEntryKind,
  MoneySavingsGoal,
  MoneySettings,
  MoneyTransaction,
  MoneyWishlistItem,
  MoodRatingRecord,
  PlannerBlock,
  PlannerTemplate,
  PlannerTemplateBlock,
  TaskItem,
  VisionGoal,
  YearlyTheme,
} from '../types/dashboard';
import {
  normalizeMoodRating,
  sanitizeBodyLogEntry,
  VALID_CHAPTER_COLORS,
  validateBodySettings,
} from '../utils/lifeUtils';
import { roundMoney, sanitizeMoneyLink, validateMoneySettings } from '../utils/moneyUtils';
import {
  DEFAULT_FOCUS_DAILY_GOAL,
  validateFocusDailyGoal,
  validateFocusSettings,
} from '../utils/focusUtils';
import {
  extractSyncedAppSettings,
  SyncedAppSettings,
} from '../utils/appSettingsSync';
import {
  BackupArrayCollectionKey,
  BackupCollectionPreview,
  BackupCollectionSummaryItem,
  BackupImportPreview,
  BackupImportProgress,
  BackupImportSummary,
  BackupSingletonKey,
  WorkspaceResetProgress,
} from '../utils/backupUtils';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function cleanPayload<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function getDb() {
  if (!db) {
    throw new Error('Firestore is not initialized.');
  }
  return db;
}

function isOfflineOrCacheMissError(error: unknown): boolean {
  const code = (error as { code?: unknown })?.code;
  if (
    code === 'permission-denied' ||
    code === 'unauthenticated' ||
    code === 'invalid-argument'
  ) {
    return false;
  }
  if (code === 'unavailable' || code === 'not-found') {
    return true;
  }
  if (
    error instanceof Error &&
    /offline|unavailable|from cache|not found in cache/i.test(error.message)
  ) {
    return true;
  }
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

async function resolveDocExistsForUpsert(ref: DocumentReference): Promise<boolean> {
  try {
    const snap = await getDoc(ref);
    return snap.exists();
  } catch (readError) {
    if (!isOfflineOrCacheMissError(readError)) {
      throw readError;
    }
    try {
      const cacheSnap = await getDocFromCache(ref);
      return cacheSnap.exists();
    } catch (cacheError) {
      if (!isOfflineOrCacheMissError(cacheError)) {
        throw cacheError;
      }
      return false;
    }
  }
}

export async function ensureUserRootProfile(user: User): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  const firestore = getDb();
  const path = `users/${user.uid}`;
  try {
    const ref = doc(firestore, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(
        ref,
        cleanPayload({
          uid: user.uid,
          displayName: (user.displayName || '').slice(0, 120),
          email: (user.email || '').slice(0, 254),
          photoURL: (user.photoURL || '').slice(0, 500),
          autoSyncEnabled: false,
          autoSyncOnOpen: false,
          aiPrivacyAcknowledged: false,
          syncTime: '21:00',
          syncTimezone: (Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC').slice(0, 80),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await updateDoc(
        ref,
        cleanPayload({
          displayName: (user.displayName || '').slice(0, 120),
          email: (user.email || '').slice(0, 254),
          photoURL: (user.photoURL || '').slice(0, 500),
          updatedAt: serverTimestamp(),
        })
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserSidebarCollapsed(
  uid: string,
  sidebarCollapsed: boolean
): Promise<void> {
  const firestore = getDb();
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(firestore, 'users', uid), {
      sidebarCollapsed: Boolean(sidebarCollapsed),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markUserChaptersMigrated(uid: string): Promise<void> {
  const firestore = getDb();
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(firestore, 'users', uid), {
      chaptersMigrated: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (data: {
    journalConfig: JournalConfig;
    sidebarCollapsed?: boolean;
    chaptersMigrated?: boolean;
    profileExists: boolean;
  }) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const firestore = getDb();
  const path = `users/${uid}`;
  return onSnapshot(
    doc(firestore, 'users', uid),
    (snap) => {
      const raw = snap.data() as Record<string, unknown> | undefined;
      if (!raw) {
        onData({
          journalConfig: {},
          sidebarCollapsed: undefined,
          chaptersMigrated: undefined,
          profileExists: false,
        });
        return;
      }
      onData({
        profileExists: true,
        sidebarCollapsed:
          typeof raw.sidebarCollapsed === 'boolean' ? raw.sidebarCollapsed : undefined,
        chaptersMigrated:
          typeof raw.chaptersMigrated === 'boolean' ? raw.chaptersMigrated : undefined,
        journalConfig: {
          journalDocId: typeof raw.journalDocId === 'string' ? raw.journalDocId : undefined,
          journalDocName: typeof raw.journalDocName === 'string' ? raw.journalDocName : undefined,
          journalDocUrl: typeof raw.journalDocUrl === 'string' ? raw.journalDocUrl : undefined,
          autoSyncEnabled: typeof raw.autoSyncEnabled === 'boolean' ? raw.autoSyncEnabled : false,
          autoSyncOnOpen: typeof raw.autoSyncOnOpen === 'boolean' ? raw.autoSyncOnOpen : false,
          aiPrivacyAcknowledged:
            typeof raw.aiPrivacyAcknowledged === 'boolean' ? raw.aiPrivacyAcknowledged : false,
          syncTime: typeof raw.syncTime === 'string' ? raw.syncTime : '21:00',
          syncTimezone:
            typeof raw.syncTimezone === 'string'
              ? raw.syncTimezone
              : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          lastSyncedAt: typeof raw.lastSyncedAt === 'string' ? raw.lastSyncedAt : undefined,
          lastProcessedEntryDate:
            typeof raw.lastProcessedEntryDate === 'string' ? raw.lastProcessedEntryDate : undefined,
          lastProcessedEntryHash:
            typeof raw.lastProcessedEntryHash === 'string' ? raw.lastProcessedEntryHash : undefined,
          lastSyncError: typeof raw.lastSyncError === 'string' ? raw.lastSyncError : undefined,
        },
      });
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeUserCollection<T extends { id: string }>(
  uid: string,
  collectionName: string,
  onData: (items: T[]) => void
): Unsubscribe {
  const firestore = getDb();
  const path = `users/${uid}/${collectionName}`;
  const q = query(collection(firestore, 'users', uid, collectionName), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        ...(d.data() as Omit<T, 'id'>),
        id: d.id,
      })) as T[];
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// Generic create/update/delete under users/{uid}/{subcollection}/{docId}
export async function createUserDoc(
  uid: string,
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  withUpdatedAt = true
): Promise<void> {
  const firestore = getDb();
  const safeId = sanitizeId(docId);
  const path = `users/${uid}/${collectionName}/${safeId}`;
  try {
    const payload = cleanPayload({
      ...data,
      ownerId: uid,
      createdAt: serverTimestamp(),
      ...(withUpdatedAt ? { updatedAt: serverTimestamp() } : {}),
    });
    await setDoc(doc(firestore, 'users', uid, collectionName, safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserDoc(
  uid: string,
  collectionName: string,
  docId: string,
  patch: Record<string, unknown>
): Promise<void> {
  const firestore = getDb();
  const safeId = sanitizeId(docId);
  const path = `users/${uid}/${collectionName}/${safeId}`;
  try {
    await updateDoc(
      doc(firestore, 'users', uid, collectionName, safeId),
      cleanPayload({
        ...patch,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserDoc(
  uid: string,
  collectionName: string,
  docId: string
): Promise<void> {
  const firestore = getDb();
  const safeId = sanitizeId(docId);
  const path = `users/${uid}/${collectionName}/${safeId}`;
  try {
    await deleteDoc(doc(firestore, 'users', uid, collectionName, safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Typed helpers for existing dashboard entities
function serializeTaskPatch(patch: Partial<TaskItem>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const has = (k: keyof TaskItem) => Object.prototype.hasOwnProperty.call(patch, k);

  if (has('title') && patch.title !== undefined) {
    out.title = patch.title.trim().slice(0, 300);
  }
  if (has('category')) {
    out.category =
      patch.category && patch.category.trim() ? patch.category.trim().slice(0, 60) : deleteField();
  }
  if (has('priority') && patch.priority !== undefined) {
    out.priority = patch.priority;
  }
  if (has('prioritySource') && patch.prioritySource !== undefined) {
    out.prioritySource = patch.prioritySource === 'auto' ? 'auto' : 'user';
  }
  if (has('priorityAutoPrev')) {
    out.priorityAutoPrev = patch.priorityAutoPrev ? patch.priorityAutoPrev : deleteField();
  }
  if (has('priorityAutoReason')) {
    out.priorityAutoReason = patch.priorityAutoReason
      ? patch.priorityAutoReason.slice(0, 160)
      : deleteField();
  }
  if (has('priorityAutoLocked')) {
    out.priorityAutoLocked = patch.priorityAutoLocked ? true : deleteField();
  }
  if (has('dueDate')) {
    out.dueDate = patch.dueDate ? patch.dueDate.slice(0, 20) : deleteField();
  }
  if (has('dueTime')) {
    out.dueTime = patch.dueTime ? patch.dueTime.slice(0, 10) : deleteField();
  }
  if (has('deadlineDate')) {
    out.deadlineDate = patch.deadlineDate ? patch.deadlineDate.slice(0, 20) : deleteField();
  }
  if (has('deadlineTime')) {
    out.deadlineTime = patch.deadlineTime ? patch.deadlineTime.slice(0, 10) : deleteField();
  }
  if (has('completed') && patch.completed !== undefined) {
    out.completed = Boolean(patch.completed);
  }
  if (has('details')) {
    out.details = patch.details ? patch.details.slice(0, 4000) : deleteField();
  }
  if (has('notes')) {
    out.notes = patch.notes ? patch.notes.slice(0, 2000) : deleteField();
  }
  if (has('subtasks')) {
    out.subtasks =
      patch.subtasks && patch.subtasks.length > 0
        ? patch.subtasks.slice(0, 30).map((st) => ({
            id: st.id.slice(0, 128),
            title: st.title.trim().slice(0, 240),
            completed: Boolean(st.completed),
          }))
        : deleteField();
  }
  if (has('repeat')) {
    out.repeat = patch.repeat ? patch.repeat : deleteField();
  }
  if (has('repeatWeekdays')) {
    out.repeatWeekdays =
      patch.repeatWeekdays && patch.repeatWeekdays.length > 0
        ? patch.repeatWeekdays.slice(0, 7)
        : deleteField();
  }
  if (has('recurrenceChildId')) {
    out.recurrenceChildId = patch.recurrenceChildId
      ? patch.recurrenceChildId.slice(0, 128)
      : deleteField();
  }
  if (has('durationMinutes')) {
    out.durationMinutes =
      typeof patch.durationMinutes === 'number' && Number.isFinite(patch.durationMinutes)
        ? Math.max(1, Math.min(1440, Math.round(patch.durationMinutes)))
        : deleteField();
  }
  if (has('reminderOffset')) {
    out.reminderOffset =
      patch.reminderOffset && patch.reminderOffset !== 'default'
        ? patch.reminderOffset
        : deleteField();
  }
  if (has('pinned')) {
    out.pinned = Boolean(patch.pinned);
  }
  return out;
}

export async function clearLegacyTaskAiFields(uid: string, taskId: string): Promise<void> {
  await updateUserDoc(uid, 'tasks', taskId, {
    prioritySource: 'user',
    durationSource: deleteField(),
  });
}

function serializeTaskCreate(item: TaskItem): Record<string, unknown> {
  const validSubtasks =
    item.subtasks && item.subtasks.length > 0
      ? item.subtasks
          .filter((st) => st.title.trim().length > 0)
          .slice(0, 30)
          .map((st) => ({
            id: st.id.trim().slice(0, 128) || 'sub',
            title: st.title.trim().slice(0, 240),
            completed: Boolean(st.completed),
          }))
      : [];

  return {
    title: item.title.trim().slice(0, 300) || 'Untitled Task',
    category: item.category?.trim() ? item.category.trim().slice(0, 60) : undefined,
    priority: item.priority,
    prioritySource: item.prioritySource === 'auto' ? 'auto' : 'user',
    priorityAutoPrev: item.priorityAutoPrev,
    priorityAutoReason: item.priorityAutoReason ? item.priorityAutoReason.slice(0, 160) : undefined,
    priorityAutoLocked: item.priorityAutoLocked ? true : undefined,
    dueDate: item.dueDate ? item.dueDate.slice(0, 20) : undefined,
    dueTime: item.dueTime ? item.dueTime.slice(0, 10) : undefined,
    deadlineDate: item.deadlineDate ? item.deadlineDate.slice(0, 20) : undefined,
    deadlineTime: item.deadlineTime ? item.deadlineTime.slice(0, 10) : undefined,
    completed: Boolean(item.completed),
    details: item.details ? item.details.slice(0, 4000) : undefined,
    subtasks: validSubtasks.length > 0 ? validSubtasks : undefined,
    repeat: item.repeat && item.repeat !== 'none' ? item.repeat : undefined,
    repeatWeekdays:
      item.repeat === 'custom' && item.repeatWeekdays && item.repeatWeekdays.length > 0
        ? item.repeatWeekdays.slice(0, 7)
        : undefined,
    recurrenceChildId: item.recurrenceChildId ? item.recurrenceChildId.slice(0, 128) : undefined,
    durationMinutes:
      typeof item.durationMinutes === 'number' &&
      Number.isFinite(item.durationMinutes) &&
      item.durationMinutes > 0
        ? Math.max(1, Math.min(1440, Math.round(item.durationMinutes)))
        : undefined,
    reminderOffset:
      item.reminderOffset && item.reminderOffset !== 'default' ? item.reminderOffset : undefined,
    pinned: item.pinned ? true : undefined,
  };
}

export const fsTasks = {
  create: (uid: string, item: TaskItem) =>
    createUserDoc(uid, 'tasks', item.id, serializeTaskCreate(item)),
  update: (uid: string, id: string, patch: Partial<TaskItem>) =>
    updateUserDoc(uid, 'tasks', id, serializeTaskPatch(patch)),
  completeWithRecurrence: async (
    uid: string,
    parentTaskId: string,
    parentPatch: Pick<TaskItem, 'completed' | 'recurrenceChildId'>,
    nextOccurrence: TaskItem
  ): Promise<void> => {
    const firestore = getDb();
    const safeParentId = sanitizeId(parentTaskId);
    const safeChildId = sanitizeId(nextOccurrence.id);
    const path = `users/${uid}/tasks/${safeParentId}`;
    try {
      const batch = writeBatch(firestore);
      batch.update(
        doc(firestore, 'users', uid, 'tasks', safeParentId),
        cleanPayload({
          completed: Boolean(parentPatch.completed),
          recurrenceChildId: safeChildId,
          updatedAt: serverTimestamp(),
        })
      );
      batch.set(
        doc(firestore, 'users', uid, 'tasks', safeChildId),
        cleanPayload({
          ...serializeTaskCreate(nextOccurrence),
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'tasks', id),
};

function serializePlannerBlockCreate(item: PlannerBlock): Record<string, unknown> {
  return cleanPayload({
    dateKey: item.dateKey.trim().slice(0, 10),
    title: item.title.trim().slice(0, 200) || 'Untitled Block',
    startTime: item.startTime.trim().slice(0, 5),
    endTime: item.endTime.trim().slice(0, 5),
    type: item.type,
    label: item.label && item.label.trim() ? item.label.trim().slice(0, 80) : undefined,
    linkedTaskId:
      item.linkedTaskId && item.linkedTaskId.trim()
        ? sanitizeId(item.linkedTaskId.trim())
        : undefined,
    done: Boolean(item.done),
  });
}

function serializePlannerTemplateBlocks(
  blocks: ReadonlyArray<PlannerTemplateBlock>
): Record<string, unknown>[] {
  return blocks.slice(0, 48).map((b) =>
    cleanPayload({
      title: b.title.trim().slice(0, 200) || 'Untitled Block',
      startTime: b.startTime.trim().slice(0, 5),
      endTime: b.endTime.trim().slice(0, 5),
      type: b.type,
      label: b.label && b.label.trim() ? b.label.trim().slice(0, 80) : undefined,
      linkedTaskId:
        b.linkedTaskId && b.linkedTaskId.trim()
          ? sanitizeId(b.linkedTaskId.trim())
          : undefined,
    })
  );
}

export const fsPlannerBlocks = {
  create: (uid: string, item: PlannerBlock) =>
    createUserDoc(uid, 'plannerBlocks', item.id, serializePlannerBlockCreate(item)),
  update: (uid: string, id: string, patch: Partial<PlannerBlock>) => {
    const out: Record<string, unknown> = {};
    const has = (k: keyof PlannerBlock) => Object.prototype.hasOwnProperty.call(patch, k);
    if (has('dateKey') && patch.dateKey !== undefined) {
      out.dateKey = patch.dateKey.trim().slice(0, 10);
    }
    if (has('title') && patch.title !== undefined) {
      out.title = patch.title.trim().slice(0, 200) || 'Untitled Block';
    }
    if (has('startTime') && patch.startTime !== undefined) {
      out.startTime = patch.startTime.trim().slice(0, 5);
    }
    if (has('endTime') && patch.endTime !== undefined) {
      out.endTime = patch.endTime.trim().slice(0, 5);
    }
    if (has('type') && patch.type !== undefined) {
      out.type = patch.type;
    }
    if (has('label')) {
      out.label =
        patch.label && patch.label.trim() ? patch.label.trim().slice(0, 80) : deleteField();
    }
    if (has('linkedTaskId')) {
      out.linkedTaskId =
        patch.linkedTaskId && patch.linkedTaskId.trim()
          ? sanitizeId(patch.linkedTaskId.trim())
          : deleteField();
    }
    if (has('done') && patch.done !== undefined) {
      out.done = Boolean(patch.done);
    }
    return updateUserDoc(uid, 'plannerBlocks', id, out);
  },
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'plannerBlocks', id),
  applyBatchOperations: async (
    uid: string,
    removeIds: ReadonlyArray<string>,
    createItems: ReadonlyArray<PlannerBlock>
  ): Promise<void> => {
    const firestore = getDb();
    const ops: Array<
      | { kind: 'delete'; id: string }
      | { kind: 'create'; item: PlannerBlock }
    > = [
      ...removeIds.map((id) => ({ kind: 'delete' as const, id: sanitizeId(id) })),
      ...createItems.map((item) => ({ kind: 'create' as const, item })),
    ];
    const CHUNK = 400;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const slice = ops.slice(i, i + CHUNK);
      const batch = writeBatch(firestore);
      for (const op of slice) {
        if (op.kind === 'delete') {
          batch.delete(doc(firestore, 'users', uid, 'plannerBlocks', op.id));
        } else {
          const safeId = sanitizeId(op.item.id);
          batch.set(doc(firestore, 'users', uid, 'plannerBlocks', safeId), {
            ...serializePlannerBlockCreate(op.item),
            ownerId: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/plannerBlocks`);
      }
    }
  },
};

export const fsPlannerTemplates = {
  create: (uid: string, item: PlannerTemplate) =>
    createUserDoc(uid, 'plannerTemplates', item.id, {
      name: item.name.trim().slice(0, 120) || 'Untitled Template',
      blocks: serializePlannerTemplateBlocks(item.blocks),
    }),
  update: (uid: string, id: string, patch: Partial<PlannerTemplate>) =>
    updateUserDoc(uid, 'plannerTemplates', id, {
      ...(patch.name !== undefined
        ? { name: patch.name.trim().slice(0, 120) || 'Untitled Template' }
        : {}),
      ...(patch.blocks !== undefined
        ? { blocks: serializePlannerTemplateBlocks(patch.blocks) }
        : {}),
    }),
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'plannerTemplates', id),
};

export const fsHabits = {
  create: (uid: string, item: HabitItem) =>
    createUserDoc(uid, 'habits', item.id, {
      name: item.name.slice(0, 160),
      category: item.category.slice(0, 60),
      targetDaysPerWeek: item.targetDaysPerWeek,
      completedDays: item.completedDays,
      completedDates: (item.completedDates ?? []).slice(-400),
    }),
  update: (uid: string, id: string, patch: Partial<HabitItem>) =>
    updateUserDoc(uid, 'habits', id, {
      ...(patch.name !== undefined ? { name: patch.name.slice(0, 160) } : {}),
      ...(patch.category !== undefined ? { category: patch.category.slice(0, 60) } : {}),
      ...(patch.targetDaysPerWeek !== undefined ? { targetDaysPerWeek: patch.targetDaysPerWeek } : {}),
      ...(patch.completedDays !== undefined ? { completedDays: patch.completedDays } : {}),
      ...(patch.completedDates !== undefined
        ? { completedDates: patch.completedDates.slice(-400) }
        : {}),
    }),
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'habits', id),
};

export const fsFocus = {
  create: (uid: string, item: FocusSession) =>
    createUserDoc(
      uid,
      'focusSessions',
      item.id,
      cleanPayload({
        label: item.label.trim().slice(0, 200) || 'Focus session',
        minutes: Math.max(1, Math.min(600, Math.round(item.minutes))),
        dateKey: item.dateKey.slice(0, 10),
        completedAt: item.completedAt.slice(0, 64),
        type: item.type,
        status: item.status,
        mode: item.mode,
        startedAt: item.startedAt ? item.startedAt.slice(0, 64) : undefined,
        plannedMinutes:
          typeof item.plannedMinutes === 'number'
            ? Math.max(1, Math.min(600, Math.round(item.plannedMinutes)))
            : undefined,
        note: item.note && item.note.trim() ? item.note.trim().slice(0, 1000) : undefined,
      })
    ),
  update: (
    uid: string,
    id: string,
    patch: Partial<Pick<FocusSession, 'minutes' | 'plannedMinutes' | 'completedAt' | 'note'>>
  ) =>
    updateUserDoc(uid, 'focusSessions', id, {
      ...(patch.minutes !== undefined
        ? { minutes: Math.max(1, Math.min(600, Math.round(patch.minutes))) }
        : {}),
      ...(patch.plannedMinutes !== undefined
        ? { plannedMinutes: Math.max(1, Math.min(600, Math.round(patch.plannedMinutes))) }
        : {}),
      ...(patch.completedAt !== undefined
        ? { completedAt: patch.completedAt.slice(0, 64) }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(patch, 'note')
        ? {
            note:
              patch.note && patch.note.trim()
                ? patch.note.trim().slice(0, 1000)
                : deleteField(),
          }
        : {}),
    }),
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'focusSessions', id),
};

export const fsFocusSettings = {
  saveDefault: async (uid: string, settings: FocusSettings): Promise<void> => {
    const firestore = getDb();
    const settingsId = 'default';
    const path = `users/${uid}/focusSettings/${settingsId}`;
    const validated = validateFocusSettings(settings);
    const activePayload = validated.activeSession
      ? cleanPayload({
          id: sanitizeId(validated.activeSession.id),
          mode: validated.activeSession.mode,
          phase: validated.activeSession.phase,
          startTimestampMs: validated.activeSession.startTimestampMs,
          targetDurationSeconds: validated.activeSession.targetDurationSeconds,
          intention: validated.activeSession.intention.slice(0, 200),
          extendSessionId: validated.activeSession.extendSessionId
            ? sanitizeId(validated.activeSession.extendSessionId)
            : undefined,
          extendBaseMinutes: validated.activeSession.extendBaseMinutes,
        })
      : null;

    try {
      const ref = doc(firestore, 'users', uid, 'focusSettings', settingsId);
      const exists = await resolveDocExistsForUpsert(ref);
      if (exists) {
        await updateDoc(ref, {
          pomodoroWorkMinutes: validated.pomodoroWorkMinutes,
          pomodoroShortBreakMinutes: validated.pomodoroShortBreakMinutes,
          pomodoroLongBreakMinutes: validated.pomodoroLongBreakMinutes,
          pomodoroLongBreakInterval: validated.pomodoroLongBreakInterval,
          pomodoroAutoStartNext: validated.pomodoroAutoStartNext,
          customMinutes: validated.customMinutes,
          chimeVolume: validated.chimeVolume,
          pomodoroCompletedInCycle: validated.pomodoroCompletedInCycle,
          activeSession: activePayload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          pomodoroWorkMinutes: validated.pomodoroWorkMinutes,
          pomodoroShortBreakMinutes: validated.pomodoroShortBreakMinutes,
          pomodoroLongBreakMinutes: validated.pomodoroLongBreakMinutes,
          pomodoroLongBreakInterval: validated.pomodoroLongBreakInterval,
          pomodoroAutoStartNext: validated.pomodoroAutoStartNext,
          customMinutes: validated.customMinutes,
          chimeVolume: validated.chimeVolume,
          pomodoroCompletedInCycle: validated.pomodoroCompletedInCycle,
          activeSession: activePayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};

export const fsAppSettings = {
  saveDefault: async (
    uid: string,
    settings: AppSettings | SyncedAppSettings
  ): Promise<void> => {
    const firestore = getDb();
    const settingsId = 'default';
    const path = `users/${uid}/appSettings/${settingsId}`;
    const synced = extractSyncedAppSettings(settings);
    try {
      const ref = doc(firestore, 'users', uid, 'appSettings', settingsId);
      const exists = await resolveDocExistsForUpsert(ref);
      if (exists) {
        await updateDoc(ref, {
          ...synced,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          ...synced,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};

export const fsMoodRatings = {
  upsert: async (uid: string, dateKey: string, rating: number): Promise<void> => {
    const firestore = getDb();
    const safeDateKey = dateKey.slice(0, 10);
    const safeRating = normalizeMoodRating(rating);
    const path = `users/${uid}/moodRatings/${safeDateKey}`;
    try {
      const ref = doc(firestore, 'users', uid, 'moodRatings', safeDateKey);
      const exists = await resolveDocExistsForUpsert(ref);
      if (exists) {
        await updateDoc(ref, {
          rating: safeRating,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          dateKey: safeDateKey,
          rating: safeRating,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
  remove: async (uid: string, dateKey: string): Promise<void> => {
    const safeDateKey = dateKey.slice(0, 10);
    await deleteUserDoc(uid, 'moodRatings', safeDateKey);
  },
};

function sanitizeChapterFields(item: Omit<ChapterItem, 'id'> | ChapterItem) {
  const name = (item.name || '').trim().slice(0, 120) || 'Chapter';
  const theme = (item.theme || '').trim().slice(0, 240);
  const startDate = (item.startDate || '').slice(0, 10);
  const endDate = (item.endDate || '').slice(0, 10);
  const color: ChapterColorId = VALID_CHAPTER_COLORS.includes(item.color)
    ? item.color
    : DEFAULT_CHAPTER_COLOR;
  const goals = Array.from(
    new Set((item.goals || []).map((g) => g.trim().slice(0, 80)).filter(Boolean))
  ).slice(0, 10);
  return { name, theme, startDate, endDate, color, goals };
}

export const fsChapters = {
  create: (uid: string, item: ChapterItem) =>
    createUserDoc(uid, 'chapters', item.id, sanitizeChapterFields(item)),
  update: (
    uid: string,
    id: string,
    next: Pick<ChapterItem, 'name' | 'theme' | 'startDate' | 'endDate' | 'color' | 'goals'>
  ) => updateUserDoc(uid, 'chapters', id, sanitizeChapterFields(next)),
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'chapters', id),
  getLegacyActive: async (uid: string): Promise<LifeChapter | null> => {
    const firestore = getDb();
    try {
      const snap = await getDoc(doc(firestore, 'users', uid, 'lifeChapters', 'active'));
      if (!snap.exists()) return null;
      return snap.data() as LifeChapter;
    } catch {
      return null;
    }
  },
};

export const fsLifeProfile = {
  saveDefault: async (uid: string, profile: LifeProfileSettings): Promise<void> => {
    const firestore = getDb();
    const profileId = 'default';
    const path = `users/${uid}/lifeProfiles/${profileId}`;
    const safeBirthDate = profile.birthDate.slice(0, 10);
    const safeExpectancy = Math.max(1, Math.min(150, Math.round(profile.lifeExpectancy)));
    try {
      const ref = doc(firestore, 'users', uid, 'lifeProfiles', profileId);
      const exists = await resolveDocExistsForUpsert(ref);
      if (exists) {
        await updateDoc(ref, {
          birthDate: safeBirthDate,
          lifeExpectancy: safeExpectancy,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          birthDate: safeBirthDate,
          lifeExpectancy: safeExpectancy,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};

export const fsAreaSettings = {
  saveDefault: async (uid: string, settings: AreaSettings): Promise<void> => {
    const firestore = getDb();
    const settingsId = 'default';
    const path = `users/${uid}/areaSettings/${settingsId}`;
    const safeGoal = Math.max(1, Math.min(80, Math.round(settings.studyWeeklyGoalHours || 10)));
    const safeMap: Record<string, string> = {};
    let count = 0;
    for (const [k, v] of Object.entries(settings.categoryAreaMap || {})) {
      if (count >= 50) break;
      const cleanKey = k.trim().slice(0, 60);
      if (cleanKey && v) {
        safeMap[cleanKey] = v;
        count += 1;
      }
    }
    const safeJournalDates = Array.from(new Set(settings.journalOpenedDates || []))
      .map((d) => d.slice(0, 10))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()
      .slice(-120);

    try {
      const ref = doc(firestore, 'users', uid, 'areaSettings', settingsId);
      const exists = await resolveDocExistsForUpsert(ref);
      if (exists) {
        await updateDoc(ref, {
          studyWeeklyGoalHours: safeGoal,
          categoryAreaMap: safeMap,
          journalOpenedDates: safeJournalDates,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          studyWeeklyGoalHours: safeGoal,
          categoryAreaMap: safeMap,
          journalOpenedDates: safeJournalDates,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};

export const fsCountdowns = {
  create: (uid: string, item: CountdownItem) =>
    createUserDoc(uid, 'countdowns', item.id, {
      title: item.title.trim().slice(0, 160),
      targetDate: item.targetDate.slice(0, 10),
      icon: item.icon,
      pinned: Boolean(item.pinned),
    }),
  update: (uid: string, id: string, patch: Partial<Pick<CountdownItem, 'title' | 'targetDate' | 'icon' | 'pinned'>>) =>
    updateUserDoc(uid, 'countdowns', id, {
      ...(patch.title !== undefined ? { title: patch.title.trim().slice(0, 160) } : {}),
      ...(patch.targetDate !== undefined ? { targetDate: patch.targetDate.slice(0, 10) } : {}),
      ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
      ...(patch.pinned !== undefined ? { pinned: Boolean(patch.pinned) } : {}),
    }),
  setPinnedExclusive: async (
    uid: string,
    targetId: string,
    nextPinned: boolean,
    allCountdowns: CountdownItem[]
  ): Promise<void> => {
    const firestore = getDb();
    const safeTargetId = sanitizeId(targetId);
    const path = `users/${uid}/countdowns/${safeTargetId}`;
    try {
      const batch = writeBatch(firestore);
      if (nextPinned) {
        for (const item of allCountdowns) {
          if (item.id !== targetId && item.pinned) {
            batch.update(doc(firestore, 'users', uid, 'countdowns', sanitizeId(item.id)), {
              pinned: false,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      batch.update(doc(firestore, 'users', uid, 'countdowns', safeTargetId), {
        pinned: nextPinned,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'countdowns', id),
};

export const fsBodyLogs = {
  upsert: async (uid: string, rawEntry: BodyLogEntry): Promise<void> => {
    const clean = sanitizeBodyLogEntry(rawEntry);
    if (!clean) return;
    const firestore = getDb();
    const safeDateKey = clean.dateKey.slice(0, 10);
    const path = `users/${uid}/bodyLogs/${safeDateKey}`;
    try {
      const ref = doc(firestore, 'users', uid, 'bodyLogs', safeDateKey);
      const exists = await resolveDocExistsForUpsert(ref);
      if (exists) {
        await updateDoc(ref, {
          source: clean.source,
          steps: clean.steps !== undefined ? clean.steps : deleteField(),
          walkMinutes: clean.walkMinutes !== undefined ? clean.walkMinutes : deleteField(),
          sleepHours: clean.sleepHours !== undefined ? clean.sleepHours : deleteField(),
          weight: clean.weight !== undefined ? clean.weight : deleteField(),
          waterGlasses: clean.waterGlasses !== undefined ? clean.waterGlasses : deleteField(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(
          ref,
          cleanPayload({
            ownerId: uid,
            dateKey: safeDateKey,
            source: clean.source,
            steps: clean.steps,
            walkMinutes: clean.walkMinutes,
            sleepHours: clean.sleepHours,
            weight: clean.weight,
            waterGlasses: clean.waterGlasses,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
  remove: async (uid: string, dateKey: string): Promise<void> => {
    const safeDateKey = dateKey.slice(0, 10);
    await deleteUserDoc(uid, 'bodyLogs', safeDateKey);
  },
};

export const fsBodySettings = {
  saveDefault: async (uid: string, settings: BodySettings): Promise<void> => {
    const firestore = getDb();
    const settingsId = 'default';
    const path = `users/${uid}/bodySettings/${settingsId}`;
    const validated = validateBodySettings(settings);
    try {
      const ref = doc(firestore, 'users', uid, 'bodySettings', settingsId);
      const exists = await resolveDocExistsForUpsert(ref);
      if (exists) {
        await updateDoc(ref, {
          dailyStepsGoal: validated.dailyStepsGoal,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          dailyStepsGoal: validated.dailyStepsGoal,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};

export const fsJournalDocs = {
  upsert: async (uid: string, item: JournalDocConnection): Promise<void> => {
    const firestore = getDb();
    const yearInt = Math.max(1900, Math.min(2200, Math.round(item.year)));
    const yearId = String(yearInt);
    const path = `users/${uid}/journalDocs/${yearId}`;
    try {
      const ref = doc(firestore, 'users', uid, 'journalDocs', yearId);
      const exists = await resolveDocExistsForUpsert(ref);
      const docId = item.docId.trim().slice(0, 200);
      const docUrl = item.docUrl?.trim().slice(0, 500);
      const docTitle = item.docTitle?.trim().slice(0, 300);
      const lastSyncedAt = item.lastSyncedAt?.trim().slice(0, 64);

      if (exists) {
        await updateDoc(ref, {
          docId,
          docUrl: docUrl ? docUrl : deleteField(),
          docTitle: docTitle ? docTitle : deleteField(),
          lastSyncedAt: lastSyncedAt ? lastSyncedAt : deleteField(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(
          ref,
          cleanPayload({
            ownerId: uid,
            year: yearInt,
            docId,
            docUrl,
            docTitle,
            lastSyncedAt,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
  remove: async (uid: string, year: number): Promise<void> => {
    const yearId = String(Math.round(year));
    await deleteUserDoc(uid, 'journalDocs', yearId);
  },
};

export const fsJournalStats = {
  /**
   * Synchronizes derived daily counts for a single year to Firestore.
   * Strictly stores counts & anchors only — never entry text or snippets.
   */
  syncYear: async (
    uid: string,
    year: number,
    nextStats: JournalDayStat[],
    existingForYear: JournalDayStat[]
  ): Promise<void> => {
    const firestore = getDb();
    const path = `users/${uid}/journalStats`;
    const yearInt = Math.round(year);
    const yearPrefix = `${String(yearInt)}-`;

    try {
      // Query authoritative existing docs in Firestore so create vs update never races with local snapshot state
      const existingSnap = await getDocs(
        query(collection(firestore, 'users', uid, 'journalStats'), where('ownerId', '==', uid))
      );
      const existingByDate = new Map<string, JournalDayStat>();
      for (const docSnap of existingSnap.docs) {
        if (!docSnap.id.startsWith(yearPrefix)) continue;
        const raw = docSnap.data() as Record<string, unknown>;
        existingByDate.set(docSnap.id, {
          id: docSnap.id,
          dateKey: typeof raw.dateKey === 'string' ? raw.dateKey : docSnap.id,
          year: typeof raw.year === 'number' ? raw.year : yearInt,
          words: typeof raw.words === 'number' ? raw.words : 0,
          letters: typeof raw.letters === 'number' ? raw.letters : 0,
          characters: typeof raw.characters === 'number' ? raw.characters : 0,
          paragraphs: typeof raw.paragraphs === 'number' ? raw.paragraphs : 0,
          docId: typeof raw.docId === 'string' ? raw.docId : undefined,
          tabId: typeof raw.tabId === 'string' ? raw.tabId : undefined,
          headingId: typeof raw.headingId === 'string' ? raw.headingId : undefined,
        });
      }

      // Include any fallback entries if snapshot hadn't synced locally yet (noop if already in map)
      for (const item of existingForYear) {
        if (item.dateKey.startsWith(yearPrefix) && !existingByDate.has(item.dateKey)) {
          existingByDate.set(item.dateKey, item);
        }
      }

      const nextDateSet = new Set(
        nextStats.filter((s) => s.dateKey.startsWith(yearPrefix)).map((s) => s.dateKey)
      );

      type Op =
        | { kind: 'create'; stat: JournalDayStat }
        | { kind: 'update'; stat: JournalDayStat }
        | { kind: 'delete'; dateKey: string };

      const ops: Op[] = [];

      for (const stat of nextStats) {
        if (!stat.dateKey.startsWith(yearPrefix)) continue;
        const prev = existingByDate.get(stat.dateKey);
        if (!prev) {
          ops.push({ kind: 'create', stat });
        } else if (
          prev.words !== stat.words ||
          prev.letters !== stat.letters ||
          prev.characters !== stat.characters ||
          prev.paragraphs !== stat.paragraphs ||
          prev.docId !== stat.docId ||
          prev.tabId !== stat.tabId ||
          prev.headingId !== stat.headingId
        ) {
          ops.push({ kind: 'update', stat });
        }
      }

      for (const prev of existingByDate.values()) {
        if (!nextDateSet.has(prev.dateKey)) {
          ops.push({ kind: 'delete', dateKey: prev.dateKey });
        }
      }

      if (ops.length === 0) return;

      const CHUNK_SIZE = 400;
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const batch = writeBatch(firestore);
        const slice = ops.slice(i, i + CHUNK_SIZE);
        for (const op of slice) {
          if (op.kind === 'delete') {
            batch.delete(doc(firestore, 'users', uid, 'journalStats', op.dateKey));
          } else if (op.kind === 'create') {
            const s = op.stat;
            batch.set(
              doc(firestore, 'users', uid, 'journalStats', s.dateKey),
              cleanPayload({
                ownerId: uid,
                dateKey: s.dateKey,
                year: yearInt,
                words: Math.max(0, Math.min(500_000, Math.round(s.words))),
                letters: Math.max(0, Math.min(2_500_000, Math.round(s.letters))),
                characters: Math.max(0, Math.min(5_000_000, Math.round(s.characters))),
                paragraphs: Math.max(0, Math.min(50_000, Math.round(s.paragraphs))),
                docId: s.docId ? s.docId.slice(0, 200) : undefined,
                tabId: s.tabId ? s.tabId.slice(0, 128) : undefined,
                headingId: s.headingId ? s.headingId.slice(0, 200) : undefined,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              })
            );
          } else {
            const s = op.stat;
            batch.update(doc(firestore, 'users', uid, 'journalStats', s.dateKey), {
              words: Math.max(0, Math.min(500_000, Math.round(s.words))),
              letters: Math.max(0, Math.min(2_500_000, Math.round(s.letters))),
              characters: Math.max(0, Math.min(5_000_000, Math.round(s.characters))),
              paragraphs: Math.max(0, Math.min(50_000, Math.round(s.paragraphs))),
              docId: s.docId ? s.docId.slice(0, 200) : deleteField(),
              tabId: s.tabId ? s.tabId.slice(0, 128) : deleteField(),
              headingId: s.headingId ? s.headingId.slice(0, 200) : deleteField(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
  removeByYear: async (uid: string, year: number, existingStats: JournalDayStat[]): Promise<void> => {
    const firestore = getDb();
    const targets = existingStats.filter((s) => s.year === year);
    if (targets.length === 0) return;
    const path = `users/${uid}/journalStats`;
    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
        const batch = writeBatch(firestore);
        for (const stat of targets.slice(i, i + CHUNK_SIZE)) {
          batch.delete(doc(firestore, 'users', uid, 'journalStats', stat.dateKey));
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },
};

export const fsYearlyThemes = {
  upsert: async (uid: string, item: YearlyTheme): Promise<void> => {
    const firestore = getDb();
    const yearInt = Math.max(1900, Math.min(2200, Math.round(item.year)));
    const yearId = String(yearInt);
    const path = `users/${uid}/yearlyThemes/${yearId}`;
    const phrase = (item.phrase || '').trim().slice(0, 120);
    if (!phrase) return;
    const description = (item.description || '').trim().slice(0, 240);
    const color: ChapterColorId = VALID_CHAPTER_COLORS.includes(item.color)
      ? item.color
      : DEFAULT_CHAPTER_COLOR;

    try {
      const ref = doc(firestore, 'users', uid, 'yearlyThemes', yearId);
      const exists = await resolveDocExistsForUpsert(ref);
      if (exists) {
        await updateDoc(ref, {
          phrase,
          description,
          color,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          year: yearInt,
          phrase,
          description,
          color,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
  remove: async (uid: string, year: number): Promise<void> => {
    const yearId = String(Math.max(1900, Math.min(2200, Math.round(year))));
    await deleteUserDoc(uid, 'yearlyThemes', yearId);
  },
};

function serializeVisionGoalPatch(patch: Partial<VisionGoal>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const has = (k: keyof VisionGoal) => Object.prototype.hasOwnProperty.call(patch, k);

  if (has('title') && patch.title !== undefined) {
    out.title = patch.title.trim().slice(0, 200);
  }
  if (has('note')) {
    out.note = patch.note && patch.note.trim() ? patch.note.trim().slice(0, 2000) : deleteField();
  }
  if (has('areaId') && patch.areaId !== undefined) {
    out.areaId = patch.areaId;
  }
  if (has('emoji') && patch.emoji !== undefined) {
    out.emoji = patch.emoji.trim().slice(0, 16) || '🎯';
  }
  if (has('status') && patch.status !== undefined) {
    out.status = patch.status;
  }
  if (has('horizon') && patch.horizon !== undefined) {
    out.horizon = patch.horizon;
  }
  if (has('order') && patch.order !== undefined) {
    out.order = Math.max(0, Math.min(1_000_000, Math.round(patch.order)));
  }
  if (has('milestones')) {
    const cleanMilestones = (patch.milestones ?? [])
      .filter((m) => m.title && m.title.trim())
      .slice(0, 25)
      .map((m) => ({
        id: m.id.slice(0, 128),
        title: m.title.trim().slice(0, 200),
        completed: Boolean(m.completed),
      }));
    out.milestones = cleanMilestones.length > 0 ? cleanMilestones : deleteField();
  }
  if (has('completedAt')) {
    out.completedAt =
      patch.completedAt && /^\d{4}-\d{2}-\d{2}$/.test(patch.completedAt)
        ? patch.completedAt.slice(0, 10)
        : deleteField();
  }

  return out;
}

export const fsVisionGoals = {
  create: (uid: string, item: VisionGoal) => {
    const cleanMilestones = (item.milestones ?? [])
      .filter((m) => m.title && m.title.trim())
      .slice(0, 25)
      .map((m) => ({
        id: m.id.slice(0, 128),
        title: m.title.trim().slice(0, 200),
        completed: Boolean(m.completed),
      }));

    return createUserDoc(uid, 'visionGoals', item.id, {
      title: item.title.trim().slice(0, 200),
      note: item.note && item.note.trim() ? item.note.trim().slice(0, 2000) : undefined,
      areaId: item.areaId,
      emoji: item.emoji.trim().slice(0, 16) || '🎯',
      status: item.status,
      horizon: item.horizon,
      order: Math.max(0, Math.min(1_000_000, Math.round(item.order))),
      milestones: cleanMilestones.length > 0 ? cleanMilestones : undefined,
      completedAt:
        item.completedAt && /^\d{4}-\d{2}-\d{2}$/.test(item.completedAt)
          ? item.completedAt.slice(0, 10)
          : undefined,
    });
  },
  update: (uid: string, id: string, patch: Partial<VisionGoal>) =>
    updateUserDoc(uid, 'visionGoals', id, serializeVisionGoalPatch(patch)),
  reorderBatch: async (uid: string, changedGoals: VisionGoal[]): Promise<void> => {
    if (changedGoals.length === 0) return;
    const firestore = getDb();
    const path = `users/${uid}/visionGoals`;
    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < changedGoals.length; i += CHUNK_SIZE) {
        const batch = writeBatch(firestore);
        for (const goal of changedGoals.slice(i, i + CHUNK_SIZE)) {
          batch.update(doc(firestore, 'users', uid, 'visionGoals', sanitizeId(goal.id)), {
            horizon: goal.horizon,
            order: Math.max(0, Math.min(1_000_000, Math.round(goal.order))),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'visionGoals', id),
};

export const fsMoneySettings = {
  saveDefault: async (uid: string, settings: MoneySettings): Promise<void> => {
    const firestore = getDb();
    const settingsId = 'default';
    const path = `users/${uid}/moneySettings/${settingsId}`;
    const validated = validateMoneySettings(settings);
    try {
      const ref = doc(firestore, 'users', uid, 'moneySettings', settingsId);
      const exists = await resolveDocExistsForUpsert(ref);
      if (exists) {
        await updateDoc(ref, {
          currencySymbol: validated.currencySymbol,
          categories: validated.categories,
          monthlyOverallLimit: validated.monthlyOverallLimit,
          categoryBudgets: validated.categoryBudgets,
          coolingOffDays: validated.coolingOffDays,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          currencySymbol: validated.currencySymbol,
          categories: validated.categories,
          monthlyOverallLimit: validated.monthlyOverallLimit,
          categoryBudgets: validated.categoryBudgets,
          coolingOffDays: validated.coolingOffDays,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};

function serializeMoneyTransactionPatch(patch: Partial<MoneyTransaction>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const has = (k: keyof MoneyTransaction) => Object.prototype.hasOwnProperty.call(patch, k);

  if (has('type') && patch.type !== undefined) {
    out.type = patch.type === 'income' ? 'income' : 'expense';
  }
  if (has('amount') && patch.amount !== undefined) {
    out.amount = Math.max(0.01, Math.min(1_000_000_000, roundMoney(patch.amount)));
  }
  if (has('category') && patch.category !== undefined) {
    out.category = patch.category.trim().slice(0, 60) || 'Other';
  }
  if (has('note')) {
    out.note = patch.note && patch.note.trim() ? patch.note.trim().slice(0, 300) : deleteField();
  }
  if (has('dateKey') && patch.dateKey !== undefined) {
    out.dateKey = patch.dateKey.slice(0, 10);
  }
  if (has('wishlistItemId')) {
    out.wishlistItemId =
      patch.wishlistItemId && patch.wishlistItemId.trim()
        ? sanitizeId(patch.wishlistItemId)
        : deleteField();
  }

  return out;
}

export const fsMoneyTransactions = {
  create: (uid: string, item: MoneyTransaction) =>
    createUserDoc(uid, 'moneyTransactions', item.id, {
      type: item.type === 'income' ? 'income' : 'expense',
      amount: Math.max(0.01, Math.min(1_000_000_000, roundMoney(item.amount))),
      category: (item.category || '').trim().slice(0, 60) || 'Other',
      note: item.note && item.note.trim() ? item.note.trim().slice(0, 300) : undefined,
      dateKey: item.dateKey.slice(0, 10),
      wishlistItemId: item.wishlistItemId ? sanitizeId(item.wishlistItemId) : undefined,
    }),
  update: (uid: string, id: string, patch: Partial<MoneyTransaction>) =>
    updateUserDoc(uid, 'moneyTransactions', id, serializeMoneyTransactionPatch(patch)),
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'moneyTransactions', id),
};

function serializeMoneySavingsGoalPatch(patch: Partial<MoneySavingsGoal>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const has = (k: keyof MoneySavingsGoal) => Object.prototype.hasOwnProperty.call(patch, k);

  if (has('title') && patch.title !== undefined) {
    out.title = patch.title.trim().slice(0, 160) || 'Savings Goal';
  }
  if (has('targetAmount') && patch.targetAmount !== undefined) {
    out.targetAmount = Math.max(0.01, Math.min(1_000_000_000, roundMoney(patch.targetAmount)));
  }
  if (has('savedAmount') && patch.savedAmount !== undefined) {
    out.savedAmount = Math.max(0, Math.min(1_000_000_000, roundMoney(patch.savedAmount)));
  }
  if (has('targetDate')) {
    out.targetDate =
      patch.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(patch.targetDate)
        ? patch.targetDate.slice(0, 10)
        : deleteField();
  }
  if (has('monthlySavingAmount')) {
    out.monthlySavingAmount =
      patch.monthlySavingAmount !== undefined &&
      Number.isFinite(patch.monthlySavingAmount) &&
      patch.monthlySavingAmount > 0
        ? Math.min(1_000_000_000, roundMoney(patch.monthlySavingAmount))
        : deleteField();
  }
  if (has('wishlistItemId')) {
    out.wishlistItemId =
      patch.wishlistItemId && patch.wishlistItemId.trim()
        ? sanitizeId(patch.wishlistItemId)
        : deleteField();
  }

  return out;
}

export const fsMoneySavingsGoals = {
  create: (uid: string, item: MoneySavingsGoal) =>
    createUserDoc(uid, 'moneySavingsGoals', item.id, {
      title: item.title.trim().slice(0, 160) || 'Savings Goal',
      targetAmount: Math.max(0.01, Math.min(1_000_000_000, roundMoney(item.targetAmount))),
      savedAmount: Math.max(0, Math.min(1_000_000_000, roundMoney(item.savedAmount))),
      targetDate:
        item.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(item.targetDate)
          ? item.targetDate.slice(0, 10)
          : undefined,
      monthlySavingAmount:
        item.monthlySavingAmount !== undefined &&
        Number.isFinite(item.monthlySavingAmount) &&
        item.monthlySavingAmount > 0
          ? Math.min(1_000_000_000, roundMoney(item.monthlySavingAmount))
          : undefined,
      wishlistItemId: item.wishlistItemId ? sanitizeId(item.wishlistItemId) : undefined,
    }),
  update: (uid: string, id: string, patch: Partial<MoneySavingsGoal>) =>
    updateUserDoc(uid, 'moneySavingsGoals', id, serializeMoneySavingsGoalPatch(patch)),
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'moneySavingsGoals', id),
  recordEntry: async (
    uid: string,
    goal: MoneySavingsGoal,
    kind: MoneySavingsEntryKind,
    amount: number,
    dateKey: string,
    entryId: string,
    note?: string
  ): Promise<void> => {
    const cleanAmount = Math.min(1_000_000_000, roundMoney(amount));
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) return;

    const currentBalance = Math.max(0, roundMoney(goal.savedAmount));
    if (kind === 'withdraw' && cleanAmount > currentBalance) {
      throw new Error(
        `Cannot withdraw more than the current saved balance (${currentBalance}).`
      );
    }

    const delta = kind === 'add' ? cleanAmount : -cleanAmount;

    const firestore = getDb();
    const safeGoalId = sanitizeId(goal.id);
    const safeEntryId = sanitizeId(entryId);
    const path = `users/${uid}/moneySavingsEntries/${safeEntryId}`;

    try {
      const batch = writeBatch(firestore);
      batch.set(
        doc(firestore, 'users', uid, 'moneySavingsEntries', safeEntryId),
        cleanPayload({
          ownerId: uid,
          goalId: safeGoalId,
          kind,
          amount: cleanAmount,
          dateKey: dateKey.slice(0, 10),
          note: note && note.trim() ? note.trim().slice(0, 200) : undefined,
          createdAt: serverTimestamp(),
        })
      );
      batch.update(doc(firestore, 'users', uid, 'moneySavingsGoals', safeGoalId), {
        savedAmount: increment(delta),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};

function serializeMoneyDuePatch(patch: Partial<MoneyDueItem>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const has = (k: keyof MoneyDueItem) => Object.prototype.hasOwnProperty.call(patch, k);

  if (has('personName') && patch.personName !== undefined) {
    out.personName = patch.personName.trim().slice(0, 120) || 'Person';
  }
  if (has('direction') && patch.direction !== undefined) {
    out.direction = patch.direction === 'borrowed' ? 'borrowed' : 'lent';
  }
  if (has('amount') && patch.amount !== undefined) {
    out.amount = Math.max(0.01, Math.min(1_000_000_000, roundMoney(patch.amount)));
  }
  if (has('dateKey') && patch.dateKey !== undefined) {
    out.dateKey = patch.dateKey.slice(0, 10);
  }
  if (has('note')) {
    out.note = patch.note && patch.note.trim() ? patch.note.trim().slice(0, 300) : deleteField();
  }
  if (has('status') && patch.status !== undefined) {
    out.status = patch.status === 'settled' ? 'settled' : 'pending';
  }
  if (has('settledDate')) {
    out.settledDate =
      patch.settledDate && /^\d{4}-\d{2}-\d{2}$/.test(patch.settledDate)
        ? patch.settledDate.slice(0, 10)
        : deleteField();
  }

  return out;
}

export const fsMoneyDues = {
  create: (uid: string, item: MoneyDueItem) =>
    createUserDoc(uid, 'moneyDues', item.id, {
      personName: item.personName.trim().slice(0, 120) || 'Person',
      direction: item.direction === 'borrowed' ? 'borrowed' : 'lent',
      amount: Math.max(0.01, Math.min(1_000_000_000, roundMoney(item.amount))),
      dateKey: item.dateKey.slice(0, 10),
      note: item.note && item.note.trim() ? item.note.trim().slice(0, 300) : undefined,
      status: item.status === 'settled' ? 'settled' : 'pending',
      settledDate:
        item.status === 'settled' && item.settledDate && /^\d{4}-\d{2}-\d{2}$/.test(item.settledDate)
          ? item.settledDate.slice(0, 10)
          : undefined,
    }),
  update: (uid: string, id: string, patch: Partial<MoneyDueItem>) =>
    updateUserDoc(uid, 'moneyDues', id, serializeMoneyDuePatch(patch)),
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'moneyDues', id),
};

function serializeMoneyWishlistPatch(patch: Partial<MoneyWishlistItem>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const has = (k: keyof MoneyWishlistItem) => Object.prototype.hasOwnProperty.call(patch, k);

  if (has('name') && patch.name !== undefined) {
    out.name = patch.name.trim().slice(0, 160) || 'Wishlist item';
  }
  if (has('estimatedPrice') && patch.estimatedPrice !== undefined) {
    out.estimatedPrice = Math.max(
      0.01,
      Math.min(1_000_000_000, roundMoney(patch.estimatedPrice))
    );
  }
  if (has('link')) {
    const cleanLink = sanitizeMoneyLink(patch.link);
    out.link = cleanLink ? cleanLink : deleteField();
  }
  if (has('category') && patch.category !== undefined) {
    out.category = patch.category.trim().slice(0, 60) || 'Shopping';
  }
  if (has('priority') && patch.priority !== undefined) {
    out.priority = patch.priority;
  }
  if (has('notes')) {
    out.notes = patch.notes && patch.notes.trim() ? patch.notes.trim().slice(0, 1000) : deleteField();
  }
  if (has('status') && patch.status !== undefined) {
    out.status = patch.status;
  }
  if (has('dateAdded') && patch.dateAdded !== undefined) {
    out.dateAdded = patch.dateAdded.slice(0, 10);
  }
  if (has('boughtDate')) {
    out.boughtDate =
      patch.boughtDate && /^\d{4}-\d{2}-\d{2}$/.test(patch.boughtDate)
        ? patch.boughtDate.slice(0, 10)
        : deleteField();
  }
  if (has('savingsGoalId')) {
    out.savingsGoalId =
      patch.savingsGoalId && patch.savingsGoalId.trim()
        ? sanitizeId(patch.savingsGoalId)
        : deleteField();
  }
  if (has('expenseTxId')) {
    out.expenseTxId =
      patch.expenseTxId && patch.expenseTxId.trim()
        ? sanitizeId(patch.expenseTxId)
        : deleteField();
  }

  return out;
}

export const fsMoneyWishlist = {
  create: (uid: string, item: MoneyWishlistItem) => {
    const cleanLink = sanitizeMoneyLink(item.link);
    return createUserDoc(uid, 'moneyWishlist', item.id, {
      name: item.name.trim().slice(0, 160) || 'Wishlist item',
      estimatedPrice: Math.max(0.01, Math.min(1_000_000_000, roundMoney(item.estimatedPrice))),
      link: cleanLink,
      category: (item.category || '').trim().slice(0, 60) || 'Shopping',
      priority: item.priority,
      notes: item.notes && item.notes.trim() ? item.notes.trim().slice(0, 1000) : undefined,
      status: item.status,
      dateAdded: item.dateAdded.slice(0, 10),
      boughtDate:
        item.status === 'bought' && item.boughtDate && /^\d{4}-\d{2}-\d{2}$/.test(item.boughtDate)
          ? item.boughtDate.slice(0, 10)
          : undefined,
      savingsGoalId: item.savingsGoalId ? sanitizeId(item.savingsGoalId) : undefined,
      expenseTxId: item.expenseTxId ? sanitizeId(item.expenseTxId) : undefined,
    });
  },
  update: (uid: string, id: string, patch: Partial<MoneyWishlistItem>) =>
    updateUserDoc(uid, 'moneyWishlist', id, serializeMoneyWishlistPatch(patch)),
  remove: (uid: string, id: string) => deleteUserDoc(uid, 'moneyWishlist', id),
  moveToSavings: async (
    uid: string,
    item: MoneyWishlistItem,
    goal: MoneySavingsGoal
  ): Promise<void> => {
    const firestore = getDb();
    const safeItemId = sanitizeId(item.id);
    const safeGoalId = sanitizeId(goal.id);
    const path = `users/${uid}/moneyWishlist/${safeItemId}`;
    try {
      const batch = writeBatch(firestore);
      batch.set(
        doc(firestore, 'users', uid, 'moneySavingsGoals', safeGoalId),
        cleanPayload({
          ownerId: uid,
          title: goal.title.trim().slice(0, 160) || 'Savings Goal',
          targetAmount: Math.max(0.01, Math.min(1_000_000_000, roundMoney(goal.targetAmount))),
          savedAmount: Math.max(0, Math.min(1_000_000_000, roundMoney(goal.savedAmount))),
          wishlistItemId: safeItemId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      batch.update(doc(firestore, 'users', uid, 'moneyWishlist', safeItemId), {
        status: 'saving',
        savingsGoalId: safeGoalId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
  markBought: async (
    uid: string,
    item: MoneyWishlistItem,
    tx: MoneyTransaction,
    boughtDate: string
  ): Promise<void> => {
    const firestore = getDb();
    const safeItemId = sanitizeId(item.id);
    const safeTxId = sanitizeId(tx.id);
    const safeBoughtDate = boughtDate.slice(0, 10);
    const path = `users/${uid}/moneyWishlist/${safeItemId}`;
    try {
      const batch = writeBatch(firestore);
      batch.set(
        doc(firestore, 'users', uid, 'moneyTransactions', safeTxId),
        cleanPayload({
          ownerId: uid,
          type: 'expense',
          amount: Math.max(0.01, Math.min(1_000_000_000, roundMoney(tx.amount))),
          category: (tx.category || '').trim().slice(0, 60) || 'Shopping',
          note: tx.note && tx.note.trim() ? tx.note.trim().slice(0, 300) : undefined,
          dateKey: tx.dateKey.slice(0, 10),
          wishlistItemId: safeItemId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      batch.update(doc(firestore, 'users', uid, 'moneyWishlist', safeItemId), {
        status: 'bought',
        boughtDate: safeBoughtDate,
        expenseTxId: safeTxId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};

const FIRESTORE_IMPORT_COLLECTION_MAP: Record<BackupArrayCollectionKey, string> = {
  tasks: 'tasks',
  habits: 'habits',
  focusSessions: 'focusSessions',
  moodRatings: 'moodRatings',
  chapters: 'chapters',
  countdowns: 'countdowns',
  bodyLogs: 'bodyLogs',
  journalDocs: 'journalDocs',
  journalStats: 'journalStats',
  yearlyThemes: 'yearlyThemes',
  visionGoals: 'visionGoals',
  moneyTransactions: 'moneyTransactions',
  moneySavingsGoals: 'moneySavingsGoals',
  moneySavingsEntries: 'moneySavingsEntries',
  moneyDues: 'moneyDues',
  moneyWishlist: 'moneyWishlist',
};

const SINGLETON_FIRESTORE_COLLECTION_MAP: Partial<Record<BackupSingletonKey, string>> = {
  settings: 'appSettings',
  focusSettings: 'focusSettings',
  lifeProfile: 'lifeProfiles',
  areaSettings: 'areaSettings',
  bodySettings: 'bodySettings',
  moneySettings: 'moneySettings',
};

function resolveImportDocId(key: BackupArrayCollectionKey, item: { id: string }): string {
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
  return /^[a-zA-Z0-9_-]{1,128}$/.test(item.id) ? item.id : sanitizeId(item.id);
}

function buildImportCreatePayload(
  uid: string,
  key: BackupArrayCollectionKey,
  item: unknown
): Record<string, unknown> {
  switch (key) {
    case 'tasks': {
      const t = item as TaskItem;
      return cleanPayload({
        ownerId: uid,
        title: t.title.trim().slice(0, 300),
        category: t.category?.trim() ? t.category.trim().slice(0, 60) : undefined,
        priority: t.priority,
        prioritySource: t.prioritySource === 'auto' ? 'auto' : 'user',
        priorityAutoPrev: t.priorityAutoPrev,
        priorityAutoReason: t.priorityAutoReason ? t.priorityAutoReason.slice(0, 160) : undefined,
        priorityAutoLocked: t.priorityAutoLocked ? true : undefined,
        dueDate: t.dueDate ? t.dueDate.slice(0, 20) : undefined,
        dueTime: t.dueTime ? t.dueTime.slice(0, 10) : undefined,
        deadlineDate: t.deadlineDate ? t.deadlineDate.slice(0, 20) : undefined,
        deadlineTime: t.deadlineTime ? t.deadlineTime.slice(0, 10) : undefined,
        completed: Boolean(t.completed),
        details: t.details ? t.details.slice(0, 4000) : undefined,
        subtasks:
          t.subtasks && t.subtasks.length > 0
            ? t.subtasks.slice(0, 30).map((st) => ({
                id: st.id.slice(0, 128),
                title: st.title.trim().slice(0, 240),
                completed: Boolean(st.completed),
              }))
            : undefined,
        repeat: t.repeat && t.repeat !== 'none' ? t.repeat : undefined,
        repeatWeekdays:
          t.repeat === 'custom' && t.repeatWeekdays && t.repeatWeekdays.length > 0
            ? t.repeatWeekdays.slice(0, 7)
            : undefined,
        recurrenceChildId: t.recurrenceChildId ? t.recurrenceChildId.slice(0, 128) : undefined,
        durationMinutes:
          typeof t.durationMinutes === 'number' && Number.isFinite(t.durationMinutes)
            ? Math.max(1, Math.min(1440, Math.round(t.durationMinutes)))
            : undefined,
        reminderOffset:
          t.reminderOffset && t.reminderOffset !== 'default' ? t.reminderOffset : undefined,
        pinned: t.pinned ? true : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    case 'habits': {
      const h = item as HabitItem;
      return cleanPayload({
        ownerId: uid,
        name: h.name.trim().slice(0, 160),
        category: h.category.trim().slice(0, 60),
        targetDaysPerWeek: Math.max(1, Math.min(7, Math.round(h.targetDaysPerWeek))),
        completedDays: h.completedDays.slice(0, 7).map((v) => Boolean(v)),
        completedDates: (h.completedDates ?? []).slice(-400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    case 'focusSessions': {
      const f = item as FocusSession;
      return cleanPayload({
        ownerId: uid,
        label: f.label.trim().slice(0, 200) || 'Focus session',
        minutes: Math.max(1, Math.min(600, Math.round(f.minutes))),
        dateKey: f.dateKey.slice(0, 10),
        completedAt: f.completedAt.slice(0, 64),
        type: f.type,
        status: f.status,
        mode: f.mode,
        startedAt: f.startedAt ? f.startedAt.slice(0, 64) : undefined,
        plannedMinutes:
          typeof f.plannedMinutes === 'number'
            ? Math.max(1, Math.min(600, Math.round(f.plannedMinutes)))
            : undefined,
        note: f.note && f.note.trim() ? f.note.trim().slice(0, 1000) : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    case 'moodRatings': {
      const m = item as MoodRatingRecord;
      return {
        ownerId: uid,
        dateKey: m.dateKey.slice(0, 10),
        rating: normalizeMoodRating(m.rating),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    }
    case 'chapters': {
      const c = item as ChapterItem;
      return {
        ownerId: uid,
        ...sanitizeChapterFields(c),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    }
    case 'countdowns': {
      const cd = item as CountdownItem;
      return {
        ownerId: uid,
        title: cd.title.trim().slice(0, 160),
        targetDate: cd.targetDate.slice(0, 10),
        icon: cd.icon,
        pinned: Boolean(cd.pinned),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    }
    case 'bodyLogs': {
      const b = item as BodyLogEntry;
      const clean = sanitizeBodyLogEntry(b) ?? b;
      return cleanPayload({
        ownerId: uid,
        dateKey: clean.dateKey.slice(0, 10),
        source: clean.source === 'sync' ? 'sync' : 'manual',
        steps: clean.steps,
        walkMinutes: clean.walkMinutes,
        sleepHours: clean.sleepHours,
        weight: clean.weight,
        waterGlasses: clean.waterGlasses,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    case 'journalDocs': {
      const d = item as JournalDocConnection;
      return cleanPayload({
        ownerId: uid,
        year: Math.max(1900, Math.min(2200, Math.round(d.year))),
        docId: d.docId.trim().slice(0, 200),
        docUrl: d.docUrl?.trim() ? d.docUrl.trim().slice(0, 500) : undefined,
        docTitle: d.docTitle?.trim() ? d.docTitle.trim().slice(0, 300) : undefined,
        lastSyncedAt: d.lastSyncedAt?.trim() ? d.lastSyncedAt.trim().slice(0, 64) : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    case 'journalStats': {
      const s = item as JournalDayStat;
      return cleanPayload({
        ownerId: uid,
        dateKey: s.dateKey.slice(0, 10),
        year: Math.max(1900, Math.min(2200, Math.round(s.year))),
        words: Math.max(0, Math.min(500_000, Math.round(s.words))),
        letters: Math.max(0, Math.min(2_500_000, Math.round(s.letters))),
        characters: Math.max(0, Math.min(5_000_000, Math.round(s.characters))),
        paragraphs: Math.max(0, Math.min(50_000, Math.round(s.paragraphs))),
        docId: s.docId ? s.docId.slice(0, 200) : undefined,
        tabId: s.tabId ? s.tabId.slice(0, 128) : undefined,
        headingId: s.headingId ? s.headingId.slice(0, 200) : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    case 'yearlyThemes': {
      const yt = item as YearlyTheme;
      const color: ChapterColorId = VALID_CHAPTER_COLORS.includes(yt.color)
        ? yt.color
        : DEFAULT_CHAPTER_COLOR;
      return {
        ownerId: uid,
        year: Math.max(1900, Math.min(2200, Math.round(yt.year))),
        phrase: yt.phrase.trim().slice(0, 120),
        description: yt.description.trim().slice(0, 240),
        color,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    }
    case 'visionGoals': {
      const vg = item as VisionGoal;
      const cleanMilestones = (vg.milestones ?? [])
        .filter((m) => m.title && m.title.trim())
        .slice(0, 25)
        .map((m) => ({
          id: m.id.slice(0, 128),
          title: m.title.trim().slice(0, 200),
          completed: Boolean(m.completed),
        }));
      return cleanPayload({
        ownerId: uid,
        title: vg.title.trim().slice(0, 200),
        note: vg.note?.trim() ? vg.note.trim().slice(0, 2000) : undefined,
        areaId: vg.areaId,
        emoji: vg.emoji.trim().slice(0, 16) || '🎯',
        status: vg.status,
        horizon: vg.horizon,
        order: Math.max(0, Math.min(1_000_000, Math.round(vg.order))),
        milestones: cleanMilestones.length > 0 ? cleanMilestones : undefined,
        completedAt:
          vg.completedAt && /^\d{4}-\d{2}-\d{2}$/.test(vg.completedAt)
            ? vg.completedAt.slice(0, 10)
            : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    case 'moneyTransactions': {
      const tx = item as MoneyTransaction;
      return cleanPayload({
        ownerId: uid,
        type: tx.type === 'income' ? 'income' : 'expense',
        amount: Math.max(0.01, Math.min(1_000_000_000, roundMoney(tx.amount))),
        category: tx.category.trim().slice(0, 60) || 'Other',
        note: tx.note?.trim() ? tx.note.trim().slice(0, 300) : undefined,
        dateKey: tx.dateKey.slice(0, 10),
        wishlistItemId: tx.wishlistItemId ? sanitizeId(tx.wishlistItemId) : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    case 'moneySavingsGoals': {
      const g = item as MoneySavingsGoal;
      return cleanPayload({
        ownerId: uid,
        title: g.title.trim().slice(0, 160) || 'Savings Goal',
        targetAmount: Math.max(0.01, Math.min(1_000_000_000, roundMoney(g.targetAmount))),
        savedAmount: Math.max(0, Math.min(1_000_000_000, roundMoney(g.savedAmount))),
        targetDate:
          g.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(g.targetDate)
            ? g.targetDate.slice(0, 10)
            : undefined,
        monthlySavingAmount:
          g.monthlySavingAmount !== undefined &&
          Number.isFinite(g.monthlySavingAmount) &&
          g.monthlySavingAmount > 0
            ? Math.min(1_000_000_000, roundMoney(g.monthlySavingAmount))
            : undefined,
        wishlistItemId: g.wishlistItemId ? sanitizeId(g.wishlistItemId) : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    case 'moneySavingsEntries': {
      const e = item as {
        id: string;
        goalId: string;
        kind: MoneySavingsEntryKind;
        amount: number;
        dateKey: string;
        note?: string;
      };
      return cleanPayload({
        ownerId: uid,
        goalId: /^[a-zA-Z0-9_-]{1,128}$/.test(e.goalId) ? e.goalId : sanitizeId(e.goalId),
        kind: e.kind === 'withdraw' ? 'withdraw' : 'add',
        amount: Math.max(0.01, Math.min(1_000_000_000, roundMoney(e.amount))),
        dateKey: e.dateKey.slice(0, 10),
        note: e.note?.trim() ? e.note.trim().slice(0, 200) : undefined,
        createdAt: serverTimestamp(),
      });
    }
    case 'moneyDues': {
      const d = item as MoneyDueItem;
      return cleanPayload({
        ownerId: uid,
        personName: d.personName.trim().slice(0, 120) || 'Person',
        direction: d.direction === 'borrowed' ? 'borrowed' : 'lent',
        amount: Math.max(0.01, Math.min(1_000_000_000, roundMoney(d.amount))),
        dateKey: d.dateKey.slice(0, 10),
        note: d.note?.trim() ? d.note.trim().slice(0, 300) : undefined,
        status: d.status === 'settled' ? 'settled' : 'pending',
        settledDate:
          d.status === 'settled' && d.settledDate && /^\d{4}-\d{2}-\d{2}$/.test(d.settledDate)
            ? d.settledDate.slice(0, 10)
            : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    case 'moneyWishlist': {
      const w = item as MoneyWishlistItem;
      const cleanLink = sanitizeMoneyLink(w.link);
      return cleanPayload({
        ownerId: uid,
        name: w.name.trim().slice(0, 160) || 'Wishlist item',
        estimatedPrice: Math.max(0.01, Math.min(1_000_000_000, roundMoney(w.estimatedPrice))),
        link: cleanLink,
        category: w.category.trim().slice(0, 60) || 'Shopping',
        priority: w.priority,
        notes: w.notes?.trim() ? w.notes.trim().slice(0, 1000) : undefined,
        status: w.status,
        dateAdded: w.dateAdded.slice(0, 10),
        boughtDate:
          w.status === 'bought' && w.boughtDate && /^\d{4}-\d{2}-\d{2}$/.test(w.boughtDate)
            ? w.boughtDate.slice(0, 10)
            : undefined,
        savingsGoalId: w.savingsGoalId ? sanitizeId(w.savingsGoalId) : undefined,
        expenseTxId: w.expenseTxId ? sanitizeId(w.expenseTxId) : undefined,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }
}

function buildSingletonCreatePayload(
  uid: string,
  key: BackupSingletonKey,
  value: unknown
): Record<string, unknown> | null {
  switch (key) {
    case 'lifeProfile': {
      const p = value as LifeProfileSettings;
      return {
        ownerId: uid,
        birthDate: p.birthDate.slice(0, 10),
        lifeExpectancy: Math.max(1, Math.min(150, Math.round(p.lifeExpectancy))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    }
    case 'areaSettings': {
      const a = value as AreaSettings;
      const safeMap: Record<string, string> = {};
      let count = 0;
      for (const [k, v] of Object.entries(a.categoryAreaMap || {})) {
        if (count >= 50) break;
        const cleanKey = k.trim().slice(0, 60);
        if (cleanKey && v) {
          safeMap[cleanKey] = v;
          count += 1;
        }
      }
      return {
        ownerId: uid,
        studyWeeklyGoalHours: Math.max(1, Math.min(80, Math.round(a.studyWeeklyGoalHours || 10))),
        categoryAreaMap: safeMap,
        journalOpenedDates: Array.from(new Set(a.journalOpenedDates || []))
          .map((d) => d.slice(0, 10))
          .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
          .sort()
          .slice(-120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    }
    case 'bodySettings': {
      const validated = validateBodySettings(value);
      return {
        ownerId: uid,
        dailyStepsGoal: validated.dailyStepsGoal,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    }
    case 'settings': {
      const synced = extractSyncedAppSettings(value);
      return {
        ownerId: uid,
        ...synced,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    }
    case 'focusSettings': {
      const validated = validateFocusSettings(value);
      return {
        ownerId: uid,
        pomodoroWorkMinutes: validated.pomodoroWorkMinutes,
        pomodoroShortBreakMinutes: validated.pomodoroShortBreakMinutes,
        pomodoroLongBreakMinutes: validated.pomodoroLongBreakMinutes,
        pomodoroLongBreakInterval: validated.pomodoroLongBreakInterval,
        pomodoroAutoStartNext: validated.pomodoroAutoStartNext,
        customMinutes: validated.customMinutes,
        chimeVolume: validated.chimeVolume,
        pomodoroCompletedInCycle: validated.pomodoroCompletedInCycle,
        activeSession: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    }
    case 'moneySettings': {
      const validated = validateMoneySettings(value);
      return {
        ownerId: uid,
        currencySymbol: validated.currencySymbol,
        categories: validated.categories,
        monthlyOverallLimit: validated.monthlyOverallLimit,
        categoryBudgets: validated.categoryBudgets,
        coolingOffDays: validated.coolingOffDays,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    }
    default:
      return null;
  }
}

interface QueuedDocWrite {
  collectionName: string;
  docId: string;
  payload: Record<string, unknown>;
}

interface QueuedDocDelete {
  collectionName: string;
  docId: string;
}

/**
 * Imports a validated Cadence backup preview into Firestore in bounded batches (<= 400 ops per batch).
 * Enforces MERGE by default (keeps existing document IDs) and optionally overwrites duplicates
 * via delete-then-create phases so immutable and affectedKeys-restricted collections comply with rules.
 */
export async function importWorkspaceBackupToFirestore(
  uid: string,
  preview: BackupImportPreview,
  options: {
    overwriteDuplicates: boolean;
    existingFocusDailyGoal?: number;
    existingFocusDailyGoalStored?: boolean;
    onProgress?: (progress: BackupImportProgress) => void;
    onApplyLocalAppSettings?: (
      settingsValue: unknown,
      shouldApply: boolean
    ) => void;
    onApplyLocalFocusSettings?: (
      focusSettingsValue: FocusSettings,
      shouldApply: boolean
    ) => void;
    onApplyLocalFocusDailyGoal?: (
      dailyGoalMinutes: number,
      shouldApply: boolean
    ) => void;
  }
): Promise<BackupImportSummary> {
  const firestore = getDb();
  const CHUNK_SIZE = 400;
  const { overwriteDuplicates, onProgress } = options;

  const reportProgress = (
    phase: BackupImportProgress['phase'],
    completedOps: number,
    totalOps: number
  ) => {
    if (!onProgress) return;
    const safeTotal = Math.max(1, totalOps);
    const percent =
      totalOps === 0 ? 100 : Math.min(100, Math.round((completedOps / safeTotal) * 100));
    onProgress({ phase, completedOps, totalOps, percent });
  };

  reportProgress('preparing', 0, 1);

  const deletesQueue: QueuedDocDelete[] = [];
  const tierAWrites: QueuedDocWrite[] = [];
  const tierBWrites: QueuedDocWrite[] = [];
  const summaryCollections: BackupCollectionSummaryItem[] = [];

  let createdCount = 0;
  let overwrittenCount = 0;
  let keptExistingCount = 0;
  let skippedInvalidCount = 0;

  // Query authoritative existing doc IDs for every collection that has valid incoming items,
  // plus moneySavingsGoals whenever moneySavingsEntries has incoming items.
  const needsSavingsGoalsCheck = preview.collections.some(
    (c) => c.key === 'moneySavingsEntries' && c.validCount > 0
  );
  const existingIdsByKey = new Map<BackupArrayCollectionKey, Set<string>>();

  for (const colPreview of preview.collections) {
    if (
      colPreview.validCount === 0 &&
      !(colPreview.key === 'moneySavingsGoals' && needsSavingsGoalsCheck)
    ) {
      continue;
    }
    const fsColName = FIRESTORE_IMPORT_COLLECTION_MAP[colPreview.key];
    const path = `users/${uid}/${fsColName}`;
    try {
      const snap = await getDocs(
        query(collection(firestore, 'users', uid, fsColName), where('ownerId', '==', uid))
      );
      existingIdsByKey.set(
        colPreview.key,
        new Set(snap.docs.map((d) => d.id))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  // Query singleton existence in Firestore
  const singletonExistsMap = new Map<BackupSingletonKey, boolean>();
  for (const singleton of preview.singletons) {
    const fsCol = SINGLETON_FIRESTORE_COLLECTION_MAP[singleton.key];
    if (!singleton.present || !singleton.valid || !fsCol) continue;
    const path = `users/${uid}/${fsCol}/default`;
    try {
      const snap = await getDoc(doc(firestore, 'users', uid, fsCol, 'default'));
      singletonExistsMap.set(singleton.key, snap.exists());
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  // Handle singletons
  let pendingAppSettingsApply: { value: unknown } | null = null;
  let pendingFocusSettingsApply: { value: FocusSettings } | null = null;
  let pendingFocusDailyGoalApply: { value: number } | null = null;
  for (const singleton of preview.singletons) {
    if (!singleton.present) continue;
    if (!singleton.valid || singleton.value === undefined) {
      skippedInvalidCount += 1;
      summaryCollections.push({
        key: singleton.key,
        label: singleton.label,
        created: 0,
        overwritten: 0,
        keptExisting: 0,
        skippedInvalid: 1,
      });
      continue;
    }

    if (singleton.key === 'settings') {
      const existsInCloud = singletonExistsMap.get('settings') ?? false;
      const payload = buildSingletonCreatePayload(uid, 'settings', singleton.value);
      let created = 0;
      let overwritten = 0;
      let keptExisting = 0;
      const shouldApply = overwriteDuplicates || !existsInCloud;

      if (!existsInCloud) {
        if (payload) {
          tierAWrites.push({ collectionName: 'appSettings', docId: 'default', payload });
        }
        created = 1;
      } else if (overwriteDuplicates) {
        deletesQueue.push({ collectionName: 'appSettings', docId: 'default' });
        if (payload) {
          tierAWrites.push({ collectionName: 'appSettings', docId: 'default', payload });
        }
        overwritten = 1;
      } else {
        keptExisting = 1;
      }

      if (shouldApply) {
        pendingAppSettingsApply = { value: singleton.value };
      }

      createdCount += created;
      overwrittenCount += overwritten;
      keptExistingCount += keptExisting;
      summaryCollections.push({
        key: singleton.key,
        label: singleton.label,
        created,
        overwritten,
        keptExisting,
        skippedInvalid: 0,
      });
      continue;
    }

    if (singleton.key === 'focusDailyGoal') {
      const hasExisting =
        options.existingFocusDailyGoalStored ??
        (options.existingFocusDailyGoal !== undefined &&
          options.existingFocusDailyGoal !== DEFAULT_FOCUS_DAILY_GOAL);
      const shouldApply = overwriteDuplicates || !hasExisting;
      if (shouldApply) {
        pendingFocusDailyGoalApply = { value: validateFocusDailyGoal(singleton.value) };
      }
      const created = !hasExisting ? 1 : 0;
      const overwritten = hasExisting && overwriteDuplicates ? 1 : 0;
      const keptExisting = hasExisting && !overwriteDuplicates ? 1 : 0;
      createdCount += created;
      overwrittenCount += overwritten;
      keptExistingCount += keptExisting;
      summaryCollections.push({
        key: singleton.key,
        label: singleton.label,
        created,
        overwritten,
        keptExisting,
        skippedInvalid: 0,
      });
      continue;
    }

    const fsCol = SINGLETON_FIRESTORE_COLLECTION_MAP[singleton.key];
    if (!fsCol) continue;
    const existsInCloud = singletonExistsMap.get(singleton.key) ?? false;
    const payload = buildSingletonCreatePayload(uid, singleton.key, singleton.value);
    if (!payload) continue;

    let created = 0;
    let overwritten = 0;
    let keptExisting = 0;

    if (!existsInCloud) {
      tierAWrites.push({ collectionName: fsCol, docId: 'default', payload });
      created = 1;
    } else if (overwriteDuplicates) {
      deletesQueue.push({ collectionName: fsCol, docId: 'default' });
      tierAWrites.push({ collectionName: fsCol, docId: 'default', payload });
      overwritten = 1;
    } else {
      keptExisting = 1;
    }

    if (singleton.key === 'focusSettings' && (!existsInCloud || overwriteDuplicates)) {
      pendingFocusSettingsApply = {
        value: {
          ...validateFocusSettings(singleton.value),
          activeSession: null,
        },
      };
    }

    createdCount += created;
    overwrittenCount += overwritten;
    keptExistingCount += keptExisting;
    summaryCollections.push({
      key: singleton.key,
      label: singleton.label,
      created,
      overwritten,
      keptExisting,
      skippedInvalid: 0,
    });
  }

  // Track available savings goal IDs for foreign-key rule validation on moneySavingsEntries
  const availableGoalIds = new Set<string>(
    existingIdsByKey.get('moneySavingsGoals') ?? []
  );

  // Process array collections (moneySavingsGoals precedes moneySavingsEntries in preview.collections)
  for (const colPreview of preview.collections as Array<BackupCollectionPreview<{ id: string }>>) {
    const fsColName = FIRESTORE_IMPORT_COLLECTION_MAP[colPreview.key];
    const existingSet = existingIdsByKey.get(colPreview.key) ?? new Set<string>();
    const targetQueue =
      colPreview.key === 'moneySavingsEntries' || colPreview.key === 'moneyWishlist'
        ? tierBWrites
        : tierAWrites;

    let created = 0;
    let overwritten = 0;
    let keptExisting = 0;
    let extraSkipped = 0;

    for (const item of colPreview.validItems) {
      const docId = resolveImportDocId(colPreview.key, item);
      const existsInCloud = existingSet.has(docId);

      if (colPreview.key === 'moneySavingsEntries') {
        const entry = item as { id: string; goalId?: string };
        const goalId = typeof entry.goalId === 'string' ? entry.goalId : '';
        const safeGoalId = /^[a-zA-Z0-9_-]{1,128}$/.test(goalId)
          ? goalId
          : sanitizeId(goalId);
        if (!goalId || !availableGoalIds.has(safeGoalId)) {
          extraSkipped += 1;
          continue;
        }
      }

      if (existsInCloud) {
        if (!overwriteDuplicates) {
          keptExisting += 1;
          continue;
        }
        deletesQueue.push({ collectionName: fsColName, docId });
        overwritten += 1;
      } else {
        created += 1;
      }

      if (colPreview.key === 'moneySavingsGoals') {
        availableGoalIds.add(docId);
      }

      targetQueue.push({
        collectionName: fsColName,
        docId,
        payload: buildImportCreatePayload(uid, colPreview.key, item),
      });
    }

    const totalSkipped = colPreview.invalidCount + extraSkipped;
    createdCount += created;
    overwrittenCount += overwritten;
    keptExistingCount += keptExisting;
    skippedInvalidCount += totalSkipped;

    if (colPreview.totalCount > 0) {
      summaryCollections.push({
        key: colPreview.key,
        label: colPreview.label,
        created,
        overwritten,
        keptExisting,
        skippedInvalid: totalSkipped,
      });
    }
  }

  const totalOps =
    deletesQueue.length +
    tierAWrites.length +
    tierBWrites.length;

  let completedOps = 0;
  reportProgress(deletesQueue.length > 0 ? 'clearing-overwrites' : 'writing', 0, totalOps);

  // Phase 1: Delete overwritten documents in batches
  for (let i = 0; i < deletesQueue.length; i += CHUNK_SIZE) {
    const slice = deletesQueue.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(firestore);
    for (const delOp of slice) {
      batch.delete(doc(firestore, 'users', uid, delOp.collectionName, delOp.docId));
    }
    try {
      await batch.commit();
    } catch (error) {
      const sample = slice[0];
      handleFirestoreError(
        error,
        OperationType.DELETE,
        sample ? `users/${uid}/${sample.collectionName}/${sample.docId}` : `users/${uid}`
      );
    }
    completedOps += slice.length;
    reportProgress('clearing-overwrites', completedOps, totalOps);
  }

  // Phase 2A: Create primary collections & singletons
  for (let i = 0; i < tierAWrites.length; i += CHUNK_SIZE) {
    const slice = tierAWrites.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(firestore);
    for (const writeOp of slice) {
      batch.set(
        doc(firestore, 'users', uid, writeOp.collectionName, writeOp.docId),
        writeOp.payload
      );
    }
    try {
      await batch.commit();
    } catch (error) {
      const sample = slice[0];
      handleFirestoreError(
        error,
        OperationType.CREATE,
        sample ? `users/${uid}/${sample.collectionName}/${sample.docId}` : `users/${uid}`
      );
    }
    completedOps += slice.length;
    reportProgress('writing', completedOps, totalOps);
  }

  // Phase 2B: Create dependent collections (moneySavingsEntries & moneyWishlist)
  for (let i = 0; i < tierBWrites.length; i += CHUNK_SIZE) {
    const slice = tierBWrites.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(firestore);
    for (const writeOp of slice) {
      batch.set(
        doc(firestore, 'users', uid, writeOp.collectionName, writeOp.docId),
        writeOp.payload
      );
    }
    try {
      await batch.commit();
    } catch (error) {
      const sample = slice[0];
      handleFirestoreError(
        error,
        OperationType.CREATE,
        sample ? `users/${uid}/${sample.collectionName}/${sample.docId}` : `users/${uid}`
      );
    }
    completedOps += slice.length;
    reportProgress('writing', completedOps, totalOps);
  }

  // Phase 3: Apply synced settings callbacks
  if (pendingAppSettingsApply && options.onApplyLocalAppSettings) {
    options.onApplyLocalAppSettings(pendingAppSettingsApply.value, true);
  }
  if (pendingFocusSettingsApply && options.onApplyLocalFocusSettings) {
    options.onApplyLocalFocusSettings(pendingFocusSettingsApply.value, true);
  }
  if (pendingFocusDailyGoalApply && options.onApplyLocalFocusDailyGoal) {
    options.onApplyLocalFocusDailyGoal(pendingFocusDailyGoalApply.value, true);
  }
  reportProgress('finalizing', totalOps, totalOps);

  return {
    overwriteDuplicates,
    createdCount,
    overwrittenCount,
    keptExistingCount,
    skippedInvalidCount,
    collections: summaryCollections,
  };
}

/**
 * Complete list of Firestore user data subcollections deleted by Reset Workspace.
 * Intentionally excludes `appSettings` (Reset Settings handles settings separately)
 * and does NOT delete the `users/{uid}` root profile document.
 */
export const WORKSPACE_RESET_COLLECTION_NAMES = [
  // Dependent collections first
  'moneySavingsEntries',
  'moneyWishlist',
  // Current workspace data collections (25 total, including dependents above)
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
  'moneyDues',
  // Legacy collections (9 total)
  'lifeChapters',
  'journalEntries',
  'reviewSuggestions',
  'activityLogs',
  'people',
  'peopleSuggestions',
  'commitments',
  'timelineEvents',
  'vaultItems',
] as const;

/**
 * Deletes every document across all 34 user data & legacy subcollections in
 * bounded batches (<= 400 ops per writeBatch) and resets the `scratchpad`
 * field on `users/{uid}` to `''`. Safe and idempotent to re-run after partial failures.
 */
export async function resetUserWorkspaceInFirestore(
  uid: string,
  options?: {
    onProgress?: (progress: WorkspaceResetProgress) => void;
  }
): Promise<{ deletedDocsCount: number; clearedScratchpad: boolean }> {
  const firestore = getDb();
  const CHUNK_SIZE = 400;
  const onProgress = options?.onProgress;

  const reportProgress = (
    phase: WorkspaceResetProgress['phase'],
    completedOps: number,
    totalOps: number,
    collectionName?: string
  ) => {
    if (!onProgress) return;
    const safeTotal = Math.max(1, totalOps);
    const percent =
      totalOps === 0 ? 100 : Math.min(100, Math.round((completedOps / safeTotal) * 100));
    onProgress({
      phase,
      collectionName,
      completedOps,
      totalOps,
      percent,
    });
  };

  reportProgress('collecting', 0, WORKSPACE_RESET_COLLECTION_NAMES.length + 1);

  const docsToDelete: Array<{
    collectionName: string;
    docId: string;
    ref: DocumentReference;
  }> = [];

  for (let i = 0; i < WORKSPACE_RESET_COLLECTION_NAMES.length; i += 1) {
    const colName = WORKSPACE_RESET_COLLECTION_NAMES[i];
    const path = `users/${uid}/${colName}`;
    reportProgress('collecting', i, WORKSPACE_RESET_COLLECTION_NAMES.length + 1, colName);
    try {
      const snap = await getDocs(
        query(collection(firestore, 'users', uid, colName), where('ownerId', '==', uid))
      );
      for (const d of snap.docs) {
        docsToDelete.push({
          collectionName: colName,
          docId: d.id,
          ref: d.ref,
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  let needsScratchpadClear = false;
  const userProfilePath = `users/${uid}`;
  try {
    const userSnap = await getDoc(doc(firestore, 'users', uid));
    if (userSnap.exists()) {
      const data = userSnap.data() as Record<string, unknown> | undefined;
      if (typeof data?.scratchpad === 'string' && data.scratchpad.length > 0) {
        needsScratchpadClear = true;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userProfilePath);
  }

  const totalOps = docsToDelete.length + (needsScratchpadClear ? 1 : 0);
  if (totalOps === 0) {
    reportProgress('finalizing', 1, 1);
    return { deletedDocsCount: 0, clearedScratchpad: false };
  }

  let completedOps = 0;
  reportProgress('deleting', 0, totalOps);

  for (let i = 0; i < docsToDelete.length; i += CHUNK_SIZE) {
    const slice = docsToDelete.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(firestore);
    for (const item of slice) {
      batch.delete(item.ref);
    }
    try {
      await batch.commit();
    } catch (error) {
      const sample = slice[0];
      handleFirestoreError(
        error,
        OperationType.DELETE,
        sample ? `users/${uid}/${sample.collectionName}/${sample.docId}` : userProfilePath
      );
    }
    completedOps += slice.length;
    reportProgress('deleting', completedOps, totalOps, slice[0]?.collectionName);
  }

  if (needsScratchpadClear) {
    try {
      await updateDoc(doc(firestore, 'users', uid), {
        scratchpad: '',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userProfilePath);
    }
    completedOps += 1;
  }

  reportProgress('finalizing', totalOps, totalOps);
  return {
    deletedDocsCount: docsToDelete.length,
    clearedScratchpad: needsScratchpadClear,
  };
}
