import { useEffect, useRef, useState } from 'react';
import { Check, Flag, Play } from 'lucide-react';
import { useIsDoodleTheme } from '../hooks/useCadenceStyle';
import { AppStyleId, FocusSession } from '../types/dashboard';
import { FOCUS_GIVE_UP_MIN_LOG_SECONDS, formatTimerClock } from '../utils/focusUtils';
import { DoodleMascot } from './DoodleKit';
import { FocusLivePlant } from './FocusLivePlant';

interface FocusTimerCardProps {
  onCompleteSession: (
    minutes: number,
    label: string,
    meta?: Partial<
      Pick<FocusSession, 'id' | 'type' | 'status' | 'mode' | 'startedAt' | 'plannedMinutes'>
    >
  ) => void;
  compact?: boolean;
  defaultMinutes?: 15 | 25 | 50;
  defaultLabel?: string;
  style?: AppStyleId;
  reducedMotion?: boolean;
}

const PRESETS = [
  { label: '15m', minutes: 15 },
  { label: '25m', minutes: 25 },
  { label: '50m', minutes: 50 },
];

export function FocusTimerCard({
  onCompleteSession,
  compact = false,
  defaultMinutes = 25,
  defaultLabel = 'Deep work sprint',
  style = 'classic',
  reducedMotion = false,
}: FocusTimerCardProps) {
  const isDoodle = useIsDoodleTheme();
  const [selectedMinutes, setSelectedMinutes] = useState<number>(defaultMinutes);
  const [startTimestampMs, setStartTimestampMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [sessionLabel, setSessionLabel] = useState(defaultLabel);
  const [confirmingGiveUp, setConfirmingGiveUp] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [liveSessionId, setLiveSessionId] = useState<string>(() => 'focus-card-seed');
  const [recentWilted, setRecentWilted] = useState(false);
  const completedRef = useRef(false);
  const prevDefaultMinutesRef = useRef(defaultMinutes);
  const prevDefaultLabelRef = useRef(defaultLabel);

  const isRunning = startTimestampMs !== null;
  const targetSeconds = selectedMinutes * 60;

  useEffect(() => {
    if (prevDefaultMinutesRef.current !== defaultMinutes) {
      if (!isRunning) {
        setSelectedMinutes(defaultMinutes);
      }
      prevDefaultMinutesRef.current = defaultMinutes;
    }
  }, [defaultMinutes, isRunning]);

  useEffect(() => {
    if (prevDefaultLabelRef.current !== defaultLabel) {
      if (!isRunning && sessionLabel === prevDefaultLabelRef.current) {
        setSessionLabel(defaultLabel);
      }
      prevDefaultLabelRef.current = defaultLabel;
    }
  }, [defaultLabel, isRunning, sessionLabel]);

  useEffect(() => {
    if (startTimestampMs === null) return;
    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      const elapsedSec = Math.floor((current - startTimestampMs) / 1000);
      if (elapsedSec >= targetSeconds && !completedRef.current) {
        completedRef.current = true;
        onCompleteSession(selectedMinutes, sessionLabel.trim() || 'Focus session', {
          id: liveSessionId,
          type: 'work',
          status: 'completed',
          mode: 'custom',
          startedAt: new Date(startTimestampMs).toISOString(),
          plannedMinutes: selectedMinutes,
        });
        setStartTimestampMs(null);
        setConfirmingGiveUp(false);
        setRecentWilted(false);
        setFeedback('Session logged to your daily focus history.');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('cadence:doodle-celebrate', { detail: { source: 'focus' } })
          );
        }
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [startTimestampMs, targetSeconds, selectedMinutes, sessionLabel, liveSessionId, onCompleteSession]);

  const elapsedSeconds =
    startTimestampMs !== null ? Math.max(0, Math.floor((nowMs - startTimestampMs) / 1000)) : 0;
  const secondsLeft =
    startTimestampMs !== null ? Math.max(0, targetSeconds - elapsedSeconds) : targetSeconds;
  const progress = Math.min(1, Math.max(0, 1 - secondsLeft / targetSeconds));

  const handleSelectPreset = (minutes: number) => {
    if (isRunning) return;
    setSelectedMinutes(minutes);
    setRecentWilted(false);
    setFeedback(null);
  };

  const handleStart = () => {
    completedRef.current = false;
    setConfirmingGiveUp(false);
    setRecentWilted(false);
    setFeedback(null);
    setLiveSessionId(`focus-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    const now = Date.now();
    setNowMs(now);
    setStartTimestampMs(now);
  };

  const handleConfirmGiveUp = () => {
    if (startTimestampMs === null) return;
    const elapsed = Math.max(0, Math.floor((Date.now() - startTimestampMs) / 1000));
    if (elapsed >= FOCUS_GIVE_UP_MIN_LOG_SECONDS) {
      const loggedMinutes = Math.max(1, Math.min(600, Math.round(elapsed / 60)));
      onCompleteSession(loggedMinutes, sessionLabel.trim() || 'Focus session', {
        id: liveSessionId,
        type: 'work',
        status: 'cancelled',
        mode: 'custom',
        startedAt: new Date(startTimestampMs).toISOString(),
        plannedMinutes: selectedMinutes,
      });
      setFeedback(`Session ended (${loggedMinutes} min counted as cancelled).`);
    } else {
      setFeedback('Stopped under 60s — nothing logged.');
    }
    setRecentWilted(true);
    setStartTimestampMs(null);
    setConfirmingGiveUp(false);
  };

  const handleLogManualNow = () => {
    const minutesToLog =
      startTimestampMs !== null
        ? Math.max(1, Math.round(elapsedSeconds / 60) || selectedMinutes)
        : selectedMinutes;
    const idToLog =
      startTimestampMs !== null
        ? liveSessionId
        : `focus-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    onCompleteSession(minutesToLog, sessionLabel.trim() || 'Focus session', {
      id: idToLog,
      type: 'work',
      status: 'completed',
      mode: 'custom',
      startedAt:
        startTimestampMs !== null ? new Date(startTimestampMs).toISOString() : undefined,
      plannedMinutes: selectedMinutes,
    });
    setRecentWilted(false);
    setStartTimestampMs(null);
    setConfirmingGiveUp(false);
    setFeedback('Session logged to your daily focus history.');
  };

  const clock = formatTimerClock(secondsLeft);

  return (
    <section className="editorial-rise editorial-rise-4 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
      <div className="flex items-center justify-between gap-4 mb-4">
        <div>
          <span className="editorial-kicker">
            <span className="editorial-marker" aria-hidden="true">
              {compact ? '04' : '01'}
            </span>
            <span className="editorial-kicker-text">Chronometer</span>
          </span>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Focus Timer
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Uninterrupted work blocks log directly to your daily total
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg shrink-0">
          {PRESETS.map((preset) => (
            <button
              key={preset.minutes}
              type="button"
              disabled={isRunning}
              onClick={() => handleSelectPreset(preset.minutes)}
              className={`px-2.5 py-1 text-xs font-mono tabular-nums font-medium rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                selectedMinutes === preset.minutes
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className={compact ? 'py-2' : 'py-5'}>
        {style === 'celestial' ? (
          (() => {
            const size = compact ? 168 : 204;
            const center = size / 2;
            const orbitRadius = compact ? 70 : 86;
            const orbDiameter = compact ? 104 : 128;
            const circumference = 2 * Math.PI * orbitRadius;
            const dashOffset = circumference * (1 - Math.min(1, Math.max(0, progress)));
            const progressAngle = progress * Math.PI * 2 - Math.PI / 2;
            const moteX = center + orbitRadius * Math.cos(progressAngle);
            const moteY = center + orbitRadius * Math.sin(progressAngle);

            return (
              <div className="celestial-orb-stage mb-4">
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
                        id={`celestial-orb-glow-${compact ? 'c' : 'f'}`}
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
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                      transform={`rotate(-90 ${center} ${center})`}
                      filter={`url(#celestial-orb-glow-${compact ? 'c' : 'f'})`}
                      style={{ transition: 'stroke-dashoffset 450ms ease' }}
                    />
                    <circle
                      cx={moteX}
                      cy={moteY}
                      r="4.2"
                      fill="#f8faff"
                      filter={`url(#celestial-orb-glow-${compact ? 'c' : 'f'})`}
                    />
                  </svg>
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center pointer-events-none">
                    <div
                      className={`editorial-timer-display font-mono tabular-nums font-semibold tracking-tight text-slate-100 ${
                        compact ? 'text-2xl' : 'text-3xl'
                      }`}
                    >
                      {clock}
                    </div>
                    <span className="mt-1 text-[11px] font-mono tabular-nums text-slate-400">
                      {Math.round(progress * 100)}% elapsed
                    </span>
                  </div>
                </div>
                <div className="flex justify-center mt-2">
                  <FocusLivePlant
                    compact
                    sessionId={liveSessionId}
                    elapsedSeconds={elapsedSeconds}
                    targetDurationSeconds={targetSeconds}
                    isRunning={isRunning}
                    isWilted={recentWilted}
                    reducedMotion={reducedMotion}
                  />
                </div>
              </div>
            );
          })()
        ) : (
          <>
            <div className="flex items-center justify-between gap-4 mb-3">
              <div>
                <div
                  className={`editorial-timer-display font-mono tabular-nums font-semibold tracking-tight text-slate-900 dark:text-slate-100 ${
                    compact ? 'text-4xl' : 'text-5xl'
                  }`}
                >
                  {clock}
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {Math.round(progress * 100)}% elapsed
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <FocusLivePlant
                  compact
                  sessionId={liveSessionId}
                  elapsedSeconds={elapsedSeconds}
                  targetDurationSeconds={targetSeconds}
                  isRunning={isRunning}
                  isWilted={recentWilted}
                  reducedMotion={reducedMotion}
                />
                {isDoodle && (
                  <div className="shrink-0">
                    <DoodleMascot
                      state={isRunning ? 'focused' : feedback ? 'celebrating' : 'idle'}
                      size={compact ? 58 : 70}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mb-4">
              <div
                className="h-full bg-blue-600 dark:bg-blue-500 transition-[width] duration-300"
                style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }}
              />
            </div>
          </>
        )}

        <div className="mb-4">
          <label htmlFor="focus-session-label" className="sr-only">
            Session intention
          </label>
          <input
            id="focus-session-label"
            type="text"
            value={sessionLabel}
            onChange={(e) => setSessionLabel(e.target.value)}
            placeholder="What are you focusing on?"
            className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
          />
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          {!isRunning ? (
            <button
              type="button"
              onClick={handleStart}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Start</span>
            </button>
          ) : !confirmingGiveUp ? (
            <button
              type="button"
              onClick={() => setConfirmingGiveUp(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors whitespace-nowrap shrink-0"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Give up</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleConfirmGiveUp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0"
              >
                Confirm Give Up
              </button>
              <button
                type="button"
                onClick={() => setConfirmingGiveUp(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                Keep Focusing
              </button>
            </div>
          )}

          {!isRunning && (
            <button
              type="button"
              onClick={handleLogManualNow}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Complete & Log</span>
            </button>
          )}
        </div>

        {isRunning && confirmingGiveUp && (
          <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
            {elapsedSeconds < FOCUS_GIVE_UP_MIN_LOG_SECONDS
              ? 'Under 60 seconds elapsed — giving up logs nothing.'
              : 'Over 60 seconds elapsed — elapsed minutes count toward totals as cancelled.'}
          </p>
        )}

        {feedback && (
          <p className="mt-3 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
            {feedback}
          </p>
        )}
      </div>
    </section>
  );
}
