import { useEffect, useState, KeyboardEvent } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastVariant = 'default' | 'error' | 'success';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastData {
  id: string;
  message: string;
  variant?: ToastVariant;
  action?: ToastAction;
  durationMs?: number;
  dedupeKey?: string;
  updatedAt?: number;
}

export const DEFAULT_TOAST_DURATION_MS = 6000;
export const MAX_VISIBLE_TOASTS = 5;

interface ToastCardProps {
  toast: ToastData;
  reducedMotion?: boolean;
  onDismiss: (id: string) => void;
}

export function ToastCard({ toast, reducedMotion = false, onDismiss }: ToastCardProps) {
  const [isPaused, setIsPaused] = useState(false);
  const variant = toast.variant ?? 'default';
  const isError = variant === 'error';
  const durationMs = toast.durationMs ?? DEFAULT_TOAST_DURATION_MS;

  useEffect(() => {
    if (isPaused || durationMs <= 0) return;
    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [toast.id, toast.updatedAt, durationMs, isPaused, onDismiss]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onDismiss(toast.id);
    }
  };

  const Icon = isError ? AlertCircle : variant === 'success' ? CheckCircle2 : Info;

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-atomic="true"
      data-variant={variant}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsPaused(false);
        }
      }}
      onKeyDown={handleKeyDown}
      className={`pointer-events-auto cadence-toast ${
        !reducedMotion ? 'cadence-toast-enter' : ''
      } flex items-center gap-3 px-3.5 py-2.5 text-sm`}
    >
      <span
        className={`cadence-toast-icon-wrap flex items-center justify-center w-7 h-7 rounded-[var(--cadence-radius-control)] shrink-0 ${
          isError
            ? 'bg-red-600/12 text-red-600 dark:bg-red-400/15 dark:text-red-400'
            : variant === 'success'
              ? 'bg-emerald-600/12 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-400'
              : 'bg-blue-600/12 text-blue-600 dark:bg-blue-400/15 dark:text-blue-400'
        }`}
        aria-hidden="true"
      >
        <Icon className="w-4 h-4" />
      </span>

      <p className="flex-1 min-w-0 text-[13px] leading-snug font-medium break-words">
        {toast.message}
      </p>

      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action!.onClick();
            onDismiss(toast.id);
          }}
          className="cadence-toast-action px-2.5 py-1 text-xs font-semibold rounded-[var(--cadence-radius-control)] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400"
        >
          {toast.action.label}
        </button>
      )}

      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label={`Dismiss notification: ${toast.message}`}
        className="cadence-toast-close p-1.5 rounded-[var(--cadence-radius-control)] shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

interface ToastViewportProps {
  toasts: ToastData[];
  reducedMotion?: boolean;
  onDismiss: (id: string) => void;
}

export function ToastViewport({
  toasts,
  reducedMotion = false,
  onDismiss,
}: ToastViewportProps) {
  const visibleToasts = toasts.slice(-MAX_VISIBLE_TOASTS);

  useEffect(() => {
    if (visibleToasts.length === 0) return;
    const handleGlobalKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const openDialog = document.querySelector('[role="dialog"], [aria-modal="true"]');
      if (openDialog) return;
      const newest = visibleToasts[visibleToasts.length - 1];
      if (newest) {
        onDismiss(newest.id);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [visibleToasts, onDismiss]);

  if (visibleToasts.length === 0) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Notifications"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-md pointer-events-none print:hidden"
    >
      {visibleToasts.map((toast) => (
        <ToastCard
          key={toast.id}
          toast={toast}
          reducedMotion={reducedMotion}
          onDismiss={onDismiss}
        />
      ))}
    </div>
  );
}
