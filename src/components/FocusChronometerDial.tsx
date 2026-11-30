import { Coffee } from 'lucide-react';
import { AppStyleId, FocusPhase, FocusTimerMode } from '../types/dashboard';
import { FOCUS_EXTEND_MINUTES } from '../utils/focusUtils';
import { DoodleMascot } from './DoodleKit';
import { FocusLivePlant } from './FocusLivePlant';

interface FocusChronometerDialProps {
  style: AppStyleId;
  mode: FocusTimerMode;
  phase: FocusPhase;
  displayClock: string;
  progress: number;
  isRunning: boolean;
  isBreak: boolean;
  isDoodle: boolean;
  showEndCelebration: boolean;
  reducedMotion: boolean;
  zenMode: boolean;
  idleDurationMinutes: number;
  startTimeFormatted: string | null;
  endTimeFormatted: string | null;
  isExtendSession: boolean;
  livePlantSessionId: string;
  livePlantElapsedSeconds: number;
  livePlantTargetSeconds: number | null;
  livePlantRunning: boolean;
  livePlantWilted: boolean;
  recentWiltedPlant: boolean;
}

function formatPhaseLabel(mode: FocusTimerMode, phase: FocusPhase): string {
  if (phase === 'short-break') return 'Short Break';
  if (phase === 'long-break') return 'Long Break';
  if (mode === 'stopwatch') return 'Stopwatch Focus';
  if (mode === 'just-5') return 'Just 5 Minutes';
  if (mode === 'custom') return 'Custom Focus';
  return 'Pomodoro Work';
}

