export function formatCloudWriteErrorMessage(itemLabel?: string): string {
  const cleanLabel = itemLabel?.trim();
  if (!cleanLabel) {
    return "Couldn't save that change. It may not be synced.";
  }
  return `Couldn't save that ${cleanLabel} change. It may not be synced.`;
}

export interface ExecuteCloudWriteOptions {
  itemLabel?: string;
  onErrorToast: (message: string, dedupeKey: string) => void;
  logError?: (message: string, error: unknown) => void;
}

export async function executeCloudWrite(
  operation: () => Promise<unknown>,
  options: ExecuteCloudWriteOptions
): Promise<boolean> {
  try {
    await operation();
    return true;
  } catch (error) {
    const cleanLabel = options.itemLabel?.trim();
    const logPrefix = cleanLabel
      ? `Failed to save ${cleanLabel} to Firestore:`
      : 'Failed to save change to Firestore:';
    (options.logError ?? console.error)(logPrefix, error);
    const message = formatCloudWriteErrorMessage(cleanLabel);
    const dedupeKey = `cloud-write-error:${cleanLabel || 'change'}`;
    options.onErrorToast(message, dedupeKey);
    return false;
  }
}
