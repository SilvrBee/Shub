import { useMemo } from 'react';
import { AppStyleId, FocusPhase, FocusTimerMode } from '../../types/dashboard';

interface FocusChronometerDialProps {
  style: AppStyleId;
  mode: FocusTimerMode;
  phase: FocusPhase;
  displayClock: string;
  progress: number;
  isRunning: boolean;
  reducedMotion?: boolean;
  phaseTitle: string;
  subtitle: string;
  sizePx?: number;
}

export function FocusChronometerDial({
  style,
  mode,
  phase,
  displayClock,
  progress,
  isRunning,
  reducedMotion = false,
  phaseTitle,
  subtitle,
  sizePx,
}: FocusChronometerDialProps) {
  const clampedProgress = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));

  const ticks = useMemo(() => {
    return Array.from({ length: 60 }, (_, idx) => {
      const angleRad = ((idx / 60) * 360 - 90) * (Math.PI / 180);
      const isMajor = idx % 5 === 0;
      return { idx, angleRad, isMajor };
    });
  }, []);

  if (style === 'celestial') {
    const size = sizePx ?? 216;
    const center = size / 2;
    const orbitRadius = Math.round(size * 0.42);
    const orbDiameter = Math.round(size * 0.61);
    const circumference = 2 * Math.PI * orbitRadius;
    const dashOffset = circumference * (1 - clampedProgress);
    const progressAngle = clampedProgress * Math.PI * 2 - Math.PI / 2;
    const moteX = center + orbitRadius * Math.cos(progressAngle);
    const moteY = center + orbitRadius * Math.sin(progressAngle);

    return (
      <div className="celestial-orb-stage shrink-0">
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
              stroke="var(--color-blue-400)"
              strokeWidth="2.75"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${center} ${center})`}
              filter="url(#celestial-focus-orb-glow)"
              style={{ transition: 'stroke-dashoffset 450ms ease' }}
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
            <span className="text-[11px] font-medium text-slate-300 mb-1 truncate max-w-full">
              {phaseTitle}
            </span>
            <div
              data-testid="focus-clock-display"
              className={`editorial-timer-display font-mono tabular-nums font-semibold tracking-tight text-slate-100 leading-none ${
                size >= 250 ? 'text-5xl' : 'text-4xl'
              }`}
            >
              {displayClock}
            </div>
            <span className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-400">
              {mode === 'stopwatch'
                ? isRunning
                  ? 'Counting up'
                  : 'Stopwatch ready'
                : subtitle}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const size = sizePx ?? 224;
  const center = size / 2;
  const ringRadius = Math.round(size * 0.415);
  const outerTickRadius = ringRadius + 10;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset = circumference * (1 - clampedProgress);
  const tipAngle = clampedProgress * Math.PI * 2 - Math.PI / 2;
  const tipX = center + ringRadius * Math.cos(tipAngle);
  const tipY = center + ringRadius * Math.sin(tipAngle);
  const isBreak = phase !== 'work';
  const accentColor = isBreak ? 'var(--cadence-area-body)' : 'var(--cadence-area-study)';

  return (
    <div
      className="relative flex items-center justify-center shrink-0 select-none"
      style={{ width: size, height: size }}
    >
      {/* Ambient soft focus halo behind dial when running */}
      <div
        aria-hidden="true"
        className={`absolute inset-4 rounded-full pointer-events-none transition-opacity duration-500 ${
          isRunning ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background: `radial-gradient(circle, color-mix(in srgb, ${accentColor} 14%, transparent) 0%, transparent 72%)`,
        }}
      />

      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="relative z-10 overflow-visible"
        aria-hidden="true"
      >
        {/* Subtle radial precision ticks */}
        <g className="text-slate-300 dark:text-slate-700">
          {ticks.map((t) => {
            const innerR = outerTickRadius - (t.isMajor ? 5 : 2.5);
            const x1 = center + innerR * Math.cos(t.angleRad);
            const y1 = center + innerR * Math.sin(t.angleRad);
            const x2 = center + outerTickRadius * Math.cos(t.angleRad);
            const y2 = center + outerTickRadius * Math.sin(t.angleRad);
            return (
              <line
                key={t.idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="currentColor"
                strokeWidth={t.isMajor ? 1.5 : 1}
                strokeOpacity={t.isMajor ? 0.75 : 0.4}
                strokeLinecap="round"
              />
            );
          })}
        </g>

        {/* Base track */}
        <circle
          cx={center}
          cy={center}
          r={ringRadius}
          fill="none"
          stroke="var(--cadence-border-color)"
          strokeOpacity={0.55}
          strokeWidth={4}
        />

        {/* Progress arc */}
        <circle
          cx={center}
          cy={center}
          r={ringRadius}
          fill="none"
          stroke={accentColor}
          strokeWidth={4.5}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${center} ${center})`}
          style={{
            transition: reducedMotion ? 'none' : 'stroke-dashoffset 400ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        />

        {/* Tip marker dot when running or partially progressed */}
        {(isRunning || clampedProgress > 0) && (
          <circle
            cx={tipX}
            cy={tipY}
            r={4.25}
            fill="var(--cadence-bg-card)"
            stroke={accentColor}
            strokeWidth={2.5}
          />
        )}
      </svg>

      {/* Center Clock Telemetry */}
      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center pointer-events-none px-5">
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1 truncate max-w-full">
          {phaseTitle}
        </span>
        <div
          data-testid="focus-clock-display"
          className={`editorial-timer-display font-mono tabular-nums font-semibold tracking-tight text-slate-900 dark:text-slate-100 leading-none ${
            size >= 250 ? 'text-5xl sm:text-6xl' : displayClock.length > 5 ? 'text-4xl' : 'text-[44px]'
          }`}
        >
          {displayClock}
        </div>
        <span className="mt-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {subtitle}
        </span>
      </div>
    </div>
  );
}
