import { useEffect, useMemo, useRef, useState } from 'react';
import { useIsDoodleTheme } from '../hooks/useCadenceStyle';
import { drawPlant2D } from '../utils/forestCanvasRenderer';
import { resolveForestThemePalette, shadeHex } from '../utils/forestTheme';
import {
  FOREST_SPECIES_BY_ID,
  ForestSpeciesId,
  computeLiveGrowthState,
} from '../utils/forestUtils';

interface FocusLivePlantProps {
  sessionId: string;
  elapsedSeconds: number;
  targetDurationSeconds: number | null;
  isRunning: boolean;
  isWilted?: boolean;
  reducedMotion?: boolean;
  compact?: boolean;
}

function FallbackPlantGlyph({
  species,
  wilted,
}: {
  species: ForestSpeciesId;
  wilted: boolean;
}) {
  const leafFill = wilted
    ? 'var(--cadence-area-muted, #8d8072)'
    : species === 'cherry-blossom'
      ? 'var(--cadence-area-projects, #f38db3)'
      : species === 'tall-flower'
        ? 'var(--cadence-area-people, #f59e0b)'
        : 'var(--cadence-area-body, #359654)';
  const trunkFill = wilted ? '#685e55' : species === 'birch' ? '#eae4d7' : '#7a5438';

  return (
    <svg
      viewBox="0 0 64 64"
      className="w-12 h-12"
      aria-hidden="true"
    >
      <ellipse cx="32" cy="54" rx="18" ry="5" fill="currentColor" opacity="0.14" />
      <g transform={wilted ? 'rotate(10 32 52)' : undefined}>
        <path
          d="M29 52 L30.5 31 L33.5 31 L35 52 Z"
          fill={trunkFill}
        />
        <circle cx="32" cy="24" r="11" fill={leafFill} />
        <circle cx="24" cy="28" r="7.5" fill={leafFill} opacity="0.9" />
        <circle cx="40" cy="28" r="7.5" fill={leafFill} opacity="0.9" />
      </g>
    </svg>
  );
}

