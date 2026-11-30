import { describe, expect, it, vi } from 'vitest';
import { executeCloudWrite, formatCloudWriteErrorMessage } from '../cloudWrite';

describe('formatCloudWriteErrorMessage', () => {
  it('returns the generic error message when no item label is provided', () => {
    expect(formatCloudWriteErrorMessage()).toBe(
      "Couldn't save that change. It may not be synced."
    );
    expect(formatCloudWriteErrorMessage('   ')).toBe(
      "Couldn't save that change. It may not be synced."
    );
  });

  it('includes the trimmed item label when provided', () => {
    expect(formatCloudWriteErrorMessage('task')).toBe(
      "Couldn't save that task change. It may not be synced."
    );
    expect(formatCloudWriteErrorMessage(' habit ')).toBe(
      "Couldn't save that habit change. It may not be synced."
    );
  });
});

describe('executeCloudWrite', () => {
  it('returns true and triggers neither logError nor onErrorToast when write succeeds', async () => {
    const onErrorToast = vi.fn();
    const logError = vi.fn();

    const ok = await executeCloudWrite(() => Promise.resolve('done'), {
      itemLabel: 'task',
      onErrorToast,
      logError,
    });

    expect(ok).toBe(true);
    expect(onErrorToast).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
  });

  it('catches async rejections, logs to console/logError, shows formatted toast, and returns false', async () => {
    const onErrorToast = vi.fn();
    const logError = vi.fn();
    const failure = new Error('permission-denied');

    const ok = await executeCloudWrite(() => Promise.reject(failure), {
      itemLabel: 'habit',
      onErrorToast,
      logError,
    });

    expect(ok).toBe(false);
    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledWith('Failed to save habit to Firestore:', failure);
    expect(onErrorToast).toHaveBeenCalledTimes(1);
    expect(onErrorToast).toHaveBeenCalledWith(
      "Couldn't save that habit change. It may not be synced.",
      'cloud-write-error:habit'
    );
  });

  it('catches synchronous throws from the operation factory cleanly', async () => {
    const onErrorToast = vi.fn();
    const logError = vi.fn();
    const syncError = new Error('sync boom');

    const ok = await executeCloudWrite(
      () => {
        throw syncError;
      },
      {
        onErrorToast,
        logError,
      }
    );

    expect(ok).toBe(false);
    expect(logError).toHaveBeenCalledWith('Failed to save change to Firestore:', syncError);
    expect(onErrorToast).toHaveBeenCalledWith(
      "Couldn't save that change. It may not be synced.",
      'cloud-write-error:change'
    );
  });

  it('does not show an error when an offline queued Firestore promise remains pending', async () => {
    const onErrorToast = vi.fn();
    const logError = vi.fn();
    const pendingOfflinePromise = new Promise<void>(() => {
      // Firestore persistentLocalCache queues writes offline and leaves the promise pending until synced.
    });

    const raceResult = await Promise.race([
      executeCloudWrite(() => pendingOfflinePromise, {
        itemLabel: 'note',
        onErrorToast,
        logError,
      }).then(() => 'settled'),
      new Promise<'still-pending'>((resolve) => setTimeout(() => resolve('still-pending'), 25)),
    ]);

    expect(raceResult).toBe('still-pending');
    expect(onErrorToast).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
  });
});
