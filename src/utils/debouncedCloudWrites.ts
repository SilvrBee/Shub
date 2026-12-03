export interface DebouncedWriteQueue {
  schedule: (key: string, delayMs: number, operation: () => void) => void;
  flush: () => number;
  cancelKey: (key: string) => void;
  cancelAll: () => void;
  hasPending: () => boolean;
  pendingCount: () => number;
}

interface PendingWriteEntry {
  timerId: ReturnType<typeof setTimeout>;
  operation: () => void;
}

export function createDebouncedWriteQueue(): DebouncedWriteQueue {
  const pending = new Map<string, PendingWriteEntry>();

  const schedule = (key: string, delayMs: number, operation: () => void) => {
    const existing = pending.get(key);
    if (existing) {
      clearTimeout(existing.timerId);
      pending.delete(key);
    }

    const timerId = setTimeout(() => {
      pending.delete(key);
      operation();
    }, delayMs);

    pending.set(key, { timerId, operation });
  };

  const flush = (): number => {
    if (pending.size === 0) {
      return 0;
    }

    const entries = Array.from(pending.values());
    pending.clear();
    for (const entry of entries) {
      clearTimeout(entry.timerId);
    }

    for (const entry of entries) {
      entry.operation();
    }

    return entries.length;
  };

  const cancelKey = (key: string) => {
    const existing = pending.get(key);
    if (!existing) return;
    clearTimeout(existing.timerId);
    pending.delete(key);
  };

  const cancelAll = () => {
    for (const entry of pending.values()) {
      clearTimeout(entry.timerId);
    }
    pending.clear();
  };

  return {
    schedule,
    flush,
    cancelKey,
    cancelAll,
    hasPending: () => pending.size > 0,
    pendingCount: () => pending.size,
  };
}

export interface VisibilityEventSource {
  visibilityState: DocumentVisibilityState;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
}

export interface WindowLifecycleEventSource {
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
}

export interface PageLifecycleTargets {
  doc?: VisibilityEventSource | null;
  win?: WindowLifecycleEventSource | null;
}

export function attachPendingWriteFlushListeners(
  onFlush: () => void,
  targets?: PageLifecycleTargets
): () => void {
  const doc =
    targets?.doc !== undefined
      ? targets.doc
      : typeof document !== 'undefined'
        ? document
        : null;
  const win =
    targets?.win !== undefined
      ? targets.win
      : typeof window !== 'undefined'
        ? window
        : null;

  const handleVisibilityChange = () => {
    if (doc?.visibilityState === 'hidden') {
      onFlush();
    }
  };

  const handlePageHide = () => {
    onFlush();
  };

  const handleBeforeUnload = () => {
    onFlush();
  };

  doc?.addEventListener('visibilitychange', handleVisibilityChange);
  win?.addEventListener('pagehide', handlePageHide);
  win?.addEventListener('beforeunload', handleBeforeUnload);

  return () => {
    doc?.removeEventListener('visibilitychange', handleVisibilityChange);
    win?.removeEventListener('pagehide', handlePageHide);
    win?.removeEventListener('beforeunload', handleBeforeUnload);
  };
}