export function FocusLivePlant({
  sessionId,
  elapsedSeconds,
  targetDurationSeconds,
  isRunning,
  isWilted = false,
  reducedMotion = false,
  compact = false,
}: FocusLivePlantProps) {
  const isDoodle = useIsDoodleTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasUnavailable, setCanvasUnavailable] = useState(false);

  const growth = useMemo(
    () =>
      computeLiveGrowthState({
        sessionId,
        elapsedSeconds,
        targetDurationSeconds,
        isRunning,
        isWilted,
      }),
    [sessionId, elapsedSeconds, targetDurationSeconds, isRunning, isWilted]
  );

  const growthRef = useRef(growth);
  growthRef.current = growth;
  const isRunningRef = useRef(isRunning);
  isRunningRef.current = isRunning;
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const currentScaleRef = useRef(growth.visualScale);
  const drawNowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const canvas = canvasRef.current;
    const wrapper = containerRef.current;
    if (!canvas || !wrapper) return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) {
      setCanvasUnavailable(true);
      return;
    }

    let disposed = false;
    let isVisible = true;
    let frameId = 0;
    let lastTime = performance.now();
    let palette = resolveForestThemePalette();

    const syncSize = () => {
      const box = canvas.parentElement;
      const w = Math.max(64, box?.clientWidth || (compact ? 80 : 104));
      const h = Math.max(64, box?.clientHeight || (compact ? 80 : 104));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      return { w, h, dpr };
    };

    let dims = syncSize();

    const renderFrame = (now: number) => {
      if (disposed || !ctx) return;
      const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const g = growthRef.current;
      const rm = reducedMotionRef.current;
      const running = isRunningRef.current;

      // Smoothly damp growth scale toward target
      if (rm) {
        currentScaleRef.current = g.visualScale;
      } else {
        const alpha = 1 - Math.exp(-6 * dt);
        currentScaleRef.current += (g.visualScale - currentScaleRef.current) * alpha;
      }

      const { w, h, dpr } = dims;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Soft sky atmosphere wash behind planter
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, palette.skyTopHex);
      skyGrad.addColorStop(1, palette.skyBottomHex);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      const centerX = w * 0.5;
      const groundY = h * 0.8;
      const planterRx = w * 0.31;
      const planterRy = planterRx * 0.42;

      // Subtle isometric grass & soil planter disk
      ctx.fillStyle = palette.ambientShadowRgba;
      ctx.beginPath();
      ctx.ellipse(centerX, groundY + 7, planterRx * 0.96, planterRy * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(centerX, groundY + 5, planterRx * 0.94, planterRy * 0.92, 0, 0, Math.PI, false);
      ctx.lineTo(centerX - planterRx, groundY);
      ctx.ellipse(centerX, groundY, planterRx, planterRy, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fillStyle = palette.groundRimHex;
      ctx.fill();
      if (palette.isDoodle || palette.isHighContrast) {
        ctx.strokeStyle = palette.inkOutlineHex;
        ctx.lineWidth = palette.isHighContrast ? 1.75 : 1.25;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.ellipse(centerX, groundY, planterRx, planterRy, 0, 0, Math.PI * 2);
      ctx.fillStyle = palette.groundTopHex;
      ctx.fill();
      ctx.strokeStyle =
        palette.isDoodle || palette.isHighContrast
          ? palette.inkOutlineHex
          : shadeHex(palette.groundMidHex, palette.isDark ? -0.35 : -0.18);
      ctx.lineWidth = palette.isHighContrast ? 1.6 : 1.15;
      ctx.stroke();

      // Gentle breeze sway only when running & motion allowed
      const swayRad =
        !rm && running
          ? Math.sin(now * 0.0022) * (g.wilted ? 0.015 : 0.045)
          : 0;

      // Scale visual plant cleanly into the planter box
      const boxScaleFactor = (w / 96) * 0.78;
      ctx.save();
      ctx.translate(centerX, groundY + 1);
      drawPlant2D(ctx, {
        species: g.species,
        variant: g.variant,
        sizeTier: g.sizeTier,
        scale: currentScaleRef.current * boxScaleFactor,
        wilted: g.wilted,
        swayRad,
        palette,
        drawShadow: true,
      });
      ctx.restore();
      ctx.restore();
    };

    const stopLoop = () => {
      if (frameId) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      }
    };

    const startOrRenderOnce = () => {
      stopLoop();
      if (disposed || !isVisible || document.hidden) return;
      renderFrame(performance.now());
      if (!reducedMotionRef.current && (isRunningRef.current || Math.abs(currentScaleRef.current - growthRef.current.visualScale) > 0.005)) {
        const loop = (t: number) => {
          if (disposed || !isVisible || document.hidden) return;
          renderFrame(t);
          if (
            !reducedMotionRef.current &&
            (isRunningRef.current ||
              Math.abs(currentScaleRef.current - growthRef.current.visualScale) > 0.005)
          ) {
            frameId = window.requestAnimationFrame(loop);
          } else {
            frameId = 0;
          }
        };
        frameId = window.requestAnimationFrame(loop);
      }
    };

    drawNowRef.current = () => {
      palette = resolveForestThemePalette();
      startOrRenderOnce();
    };

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            isVisible = entries.some((e) => e.isIntersecting);
            if (isVisible) startOrRenderOnce();
            else stopLoop();
          })
        : null;
    io?.observe(wrapper);

    const onVisibility = () => {
      if (!document.hidden && isVisible) startOrRenderOnce();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (disposed) return;
            dims = syncSize();
            startOrRenderOnce();
          })
        : null;
    if (canvas.parentElement) ro?.observe(canvas.parentElement);

    const mo = new MutationObserver(() => {
      palette = resolveForestThemePalette();
      startOrRenderOnce();
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-style', 'data-theme'],
    });

    startOrRenderOnce();

    return () => {
      disposed = true;
      drawNowRef.current = null;
      stopLoop();
      io?.disconnect();
      ro?.disconnect();
      mo.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [compact]);

  useEffect(() => {
    drawNowRef.current?.();
  }, [
    growth.species,
    growth.variant,
    growth.wilted,
    growth.visualScale,
    isRunning,
    reducedMotion,
    isDoodle,
  ]);

  const speciesMeta = FOREST_SPECIES_BY_ID[growth.species];
  const boxSizeClass = compact ? 'w-20 h-20' : 'w-24 h-24 sm:w-28 sm:h-28';

  return (
    <div
      ref={containerRef}
      className="flex flex-col items-center gap-1.5 shrink-0"
      aria-label={`Live ${speciesMeta.label}: ${growth.stageLabel}`}
    >
      <div
        className={`${boxSizeClass} rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17]/70 overflow-hidden flex items-center justify-center relative text-slate-700 dark:text-slate-300`}
      >
        {canvasUnavailable ? (
          <FallbackPlantGlyph species={growth.species} wilted={growth.wilted} />
        ) : (
          <canvas
            ref={canvasRef}
            className="w-full h-full block"
            aria-hidden="true"
          />
        )}
      </div>

      <div className="text-center leading-tight max-w-[116px]">
        <p className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">
          {speciesMeta.label}
        </p>
        <p
          className={`text-[10px] font-mono tabular-nums truncate ${
            growth.wilted
              ? 'cadence-status-warning'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {growth.stageLabel}
        </p>
      </div>
    </div>
  );
}
