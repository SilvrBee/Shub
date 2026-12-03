import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { WorkspaceResetProgress } from '../utils/backupUtils';

interface ResetWorkspaceModalProps {
  isOpen: boolean;
  isSignedIn: boolean;
  isResetting: boolean;
  progress: WorkspaceResetProgress | null;
  errorMessage: string | null;
  downloadedBackupFilename: string | null;
  onConfirmReset: () => void | Promise<void>;
  onCancel: () => void;
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const CLOUD_ITEMS_TO_DELETE = [
  'Tasks & planner blocks/templates',
  'Habits & focus sessions, focus settings & daily focus goal',
  'Life chapters, countdowns, vision goals, yearly themes, mood ratings & life profile',
  'Body logs & body settings, area settings',
  'Journal doc connections, journal stats & legacy journal intelligence data',
  'Money settings, transactions, savings goals, savings entries, dues & wishlist',
];

const LOCAL_ITEMS_TO_DELETE = [
  'Tasks & planner blocks/templates',
  'Habits, focus sessions, focus settings & daily focus goal',
  'Life chapters, countdowns, vision goals, yearly themes, mood ratings & life profile',
  'Body logs, body settings & area settings',
  'Journal doc connections & journal stats',
  'Money settings, transactions, savings goals, savings entries, dues & wishlist',
  'Reminder records & fired reminder history',
];

function progressPhaseText(progress: WorkspaceResetProgress): string {
  switch (progress.phase) {
    case 'backing-up':
      return 'Creating pre-reset backup…';
    case 'collecting':
      return progress.collectionName
        ? `Scanning ${progress.collectionName}…`
        : 'Scanning cloud workspace collections…';
    case 'deleting':
      return progress.collectionName
        ? `Deleting cloud data (${progress.collectionName})…`
        : 'Deleting cloud data in batches…';
    case 'finalizing':
      return 'Finalizing clean workspace…';
  }
}

export function ResetWorkspaceModal({
  isOpen,
  isSignedIn,
  isResetting,
  progress,
  errorMessage,
  downloadedBackupFilename,
  onConfirmReset,
  onCancel,
}: ResetWorkspaceModalProps) {
  const [confirmationText, setConfirmationText] = useState('');
  const inputId = useId();
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      previousFocusRef.current =
        typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      setConfirmationText('');
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 0);
    } else if (!isOpen && wasOpenRef.current) {
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      if (target && typeof target.focus === 'function' && target.isConnected) {
        target.focus();
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        const target = previousFocusRef.current;
        previousFocusRef.current = null;
        if (target && typeof target.focus === 'function' && target.isConnected) {
          target.focus();
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!isResetting) {
          e.preventDefault();
          onCancel();
        }
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !panelRef.current.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !panelRef.current.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isResetting, onCancel]);

  if (!isOpen) return null;

  const isResetKeywordMatched = confirmationText.trim() === 'RESET';
  const itemsToDelete = isSignedIn ? CLOUD_ITEMS_TO_DELETE : LOCAL_ITEMS_TO_DELETE;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isResetting) {
          onCancel();
        }
      }}
    >
      <div
        ref={panelRef}
        className="cadence-card editorial-modal editorial-preserve-pad w-full max-w-xl rounded-xl bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0 mt-0.5">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id={titleId}
                className="text-base font-semibold leading-snug text-slate-900 dark:text-slate-100"
              >
                Reset Workspace
              </h2>
              <p
                id={descId}
                className="text-sm text-slate-600 dark:text-slate-300 mt-1"
              >
                {isSignedIn
                  ? 'This will permanently delete all of your workspace data stored in your account and on this device. This cannot be undone.'
                  : 'This will permanently erase all local workspace data on this device and restore starter defaults. This cannot be undone.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={isResetting}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 py-4 space-y-4 max-h-[70vh] overflow-y-auto">
          {/* Step 1: What will be deleted */}
          <div className="rounded-lg border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/25 p-3.5 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-rose-900 dark:text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
              <span>What will be deleted (cannot be undone)</span>
            </div>
            <ul className="list-disc pl-5 space-y-1 text-rose-900/90 dark:text-rose-200/90 leading-relaxed">
              {itemsToDelete.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 pt-1">
              Kept untouched: <span className="font-medium">App Settings</span> (use Reset Settings separately)
              {isSignedIn
                ? ', your Google account, and your actual Google Doc journal files.'
                : '.'}
            </p>
          </div>

          {/* Step 2: Pre-reset backup notice */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17]/60 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
            {downloadedBackupFilename ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Pre-reset backup downloaded (<span className="font-mono">{downloadedBackupFilename}</span>). Retrying will resume cleaning remaining data safely.
                </span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Before anything is deleted, a full backup file (<span className="font-mono">cadence-pre-reset-YYYY-MM-DD-HHMM.json</span>) will be downloaded automatically. If creating the backup fails, the reset stops immediately.
                </span>
              </>
            )}
          </div>

          {/* Step 3: Type RESET */}
          <div className="space-y-1.5">
            <label
              htmlFor={inputId}
              className="block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Type <span className="font-mono font-bold text-rose-600 dark:text-rose-400">RESET</span> to confirm
            </label>
            <input
              ref={inputRef}
              id={inputId}
              type="text"
              value={confirmationText}
              onChange={(e) => setConfirmationText(e.target.value)}
              disabled={isResetting}
              placeholder="RESET"
              autoComplete="off"
              spellCheck={false}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 disabled:opacity-60"
            />
          </div>

          {/* Live progress while resetting */}
          {isResetting && progress && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-rose-800 dark:text-rose-200">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  {progressPhaseText(progress)}
                </span>
                <span className="tabular-nums">{progress.percent}%</span>
              </div>
              <div
                className="w-full h-1.5 rounded-full bg-rose-200/80 dark:bg-rose-900/60 overflow-hidden"
                role="progressbar"
                aria-valuenow={progress.percent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-rose-600 dark:bg-rose-400 transition-all duration-150"
                  style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
                />
              </div>
            </div>
          )}

          {/* Error alert (including partial cloud failure recovery message) */}
          {errorMessage && !isResetting && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50/80 dark:bg-red-950/35 px-3 py-2.5 text-xs text-red-800 dark:text-red-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isResetting}
            className="px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={() => void onConfirmReset()}
            disabled={isResetting || !isResetKeywordMatched}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-xs"
          >
            {isResetting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Resetting...</span>
              </>
            ) : downloadedBackupFilename && errorMessage ? (
              <>
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>Try again</span>
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>Download backup &amp; Reset</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
