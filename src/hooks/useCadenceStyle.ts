import { useEffect, useState } from 'react';
import { AppStyleId } from '../types/dashboard';
import { VALID_STYLES } from '../styles/stylesConfig';

function readDomStyle(): AppStyleId {
  if (typeof document === 'undefined') return 'classic';
  const raw = document.documentElement.getAttribute('data-style');
  if (raw && VALID_STYLES.has(raw)) {
    return raw as AppStyleId;
  }
  return 'classic';
}

export function useCadenceStyle(): AppStyleId {
  const [style, setStyle] = useState<AppStyleId>(readDomStyle);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    setStyle(readDomStyle());

    const observer = new MutationObserver(() => {
      setStyle(readDomStyle());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-style'],
    });
    return () => observer.disconnect();
  }, []);

  return style;
}

export function isDoodleStyle(style: AppStyleId | string | null | undefined): boolean {
  return style === 'doodle';
}

export function useIsDoodleTheme(): boolean {
  return isDoodleStyle(useCadenceStyle());
}

export function useDoodleCelebratePulse(durationMs = 1800): boolean {
  const isDoodle = useIsDoodleTheme();
  const [celebrating, setCelebrating] = useState(false);

  useEffect(() => {
    if (!isDoodle || typeof window === 'undefined') {
      setCelebrating(false);
      return;
    }
    let timer: number | null = null;
    const handleCelebrate = () => {
      setCelebrating(true);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => setCelebrating(false), durationMs);
    };
    window.addEventListener('cadence:doodle-celebrate', handleCelebrate);
    return () => {
      window.removeEventListener('cadence:doodle-celebrate', handleCelebrate);
      if (timer) window.clearTimeout(timer);
    };
  }, [durationMs, isDoodle]);

  return isDoodle && celebrating;
}
