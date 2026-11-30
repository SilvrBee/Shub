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

const DIAL_TICKS = Array.from({ length: 60 }, (_, idx) => {
  const angleDeg = idx * 6 - 90;
  const angleRad = (angleDeg * Math.PI) / 180;
  const isMajor = idx % 5 === 0;
  return {
    idx,
    isMajor,
    cos: Math.cos(angleRad),
    sin: Math.sin(angleRad),
  };
});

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

  if (style === 'celestial') {
    const size = zenMode ? 240 : 216;
    const center = size / 2;
    const orbitRadius = zenMode ? 102 : 90;
    const orbDiameter = zenMode ? 148 : 132;
    const circumference = 2 * Math.PI * orbitRadius;
    const dashOffset = circumference * (1 - clampedProgress);
    const progressAngle = clampedProgress * Math.PI * 2 - Math.PI / 2;
    const moteX = center + orbitRadius * Math.cos(progressAngle);
    const moteY = center + orbitRadius * Math.sin(progressAngle);

    return (
      <div className="flex flex-col sm:flex-row items-center justify-center gap-7 py-2">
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
                className={`editorial-timer-display font-mono tabular-nums font-semibold tracking-tight text-slate-100 ${
                  zenMode ? 'text-5xl' : 'text-4xl'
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

        <div className="flex flex-col items-center sm:items-start gap-3">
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
          <div className="text-xs font-mono tabular-nums text-slate-300/90 space-y-1 text-center sm:text-left">
            {isRunning && startTimeFormatted ? (
              <p>
                Started {startTimeFormatted}
                {endTimeFormatted ? ` · Ends ${endTimeFormatted}` : ' · Counting up'}
              </p>
            ) : mode === 'stopwatch' ? (
              <p>Count-up from zero</p>
            ) : mode === 'just-5' ? (
              <p>5-minute quick start</p>
            ) : (
              <p>{idleDurationMinutes} min uninterrupted</p>
            )}
            {isBreak && (
              <p className="inline-flex items-center gap-1 text-emerald-300 font-sans font-medium">
                <Coffee className="w-3 h-3" aria-hidden="true" />
                <span>Excluded from focus totals</span>
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Precision Architectural Chronometer Ring (for Classic, Editorial, Aurora, Bento, Swiss, Brutalism, Motion-3D, Retro, Doodle)
  const size = zenMode ? 268 : 232;
  const center = size / 2;
  const outerTickR = zenMode ? 124 : 108;
  const ringRadius = zenMode ? 108 : 94;
  const circumference = 2 * Math.PI * ringRadius;
  const visualProgress = isRunning ? Math.max(0.015, clampedProgress) : clampedProgress;
  const dashOffset = circumference * (1 - visualProgress);
  const headAngle = visualProgress * Math.PI * 2 - Math.PI / 2;
  const headX = center + ringRadius * Math.cos(headAngle);
  const headY = center + ringRadius * Math.sin(headAngle);
  const strokeAccent = isBreak
    ? '#10b981'
    : 'var(--color-blue-600, #2563eb)';

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-6 py-2">
      {/* Left: Precision Radial Chronometer */}
      <div className="flex flex-col sm:flex-row items-center gap-6 flex-1 min-w-0">
        <div
          className="relative shrink-0 flex items-center justify-center"
          style={{ width: size, height: size }}
        >
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            className="overflow-visible"
            aria-hidden="true"
          >
            {/* 60-tick precision vernier ring */}
            <g className="text-slate-300 dark:text-slate-700">
              {DIAL_TICKS.map((tick) => {
                const rOuter = outerTickR;
                const rInner = tick.isMajor ? outerTickR - 6.5 : outerTickR - 3.5;
                return (
                  <line
                    key={tick.idx}
                    x1={center + rInner * tick.cos}
                    y1={center + rInner * tick.sin}
                    x2={center + rOuter * tick.cos}
                    y2={center + rOuter * tick.sin}
                    stroke="currentColor"
                    strokeWidth={tick.isMajor ? 1.5 : 1}
                    strokeOpacity={tick.isMajor ? 0.75 : 0.38}
                    strokeLinecap="round"
                  />
                );
              })}
            </g>

            {/* Base recessed track */}
            <circle
              cx={center}
              cy={center}
              r={ringRadius}
              fill="none"
              className="stroke-slate-200/90 dark:stroke-slate-800"
              strokeWidth="5"
            />

            {/* Active progress arc */}
            <circle
              cx={center}
              cy={center}
              r={ringRadius}
              fill="none"
              stroke={strokeAccent}
              strokeWidth="5"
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

            {/* Orbiting indicator bead when active */}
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

          {/* Center Dial Readout */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-6">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1 truncate max-w-full">
              {phaseLabel}
            </span>
            <div
              data-testid="focus-clock-display"
              className={`editorial-timer-display font-mono tabular-nums font-semibold tracking-tight text-slate-900 dark:text-slate-100 leading-none ${
                displayClock.length > 5
                  ? zenMode
                    ? 'text-4xl'
                    : 'text-3xl sm:text-4xl'
                  : zenMode
                    ? 'text-5xl'
                    : 'text-4xl sm:text-[2.75rem]'
              }`}
            >
              {displayClock}
            </div>
            <span className="mt-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {mode === 'stopwatch'
                ? isRunning
                  ? 'Counting up'
                  : 'Open stopwatch'
                : isRunning
                  ? `${Math.round(clampedProgress * 100)}% elapsed`
                  : `${idleDurationMinutes}m block`}
            </span>
          </div>
        </div>

        {/* Telemetry Readout Stack */}
        <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              {isRunning
                ? isBreak
                  ? 'Recovery window active'
                  : 'Deep focus in progress'
                : isBreak
                  ? 'Ready for recovery'
                  : 'Ready to begin'}
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {isRunning && startTimeFormatted ? (
                <>
                  Started {startTimeFormatted}
                  {endTimeFormatted ? ` · Ends ${endTimeFormatted}` : ' · Counting up'}
                </>
              ) : mode === 'stopwatch' ? (
                'Count-up from zero · Logs when stopped'
              ) : mode === 'just-5' ? (
                '5-minute low-friction start'
              ) : (
                `${idleDurationMinutes} min uninterrupted`
              )}
            </p>
          </div>

          {isBreak && (
            <p className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
              <Coffee className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Excluded from focus totals</span>
            </p>
          )}

          {isExtendSession && (
            <p className="text-xs font-mono text-blue-600 dark:text-blue-400">
              +{FOCUS_EXTEND_MINUTES}m extension active
            </p>
          )}

          {/* Hairline progress meter for quick horizontal glance */}
          <div className="pt-1 max-w-xs mx-auto sm:mx-0">
            <div className="w-full h-1 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-[width] duration-300 ${
                  isBreak
                    ? 'bg-emerald-600 dark:bg-emerald-500'
                    : 'bg-blue-600 dark:bg-blue-500'
                }`}
                style={{
                  width: `${Math.min(100, Math.max(isRunning ? 2 : 0, clampedProgress * 100))}%`,
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Right: Botanical Specimen & Theme Mascot */}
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
    </div>
  );
}