export function FocusChronometerDial({
  style,
  mode,
  phase,
  displayClock,
  progress,
  isRunning,
  isBreak,
  isDoodle,
  showEndCelebration,
  reducedMotion,
  zenMode,
  idleDurationMinutes,
  startTimeFormatted,
  endTimeFormatted,
  isExtendSession,
  livePlantSessionId,
  livePlantElapsedSeconds,
  livePlantTargetSeconds,
  livePlantRunning,
  livePlantWilted,
  recentWiltedPlant,
}: FocusChronometerDialProps) {
  const clampedProgress = Math.min(1, Math.max(0, progress));
  const phaseLabel = formatPhaseLabel(mode, phase);
  const showPlant = phase === 'work' || recentWiltedPlant;
  const isHoursClock = displayClock.length > 5;

  const timingSubline =
    isRunning && startTimeFormatted
      ? `Started ${startTimeFormatted}${endTimeFormatted ? ` · Ends ${endTimeFormatted}` : ' · Counting up'}`
      : mode === 'stopwatch'
        ? 'Count-up from zero'
        : mode === 'just-5'
          ? '5-minute quick start'
          : `${idleDurationMinutes} min uninterrupted`;

  if (style === 'celestial') {
    const size = zenMode ? 288 : 236;
    const center = size / 2;
    const orbitRadius = zenMode ? 124 : 100;
    const orbDiameter = zenMode ? 182 : 148;
    const circumference = 2 * Math.PI * orbitRadius;
    const dashOffset = circumference * (1 - clampedProgress);
    const progressAngle = clampedProgress * Math.PI * 2 - Math.PI / 2;
    const moteX = center + orbitRadius * Math.cos(progressAngle);
    const moteY = center + orbitRadius * Math.sin(progressAngle);

    return (
      <div
        className={`flex flex-col ${
          zenMode ? 'items-center gap-6' : 'sm:flex-row items-center justify-between gap-6'
        } py-2`}
      >
        <div className={`flex flex-col items-center ${zenMode ? '' : 'sm:flex-1'}`}>
          <div className="celestial-orb-stage">
            <div
              className="celestial-orb-ring-wrap"
              style={{ width: size, height: size }}
            >
              <div
                aria-hidden="true"
                className={`celestial-orb-core ${
                  isRunning && !reducedMotion ? 'celestial-orb-pulsing' : ''
                }`}
                style={{ width: orbDiameter, height: orbDiameter }}
              />
              <svg
                width={size}
                height={size}
                viewBox={`0 0 ${size} ${size}`}
                className="relative z-10 overflow-visible"
                aria-hidden="true"
              >
                <defs>
                  <filter
                    id="celestial-focus-orb-glow"
                    x="-40%"
                    y="-40%"
                    width="180%"
                    height="180%"
                  >
                    <feGaussianBlur stdDeviation="3.2" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                <circle
                  cx={center}
                  cy={center}
                  r={orbitRadius}
                  fill="none"
                  stroke="rgba(186, 210, 255, 0.16)"
                  strokeWidth="1.25"
                />
                <g
                  className="celestial-orbit-sweep"
                  data-paused={isRunning && !reducedMotion ? 'false' : 'true'}
                >
                  <circle
                    cx={center}
                    cy={center}
                    r={orbitRadius + 7}
                    fill="none"
                    stroke="color-mix(in srgb, var(--color-blue-300) 45%, transparent)"
                    strokeWidth="1"
                    strokeDasharray="24 14 6 42"
                    strokeLinecap="round"
                  />
                  <circle
                    cx={center}
                    cy={center - (orbitRadius + 7)}
                    r="2.2"
                    fill="var(--color-blue-200)"
                    opacity={isRunning ? 0.9 : 0.45}
                  />
                </g>
                <circle
                  cx={center}
                  cy={center}
                  r={orbitRadius}
                  fill="none"
                  stroke={isBreak ? '#34d399' : 'var(--color-blue-400)'}
                  strokeWidth="2.75"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  transform={`rotate(-90 ${center} ${center})`}
                  filter="url(#celestial-focus-orb-glow)"
                  style={{ transition: reducedMotion ? 'none' : 'stroke-dashoffset 450ms ease' }}
                />
                <circle
                  cx={moteX}
                  cy={moteY}
                  r="4"
                  fill="#f8faff"
                  filter="url(#celestial-focus-orb-glow)"
                />
              </svg>
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                <span className="text-[11px] font-medium text-slate-300 mb-1">
                  {phaseLabel}
                </span>
                <div
                  data-testid="focus-clock-display"
                  className={`editorial-timer-display font-mono tabular-nums font-semibold tracking-tight text-slate-100 leading-none ${
                    zenMode
                      ? isHoursClock
                        ? 'text-5xl'
                        : 'text-6xl'
                      : isHoursClock
                        ? 'text-3xl sm:text-4xl'
                        : 'text-4xl sm:text-5xl'
                  }`}
                >
                  {displayClock}
                </div>
                <span className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                  {mode === 'stopwatch'
                    ? isRunning
                      ? 'Counting up'
                      : 'Stopwatch ready'
                    : `${Math.round(clampedProgress * 100)}% elapsed`}
                </span>
              </div>
            </div>
          </div>

          <p className="mt-1 text-xs font-mono tabular-nums text-slate-300/90 text-center">
            {timingSubline}
          </p>
          {isBreak && (
            <p className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-300 font-medium">
              <Coffee className="w-3 h-3" aria-hidden="true" />
              <span>Excluded from focus totals</span>
            </p>
          )}
        </div>

        {!zenMode && showPlant && (
          <div className="shrink-0">
            <FocusLivePlant
              sessionId={livePlantSessionId}
              elapsedSeconds={livePlantElapsedSeconds}
              targetDurationSeconds={livePlantTargetSeconds}
              isRunning={livePlantRunning}
              isWilted={livePlantWilted}
              reducedMotion={reducedMotion}
            />
          </div>
        )}
      </div>
    );
  }

  // Sleek Modern Minimal Chronometer Ring (no tick clutter, no middle bar)
  const size = zenMode ? 312 : 256;
  const center = size / 2;
  const ringRadius = zenMode ? 142 : 114;
  const circumference = 2 * Math.PI * ringRadius;
  const visualProgress = isRunning ? Math.max(0.012, clampedProgress) : clampedProgress;
  const dashOffset = circumference * (1 - visualProgress);
  const headAngle = visualProgress * Math.PI * 2 - Math.PI / 2;
  const headX = center + ringRadius * Math.cos(headAngle);
  const headY = center + ringRadius * Math.sin(headAngle);
  const strokeAccent = isBreak
    ? '#10b981'
    : 'var(--color-blue-600, #2563eb)';

  const clockSizingClass = zenMode
    ? isHoursClock
      ? 'text-5xl sm:text-6xl'
      : 'text-6xl sm:text-[4.5rem]'
    : isHoursClock
      ? 'text-4xl sm:text-[2.65rem]'
      : 'text-5xl sm:text-[3.5rem]';

  return (
    <div
      className={`flex flex-col ${
        zenMode
          ? 'items-center justify-center gap-5'
          : 'sm:flex-row items-center justify-between gap-6'
      } py-1`}
    >
      {/* Sleek Sculpted Orbital Chronometer */}
      <div className={`flex flex-col items-center ${zenMode ? '' : 'sm:flex-1 min-w-0'}`}>
        <div
          className="relative flex items-center justify-center shrink-0"
          style={{ width: size, height: size }}
        >
          {/* Whisper-subtle radial surface inside the dial */}
          <div
            aria-hidden="true"
            className="absolute rounded-full bg-slate-100/55 dark:bg-slate-900/55 border border-slate-200/70 dark:border-slate-800/80 pointer-events-none"
            style={{
              width: ringRadius * 2 - 14,
              height: ringRadius * 2 - 14,
              boxShadow: isRunning
                ? isBreak
                  ? 'inset 0 0 36px rgba(16, 185, 129, 0.08)'
                  : 'inset 0 0 36px color-mix(in srgb, var(--color-blue-500) 10%, transparent)'
                : 'none',
            }}
          />

          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            className="relative z-10 overflow-visible"
            aria-hidden="true"
          >
            {/* Subtle outer hair-thin orbital guide */}
            <circle
              cx={center}
              cy={center}
              r={ringRadius + 9}
              fill="none"
              className="stroke-slate-200/50 dark:stroke-slate-800/55"
              strokeWidth="1"
            />

            {/* Recessed base ring */}
            <circle
              cx={center}
              cy={center}
              r={ringRadius}
              fill="none"
              className="stroke-slate-200/90 dark:stroke-slate-800"
              strokeWidth="3"
            />

            {/* Crisp active progress arc */}
            <circle
              cx={center}
              cy={center}
              r={ringRadius}
              fill="none"
              stroke={strokeAccent}
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${center} ${center})`}
              style={{
                transition: reducedMotion
                  ? 'none'
                  : 'stroke-dashoffset 450ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            />

            {/* Clean orbiting head bead when running */}
            {isRunning && (
              <circle
                cx={headX}
                cy={headY}
                r="4.5"
                fill={strokeAccent}
                className="stroke-white dark:stroke-[#121927]"
                strokeWidth="2"
              />
            )}
          </svg>

          {/* Centered Clean Typographic Readout */}
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center pointer-events-none px-6">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2 truncate max-w-full">
              {phaseLabel}
            </span>
            <div
              data-testid="focus-clock-display"
              className={`editorial-timer-display font-mono tabular-nums font-medium tracking-[-0.04em] text-slate-900 dark:text-slate-100 leading-none ${clockSizingClass}`}
            >
              {displayClock}
            </div>
            <span className="mt-2.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {mode === 'stopwatch'
                ? isRunning
                  ? 'Counting up'
                  : 'Stopwatch'
                : isRunning
                  ? `${Math.round(clampedProgress * 100)}% elapsed`
                  : `${idleDurationMinutes}m block`}
            </span>
          </div>
        </div>

        {/* Clean Single-Line Timing Metadata Underneath */}
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          <span>{timingSubline}</span>
          {isBreak && (
            <>
              <span aria-hidden="true" className="opacity-40">·</span>
              <span className="inline-flex items-center gap-1 font-sans font-medium text-emerald-700 dark:text-emerald-300">
                <Coffee className="w-3 h-3" aria-hidden="true" />
                <span>Excluded from focus totals</span>
              </span>
            </>
          )}
          {isExtendSession && (
            <>
              <span aria-hidden="true" className="opacity-40">·</span>
              <span className="text-blue-600 dark:text-blue-400">
                +{FOCUS_EXTEND_MINUTES}m extension
              </span>
            </>
          )}
        </div>
      </div>

      {/* Right Specimen Stage in Normal Mode (No Bar Beside Clock) */}
      {!zenMode && (showPlant || isDoodle) && (
        <div className="flex items-center gap-3 shrink-0">
          {showPlant && (
            <FocusLivePlant
              sessionId={livePlantSessionId}
              elapsedSeconds={livePlantElapsedSeconds}
              targetDurationSeconds={livePlantTargetSeconds}
              isRunning={livePlantRunning}
              isWilted={livePlantWilted}
              reducedMotion={reducedMotion}
            />
          )}

          {isDoodle && (
            <div className="hidden sm:block shrink-0">
              <DoodleMascot
                state={
                  isRunning
                    ? 'focused'
                    : showEndCelebration
                      ? 'celebrating'
                      : 'idle'
                }
                size={72}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
