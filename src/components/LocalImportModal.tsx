import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, CloudUpload, Download, Loader2, X } from 'lucide-react';
import { BackupImportProgress } from '../utils/backupUtils';
import { LocalImportCountItem } from '../utils/localImportPrompt';

interface LocalImportModalProps {
  isOpen: boolean;
  summaryText: string;
  breakdown: LocalImportCountItem[];
  isImporting: boolean;
  progress: BackupImportProgress | null;
  errorMessage: string | null;
  onImport: () => void | Promise<void>;
  onDownloadBackup: () => boolean;
  onNotNow: () => void;
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function phaseLabel(phase: BackupImportProgress['phase']): string {
  switch (phase) {
    case 'preparing':
      return 'Preparing local data...';
    case 'clearing-overwrites':
      return 'Preparing merge...';
    case 'writing':
      return 'Merging into your cloud account...';
    case 'finalizing':
      return 'Finishing up...';
  }
}

export function LocalImportModal({
  isOpen,
  summaryText,
  breakdown,
  isImporting,
  progress,
  errorMessage,
  onImport,
  onDownloadBackup,
  onNotNow,
}: LocalImportModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const importButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const [backupDownloadedNotice, setBackupDownloadedNotice] = useState(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      previousFocusRef.current =
        typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      setBackupDownloadedNotice(false);
      window.setTimeout(() => {
        importButtonRef.current?.focus();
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
        if (!isImporting) {
          e.preventDefault();
          onNotNow();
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
  }, [isOpen, isImporting, onNotNow]);

  if (!isOpen) return null;

  const handleDownloadClick = () => {
    const ok = onDownloadBackup();
    if (ok) {
      setBackupDownloadedNotice(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="local-import-modal-title"
      aria-describedby="local-import-modal-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isImporting) {
          onNotNow();
        }
      }}
    >
      <div
        ref={panelRef}
        className="cadence-card editorial-modal editorial-preserve-pad w-full max-w-lg rounded-xl bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0 mt-0.5">
              <CloudUpload className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="local-import-modal-title"
                className="text-base font-semibold leading-snug text-slate-900 dark:text-slate-100"
              >
                We found data on this device that isn&apos;t in your account yet. Import it?
              </h2>
              <p
                id="local-import-modal-desc"
                className="text-sm text-slate-600 dark:text-slate-300 mt-1.5"
              >
                {summaryText ? (
                  <>
                    Ready to merge:{' '}
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {summaryText}
                    </span>
                    .
                  </>
                ) : (
                  'Local workspace data is ready to merge.'
                )}{' '}
                Existing items in your account will be kept as they are.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onNotNow}
            disabled={isImporting}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 space-y-4">
          {breakdown.length > 0 && (
            <div
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 p-3 max-h-44 overflow-y-auto"
              aria-label="Local items to import"
            >
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {breakdown.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-white dark:bg-[#121927] border border-slate-200/80 dark:border-slate-800 text-xs"
                  >
                    <span className="text-slate-700 dark:text-slate-200 capitalize truncate">
                      {item.label}
                    </span>
                    <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                      {item.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isImporting && progress && (
            <div className="rounded-lg border border-blue-200 dark:border-blue-800/70 bg-blue-50/70 dark:bg-blue-950/30 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-blue-800 dark:text-blue-200">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {phaseLabel(progress.phase)}
                </span>
                <span className="tabular-nums">{progress.percent}%</span>
              </div>
              <div
                className="w-full h-1.5 rounded-full bg-blue-200/80 dark:bg-blue-900/60 overflow-hidden"
                role="progressbar"
                aria-valuenow={progress.percent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <svg
                  className="w-full h-full block text-blue-600 dark:text-blue-400"
                  viewBox="0 0 100 6"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <rect
                    x="0"
                    y="0"
                    width={Math.max(4, Math.min(100, progress.percent))}
                    height="6"
                    rx="3"
                    fill="currentColor"
                  />
                </svg>
              </div>
            </div>
          )}

          {backupDownloadedNotice && !isImporting && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Local backup downloaded. You can still import or choose Not now below.</span>
            </div>
          )}

          {errorMessage && !isImporting && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50/80 dark:bg-red-950/35 px-3 py-2 text-xs text-red-800 dark:text-red-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onNotNow}
            disabled={isImporting}
            className="px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Not now
          </button>

          <button
            type="button"
            onClick={handleDownloadClick}
            disabled={isImporting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <Download className="w-4 h-4" />
            Download backup
          </button>

          <button
            ref={importButtonRef}
            type="button"
            onClick={onImport}
            disabled={isImporting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 disabled:cursor-not-allowed transition-colors shadow-xs"
          >
            {isImporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Importing...
              </>
            ) : (
              'Import'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
