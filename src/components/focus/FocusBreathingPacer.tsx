import { useEffect, useState } from 'react';
import { Square, Wind } from 'lucide-react';

interface FocusBreathingPacerProps {
  reducedMotion?: boolean;
}

const PHASES = [
  { label: 'Inhale', seconds: 4 },
  { label: 'Hold', seconds: 4 },
  { label: 'Exhale', seconds: 6 },
] as const;

export function FocusBreathingPacer({ reducedMotion = false }: FocusBreathingPacerProps) {
  const [active, setActive] = useState(false);
  const [tickSec, setTickSec] = useState(0);

  useEffect(() => {
    if (!active) {
      setTickSec(0);
      return;
    }
    const id = window.setInterval(() => {
      setTickSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [active]);

  const cycleLen = 14;
  const posInCycle = tickSec % cycleLen;
  let currentPhase: (typeof PHASES)[number] = PHASES[0];
  let phaseSecond = posInCycle;
  if (posInCycle >= 8) {
    currentPhase = PHASES[2];
    phaseSecond = posInCycle - 8;
  } else if (posInCycle >= 4) {
    currentPhase = PHASES[1];
    phaseSecond = posInCycle - 4;
  }
  const remainingInPhase = currentPhase.seconds - phaseSecond;

  const scale =
    !active || reducedMotion
      ? 1
      : currentPhase.label === 'Inhale'
        ? 0.85 + 0.25 * ((phaseSecond + 1) / 4)
        : currentPhase.label === 'Hold'
          ? 1.1
          : 1.1 - 0.25 * ((phaseSecond + 1) / 6);

  return (
    <div className="pt-3 border-t border-[var(--cadence-border-subtle)] flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-transform duration-700"
          style={{
            transform: `scale(${scale})`,
            background: active
              ? 'color-mix(in srgb, var(--cadence-area-body) 22%, transparent)'
              : 'color-mix(in srgb, var(--cadence-border-color) 40%, transparent)',
          }}
        >
          <Wind
            className={`w-3.5 h-3.5 ${
              active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
            }`}
            aria-hidden="true"
          />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
            {active ? `${currentPhase.label} · ${remainingInPhase}s` : '4-4-6 Breathing reset'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {active ? `Cycle ${Math.floor(tickSec / cycleLen) + 1}` : 'Calm reset before a block'}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setActive((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
          active
            ? 'bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600'
            : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700'
        }`}
      >
        {active && <Square className="w-2.5 h-2.5" aria-hidden="true" />}
        <span>{active ? 'Stop' : 'Breathe'}</span>
      </button>
    </div>
  );
}
