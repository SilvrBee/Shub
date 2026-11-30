import { useEffect } from 'react';
import { Eye, Flag, Minimize2, Square, Volume2, VolumeX } from 'lucide-react';
import { AppStyleId, FocusPhase, FocusTimerMode } from '../../types/dashboard';
import { FOCUS_GIVE_UP_MIN_LOG_SECONDS } from '../../utils/focusUtils';
import { AMBIENT_SOUNDSCAPES, AmbientSoundscapeId } from '../../utils/focusAudio';
import { FocusLivePlant } from '../FocusLivePlant';
import { FocusChronometerDial } from './FocusChronometerDial';

interface FocusZenOverlayProps {
  open: boolean;
  onClose: () => void;
  style: AppStyleId;
  mode: FocusTimerMode;
  phase: FocusPhase;
  displayClock: string;
  progress: number;
  isRunning: boolean;
  reducedMotion?: boolean;
  phaseTitle: string;
  dialSubtitle: string;
  intention: string;
  onChangeIntention: (val: string) => void;
  distractionCount: number;
  onTapDistraction: () => void;
  ambientPreset: AmbientSoundscapeId;
  onChangeAmbientPreset: (id: AmbientSoundscapeId) => void;
  elapsedSeconds: number;
  confirmingGiveUp: boolean;
  onRequestGiveUp: () => void;
  onCancelGiveUp: () => void;
  onConfirmGiveUp: () => void;
  onStopStopwatchComplete?: () => void;
  onStartQuickDefault?: () => void;
  startCtaLabel: string;
  plantSessionId: string;
  plantElapsedSeconds: number;
  plantTargetSeconds: number | null;
  plantRunning: boolean;
  plantWilted: boolean;
}

export function FocusZenOverlay({
  open,
  onClose,
  style,
  mode,
  phase,
  displayClock,
  progress,
  isRunning,
  reducedMotion = false,
  phaseTitle,
  dialSubtitle,
  intention,
  onChangeIntention,
  distractionCount,
  onTapDistraction,
  ambientPreset,
  onChangeAmbientPreset,
  elapsedSeconds,
  confirmingGiveUp,
  onRequestGiveUp,
  onCancelGiveUp,
  onConfirmGiveUp,
  onStopStopwatchComplete,
  onStartQuickDefault,
  startCtaLabel,
  plantSessionId,
  plantElapsedSeconds,
  plantTargetSeconds,
  plantRunning,
  plantWilted,
}: FocusZenOverlayProps) {
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Zen Focus Sanctuary"
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto px-5 py-6 sm:px-10 sm:py-8"
      style={{
        backgroundColor: 'var(--cadence-bg-canvas)',
        backgroundImage:
          'radial-gradient(ellipse 75% 55% at 50% 35%, color-mix(in srgb, var(--cadence-area-study) 11%, transparent), transparent 70%)',
      }}
    >
      {/* Top Bar */}
      <div className="max-w-4xl w-full mx-auto flex items-center justify-between gap-4">
        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          <span>Zen Sanctuary</span>
          <span aria-hidden="true" className="mx-1.5 opacity-45">·</span>
          <span>{phaseTitle}</span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 border border-[var(--cadence-border-color)] bg-[var(--cadence-bg-card)] hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
        >
          <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Exit Zen (Esc)</span>
        </button>
      </div>

      {/* Center Chronometer + Intention */}
      <div className="max-w-3xl w-full mx-auto my-auto py-6 flex flex-col items-center text-center space-y-6">
        <div className="flex flex-col sm:flex-row items-center justify-center gap-6 sm:gap-10">
          <FocusChronometerDial
            style={style}
            mode={mode}
            phase={phase}
            displayClock={displayClock}
            progress={progress}
            isRunning={isRunning}
            reducedMotion={reducedMotion}
            phaseTitle={phaseTitle}
            subtitle={dialSubtitle}
            sizePx={276}
          />

          {(phase === 'work' || plantWilted) && (
            <FocusLivePlant
              sessionId={plantSessionId}
              elapsedSeconds={plantElapsedSeconds}
              targetDurationSeconds={plantTargetSeconds}
              isRunning={plantRunning}
              isWilted={plantWilted}
              reducedMotion={reducedMotion}
            />
          )}
        </div>

        <div className="w-full max-w-md">
          <label htmlFor="zen-intention-input" className="sr-only">
            Zen session intention
          </label>
          <input
            id="zen-intention-input"
            type="text"
            maxLength={200}
            value={intention}
            onChange={(e) => onChangeIntention(e.target.value)}
            placeholder="Session intention..."
            className="w-full text-center px-4 py-2.5 rounded-lg text-base font-medium bg-[var(--cadence-bg-card)] border border-[var(--cadence-border-color)] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
          />
        </div>

        {/* Zen Action Strip (No Pause anywhere) */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          {!isRunning ? (
            <button
              type="button"
              onClick={onStartQuickDefault}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0"
            >
              <span>{startCtaLabel}</span>
            </button>
          ) : (
            <>
              {mode === 'stopwatch' && onStopStopwatchComplete && (
                <button
                  type="button"
                  onClick={onStopStopwatchComplete}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600 transition-colors whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Stop &amp; Complete</span>
                </button>
              )}

              <button
                type="button"
                onClick={onTapDistraction}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 border border-[var(--cadence-border-color)] bg-[var(--cadence-bg-card)] hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap shrink-0"
              >
                <Eye className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>My mind wandered</span>
                {distractionCount > 0 && (
                  <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                    ({distractionCount})
                  </span>
                )}
              </button>

              {!confirmingGiveUp ? (
                <button
                  type="button"
                  onClick={onRequestGiveUp}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-medium text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors whitespace-nowrap shrink-0"
                >
                  <Flag className="w-4 h-4" aria-hidden="true" />
                  <span>Give up</span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/40">
                  <span className="text-xs text-rose-900 dark:text-rose-200">
                    {elapsedSeconds < FOCUS_GIVE_UP_MIN_LOG_SECONDS
                      ? `Under 60s (${elapsedSeconds}s) — logs nothing.`
                      : 'Logs as cancelled with elapsed minutes.'}
                  </span>
                  <button
                    type="button"
                    onClick={onConfirmGiveUp}
                    className="px-3 py-1 rounded text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 whitespace-nowrap"
                  >
                    Confirm Give Up
                  </button>
                  <button
                    type="button"
                    onClick={onCancelGiveUp}
                    className="px-3 py-1 rounded text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 whitespace-nowrap"
                  >
                    Keep Focusing
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Bottom Soundscape Strip */}
      <div className="max-w-4xl w-full mx-auto flex flex-wrap items-center justify-center gap-2 pt-2">
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mr-1">
          {ambientPreset === 'off' ? (
            <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          )}
          <span>Ambience</span>
        </span>
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100/80 dark:bg-slate-800/70">
          {AMBIENT_SOUNDSCAPES.map((sound) => {
            const selected = ambientPreset === sound.id;
            return (
              <button
                key={sound.id}
                type="button"
                onClick={() => onChangeAmbientPreset(sound.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {sound.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
