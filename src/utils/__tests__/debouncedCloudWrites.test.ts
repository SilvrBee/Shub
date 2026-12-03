import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attachPendingWriteFlushListeners,
  createDebouncedWriteQueue,
  VisibilityEventSource,
  WindowLifecycleEventSource,
} from '../debouncedCloudWrites';
import { executeCloudWrite } from '../cloudWrite';

function createMockEventTarget() {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  const addEventListener = vi.fn(
    (type: string, listener: EventListenerOrEventListenerObject) => {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    }
  );

  const removeEventListener = vi.fn(
    (type: string, listener: EventListenerOrEventListenerObject) => {
      listeners.get(type)?.delete(listener);
    }
  );

  const dispatch = (type: string) => {
    const set = listeners.get(type);
    if (!set) return;
    for (const listener of Array.from(set)) {
      if (typeof listener === 'function') {
        listener({ type } as Event);
      } else {
        listener.handleEvent({ type } as Event);
      }
    }
  };

  const listenerCount = (type: string) => listeners.get(type)?.size ?? 0;

  return { addEventListener, removeEventListener, dispatch, listenerCount };
}

describe('createDebouncedWriteQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does nothing when flush is called with no pending edits', () => {
    const queue = createDebouncedWriteQueue();
    const writeSpy = vi.fn();

    expect(queue.hasPending()).toBe(false);
    expect(queue.flush()).toBe(0);
    expect(writeSpy).not.toHaveBeenCalled();
  });

  it('flushes a pending edit immediately when document visibilitychange becomes hidden', () => {
    const queue = createDebouncedWriteQueue();
    const docTarget = createMockEventTarget();
    const doc: VisibilityEventSource & typeof docTarget = {
      ...docTarget,
      visibilityState: 'visible',
    };
    const winTarget = createMockEventTarget();

    const detach = attachPendingWriteFlushListeners(() => queue.flush(), {
      doc,
      win: winTarget,
    });

    const writeSpy = vi.fn();
    queue.schedule('activeIntention', 450, () => writeSpy('draft intention'));

    // Becoming visible should not flush prematurely
    doc.dispatch('visibilitychange');
    expect(writeSpy).not.toHaveBeenCalled();
    expect(queue.hasPending()).toBe(true);

    // Transitioning to hidden flushes immediately before the 450ms timer
    doc.visibilityState = 'hidden';
    doc.dispatch('visibilitychange');
    expect(writeSpy).toHaveBeenCalledTimes(1);
    expect(writeSpy).toHaveBeenCalledWith('draft intention');
    expect(queue.hasPending()).toBe(false);

    // Advancing past the original 450ms timer does not send the edit twice
    vi.advanceTimersByTime(1000);
    expect(writeSpy).toHaveBeenCalledTimes(1);

    detach();
  });

  it('flushes a pending edit on pagehide and never double-sends across subsequent lifecycle events', () => {
    const queue = createDebouncedWriteQueue();
    const docTarget = createMockEventTarget();
    const doc: VisibilityEventSource & typeof docTarget = {
      ...docTarget,
      visibilityState: 'hidden',
    };
    const winTarget: WindowLifecycleEventSource & ReturnType<typeof createMockEventTarget> =
      createMockEventTarget();

    const unmount = () => {
      detach();
      queue.flush();
    };
    const detach = attachPendingWriteFlushListeners(() => queue.flush(), {
      doc,
      win: winTarget,
    });

    const settingsWrite = vi.fn();
    const intentionWrite = vi.fn();
    queue.schedule('appSettings', 450, () => settingsWrite('saved settings'));
    queue.schedule('activeIntention', 450, () => intentionWrite('deep work'));

    // First lifecycle event (pagehide) flushes both pending edits
    winTarget.dispatch('pagehide');
    expect(settingsWrite).toHaveBeenCalledTimes(1);
    expect(settingsWrite).toHaveBeenCalledWith('saved settings');
    expect(intentionWrite).toHaveBeenCalledTimes(1);
    expect(intentionWrite).toHaveBeenCalledWith('deep work');

    // Subsequent beforeunload, visibilitychange, and unmount must NOT re-send
    winTarget.dispatch('beforeunload');
    doc.dispatch('visibilitychange');
    unmount();
    vi.advanceTimersByTime(1000);

    expect(settingsWrite).toHaveBeenCalledTimes(1);
    expect(intentionWrite).toHaveBeenCalledTimes(1);
  });

  it('flushes a pending edit on unmount even when no pagehide/visibilitychange occurred', () => {
    const queue = createDebouncedWriteQueue();
    const doc: VisibilityEventSource = {
      ...createMockEventTarget(),
      visibilityState: 'visible',
    };
    const win = createMockEventTarget();

    const detach = attachPendingWriteFlushListeners(() => queue.flush(), { doc, win });
    const writeSpy = vi.fn();

    queue.schedule('activeIntention', 450, () => writeSpy('ship fix 6'));
    vi.advanceTimersByTime(200);
    expect(writeSpy).not.toHaveBeenCalled();

    // Simulate component unmount cleanup
    detach();
    queue.flush();

    expect(writeSpy).toHaveBeenCalledTimes(1);
    expect(writeSpy).toHaveBeenCalledWith('ship fix 6');
    expect(queue.hasPending()).toBe(false);

    vi.advanceTimersByTime(1000);
    expect(writeSpy).toHaveBeenCalledTimes(1);
  });

  it('replaces an earlier timer for the same key and does not double-send after natural timer completion', () => {
    const queue = createDebouncedWriteQueue();
    const writeSpy = vi.fn();

    queue.schedule('activeIntention', 450, () => writeSpy('first'));
    vi.advanceTimersByTime(200);
    queue.schedule('activeIntention', 450, () => writeSpy('second'));

    // Passing original 450ms mark should not trigger the replaced first edit
    vi.advanceTimersByTime(300);
    expect(writeSpy).not.toHaveBeenCalled();

    // Completing the second 450ms window runs it once and removes it from queue
    vi.advanceTimersByTime(200);
    expect(writeSpy).toHaveBeenCalledTimes(1);
    expect(writeSpy).toHaveBeenCalledWith('second');
    expect(queue.hasPending()).toBe(false);

    // Calling flush afterward sends nothing
    expect(queue.flush()).toBe(0);
    expect(writeSpy).toHaveBeenCalledTimes(1);
  });

  it('removes all event listeners when cleanup runs so listeners do not accumulate', () => {
    const queue = createDebouncedWriteQueue();
    const docTarget = createMockEventTarget();
    const doc: VisibilityEventSource & typeof docTarget = {
      ...docTarget,
      visibilityState: 'hidden',
    };
    const win = createMockEventTarget();

    const detach1 = attachPendingWriteFlushListeners(() => queue.flush(), { doc, win });
    expect(doc.listenerCount('visibilitychange')).toBe(1);
    expect(win.listenerCount('pagehide')).toBe(1);
    expect(win.listenerCount('beforeunload')).toBe(1);

    detach1();
    expect(doc.listenerCount('visibilitychange')).toBe(0);
    expect(win.listenerCount('pagehide')).toBe(0);
    expect(win.listenerCount('beforeunload')).toBe(0);

    const writeSpy = vi.fn();
    queue.schedule('activeIntention', 450, () => writeSpy('orphan check'));
    doc.dispatch('visibilitychange');
    win.dispatch('pagehide');
    win.dispatch('beforeunload');
    expect(writeSpy).not.toHaveBeenCalled();
  });

  it('routes flushed writes through executeCloudWrite so failures trigger an error toast', async () => {
    const queue = createDebouncedWriteQueue();
    const onErrorToast = vi.fn();
    const logError = vi.fn();
    const failure = new Error('network-failed');

    queue.schedule('activeIntention', 450, () => {
      void executeCloudWrite(() => Promise.reject(failure), {
        itemLabel: 'focus intention',
        onErrorToast,
        logError,
      });
    });

    expect(queue.flush()).toBe(1);
    await Promise.resolve();
    await Promise.resolve();

    expect(logError).toHaveBeenCalledWith('Failed to save focus intention to Firestore:', failure);
    expect(onErrorToast).toHaveBeenCalledWith(
      "Couldn't save that focus intention change. It may not be synced.",
      'cloud-write-error:focus intention'
    );
  });
});
