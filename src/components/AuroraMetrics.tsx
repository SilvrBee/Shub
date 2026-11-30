import { useEffect, useRef, useState } from 'react';

interface AnimatedMetricValueProps {
  value: number;
  decimals?: number;
  suffix?: string;
  animate: boolean;
}

export function AnimatedMetricValue({
  value,
  decimals = 0,
  suffix = '',
  animate,
}: AnimatedMetricValueProps) {
  const [displayValue, setDisplayValue] = useState<number>(() => (animate ? 0 : value));
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    if (!animate) {
      setDisplayValue(value);
      return;
    }

    const from = hasAnimatedRef.current ? displayValue : 0;
    hasAnimatedRef.current = true;
    const duration = 680;
    let rafId = 0;
    let startTime: number | null = null;

    const tick = (now: number) => {
      if (startTime === null) startTime = now;
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayValue(from + (value - from) * eased);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setDisplayValue(value);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
    // Intentionally omit displayValue from dependencies so updates animate smoothly from prior value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, animate]);

  const formatted =
    decimals > 0 ? displayValue.toFixed(decimals) : Math.round(displayValue).toString();

  return (
    <>
      {formatted}
      {suffix}
    </>
  );
}
