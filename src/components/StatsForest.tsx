import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  Pause,
  Plus,
  RotateCcw,
  Wind,
  X,
} from 'lucide-react';
import { FocusSession } from '../types/dashboard';
import {
  ISO_TILE_X,
  ISO_TILE_Y,
  drawIsometricIsland,
  drawPlant2D,
  drawTerrainStone,
  projectIso,
} from '../utils/forestCanvasRenderer';
import { ForestThemePalette, resolveForestThemePalette } from '../utils/forestTheme';
import {
  FOREST_SPECIES_BY_ID,
  ForestPeriodMode,
  PlacedForestPlant,
  buildForestLayout,
  computeForestStats,
  deriveForestPlants,
  filterForestPlantsByPeriod,
  formatForestPeriodLabel,
  getDefaultForestPeriodKey,
  getPlantSizeLabel,
  hashSessionId,
  shiftForestPeriodKey,
} from '../utils/forestUtils';
import { EmptyStateIllustration } from './EmptyStateIllustration';

interface StatsForestProps {
  focusSessions: FocusSession[];
  reducedMotion?: boolean;
  embedded?: boolean;
}

interface PerimeterStone {
  kind: 'stone';
  worldX: number;
  worldZ: number;
  depth: number;
  size: number;
  seed: number;
}

interface RenderPlantItem {
  kind: 'plant';
  placed: PlacedForestPlant;
  isoX: number;
  isoY: number;
  depth: number;
  swayPhase: number;
  flipX: boolean;
  shadeOffset: number;
}

type RenderableItem = PerimeterStone | RenderPlantItem;

interface CameraState {
  panX: number;
  panY: number;
  zoom: number;
}

function formatDisplayDate(dateKey: string): string {
  const parts = dateKey.split('-').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateKey;
  }
  const [y, m, d] = parts;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function computeFitZoom(
  groundRadius: number,
  viewportW: number,
  viewportH: number
): number {
  const islandWidth = groundRadius * ISO_TILE_X * 2.95;
  const islandHeight = groundRadius * ISO_TILE_Y * 2.95 + 110;
  const zW = (viewportW * 0.9) / Math.max(160, islandWidth);
  const zH = (viewportH * 0.86) / Math.max(140, islandHeight);
  return Math.max(0.48, Math.min(1.45, Math.min(zW, zH)));
}

function FallbackForestSvg({
  placed,
  groundRadius,
  selectedPlant,
  onSelectPlant,
}: {
  placed: PlacedForestPlant[];
  groundRadius: number;
  selectedPlant: PlacedForestPlant | null;
  onSelectPlant: (plant: PlacedForestPlant | null) => void;
}) {
  const rx = groundRadius * ISO_TILE_X * 1.44;
  const ry = groundRadius * ISO_TILE_Y * 1.44;
  const padX = Math.max(220, rx + 70);
  const padY = Math.max(140, ry + 80);

  return (
    <svg
      viewBox={`${-padX} ${-padY} ${padX * 2} ${padY * 2}`}
      className="w-full h-full select-none"
      role="img"
      aria-label="Isometric focus forest"
    >
      <ellipse cx={0} cy={18} rx={rx * 0.96} ry={ry * 0.96} fill="#7e6750" opacity="0.55" />
      <ellipse cx={0} cy={0} rx={rx} ry={ry} fill="#6ea973" stroke="#4f8354" strokeWidth="2" />
      {placed
        .slice()
        .sort((a, b) => a.x + a.z - (b.x + b.z))
        .map((item) => {
          const iso = projectIso(item.x, item.z);
          const r = Math.max(8, item.scale * 16);
          const isSelected = selectedPlant?.plant.sessionId === item.plant.sessionId;
          const color = item.plant.wilted
            ? '#8b7f71'
            : item.plant.species === 'cherry-blossom'
              ? '#f28eb2'
              : item.plant.species === 'tall-flower'
                ? '#f4b942'
                : '#359454';
          return (
            <g
              key={item.plant.sessionId}
              transform={`translate(${iso.x.toFixed(1)}, ${iso.y.toFixed(1)})`}
              onClick={() => onSelectPlant(isSelected ? null : item)}
              style={{ cursor: 'pointer' }}
            >
              {isSelected && (
                <ellipse
                  cx={0}
                  cy={2}
                  rx={r * 0.85}
                  ry={r * 0.42}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="2.5"
                />
              )}
              <ellipse cx={r * 0.25} cy={2} rx={r * 0.65} ry={r * 0.3} fill="#0f172a" opacity="0.18" />
              <rect x={-r * 0.14} y={-r * 0.85} width={r * 0.28} height={r * 0.9} rx={2} fill="#6d4c36" />
              <circle cx={0} cy={-r * 1.15} r={r * 0.72} fill={color} />
            </g>
          );
        })}
    </svg>
  );
}

export function StatsForest({
  focusSessions,
  reducedMotion = false,
  embedded = false,
}: StatsForestProps) {
  const [periodMode, setPeriodMode] = useState<ForestPeriodMode>('month');
  const [periodKey, setPeriodKey] = useState<string>(() =>
    getDefaultForestPeriodKey('month')
  );
  const [userStoppedMotion, setUserStoppedMotion] = useState(false);
  const [hoveredPlant, setHoveredPlant] = useState<PlacedForestPlant | null>(null);
  const [selectedPlant, setSelectedPlant] = useState<PlacedForestPlant | null>(null);
  const [canvasUnavailable, setCanvasUnavailable] = useState(false);

  const viewportWrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const allPlants = useMemo(
    () => deriveForestPlants(focusSessions),
    [focusSessions]
  );

  const periodPlants = useMemo(
    () => filterForestPlantsByPeriod(allPlants, periodMode, periodKey),
    [allPlants, periodMode, periodKey]
  );

  const { placed, groundRadius } = useMemo(
    () => buildForestLayout(periodPlants),
    [periodPlants]
  );

  const stats = useMemo(
    () => computeForestStats(periodPlants),
    [periodPlants]
  );

  // Build deterministic, back-to-front depth-sorted renderables
  const renderables = useMemo<RenderableItem[]>(() => {
    const items: RenderableItem[] = [];

    // Perimeter stones along meadow boundary
    const stoneCount = 14;
    const stoneRad = groundRadius * 0.95;
    for (let i = 0; i < stoneCount; i++) {
      const ang = (i / stoneCount) * Math.PI * 2 + 0.27;
      const wx = Math.cos(ang) * stoneRad;
      const wz = Math.sin(ang) * stoneRad;
      items.push({
        kind: 'stone',
        worldX: wx,
        worldZ: wz,
        depth: wx + wz,
        size: 5.5 + (i % 4) * 1.8,
        seed: i,
      });
    }

    for (const p of placed) {
      const iso = projectIso(p.x, p.z);
      const h = hashSessionId(p.plant.sessionId);
      items.push({
        kind: 'plant',
        placed: p,
        isoX: iso.x,
        isoY: iso.y,
        depth: p.x + p.z,
        swayPhase: ((h % 628) / 100),
        flipX: (h & 1) === 1,
        shadeOffset: ((h % 13) - 6) * 0.01,
      });
    }

    items.sort((a, b) => a.depth - b.depth);
    return items;
  }, [placed, groundRadius]);

  const activeTooltipPlant = selectedPlant ?? hoveredPlant;

  const placedRef = useRef(placed);
  placedRef.current = placed;
  const renderablesRef = useRef(renderables);
  renderablesRef.current = renderables;
  const groundRadiusRef = useRef(groundRadius);
  groundRadiusRef.current = groundRadius;
  const hoveredPlantRef = useRef(hoveredPlant);
  hoveredPlantRef.current = hoveredPlant;
  const selectedPlantRef = useRef(selectedPlant);
  selectedPlantRef.current = selectedPlant;

  const breezeActive = !reducedMotion && !userStoppedMotion;
  const breezeActiveRef = useRef(breezeActive);
  breezeActiveRef.current = breezeActive;

  const cameraRef = useRef<CameraState>({ panX: 0, panY: 16, zoom: 1 });

  const controlsApiRef = useRef<{
    redraw: (recenter?: boolean) => void;
    resetView: () => void;
    zoomBy: (factor: number) => void;
    syncMotion: () => void;
  } | null>(null);

  const handleChangeMode = (nextMode: ForestPeriodMode) => {
    if (nextMode === periodMode) return;
    setPeriodMode(nextMode);
    if (nextMode === 'year') {
      setPeriodKey((prev) => prev.slice(0, 4) || getDefaultForestPeriodKey('year'));
    } else {
      const nowMonth = getDefaultForestPeriodKey('month');
      setPeriodKey((prev) =>
        prev.length >= 7
          ? prev.slice(0, 7)
          : `${prev.slice(0, 4)}-${nowMonth.slice(5, 7)}`
      );
    }
    setHoveredPlant(null);
    setSelectedPlant(null);
  };

  const handleShiftPeriod = (delta: -1 | 1) => {
    setPeriodKey((prev) => shiftForestPeriodKey(periodMode, prev, delta));
    setHoveredPlant(null);
    setSelectedPlant(null);
  };

  useEffect(() => {
    setSelectedPlant(null);
    setHoveredPlant(null);
  }, [periodMode, periodKey]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (placed.length === 0) return;

    const wrapperEl = viewportWrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapperEl || !canvas) return;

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
    let palette: ForestThemePalette = resolveForestThemePalette();

    const motes = Array.from({ length: 8 }, (_, idx) => ({
      baseX: ((idx * 97) % 340) - 170,
      baseY: ((idx * 61) % 180) - 110,
      speed: 0.45 + (idx % 3) * 0.18,
      radius: 1.5 + (idx % 2) * 0.7,
    }));

    const syncCanvasSize = () => {
      const w = Math.max(260, wrapperEl.clientWidth || 720);
      const h = Math.max(220, wrapperEl.clientHeight || 360);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      return { w, h, dpr };
    };

    let dims = syncCanvasSize();

    const clampPan = (panX: number, panY: number, zoom: number) => {
      const r = groundRadiusRef.current;
      const maxX = Math.max(180, r * ISO_TILE_X * 1.45 * zoom);
      const maxY = Math.max(120, r * ISO_TILE_Y * 1.65 * zoom);
      return {
        panX: Math.max(-maxX, Math.min(maxX, panX)),
        panY: Math.max(-maxY, Math.min(maxY, panY)),
      };
    };

    const resetView = () => {
      const fit = computeFitZoom(groundRadiusRef.current, dims.w, dims.h);
      cameraRef.current = {
        panX: 0,
        panY: Math.round(dims.h * 0.07),
        zoom: fit,
      };
    };

    resetView();

    const drawScene = (now: number) => {
      if (disposed || !ctx) return;
      const { w, h, dpr } = dims;
      const cam = cameraRef.current;
      const items = renderablesRef.current;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Sky gradient backdrop
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, palette.skyTopHex);
      skyGrad.addColorStop(1, palette.skyBottomHex);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle atmospheric sun halo in upper-left
      const sunGrad = ctx.createRadialGradient(
        w * 0.16,
        h * 0.14,
        4,
        w * 0.16,
        h * 0.14,
        Math.max(w, h) * 0.42
      );
      sunGrad.addColorStop(
        0,
        palette.isDark
          ? 'rgba(147, 197, 253, 0.08)'
          : 'rgba(255, 252, 232, 0.55)'
      );
      sunGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, w, h);

      // World transform
      ctx.translate(w * 0.5 + cam.panX, h * 0.52 + cam.panY);
      ctx.scale(cam.zoom, cam.zoom);

      // 1. Sculpted 2.5D isometric meadow island
      drawIsometricIsland(ctx, groundRadiusRef.current, palette);

      const highlightedId =
        selectedPlantRef.current?.plant.sessionId ??
        hoveredPlantRef.current?.plant.sessionId ??
        null;

      const motionAllowed = breezeActiveRef.current;
      const timeSec = now * 0.001;

      // 2. Depth-sorted stones & botanical specimens (back-to-front)
      for (const item of items) {
        if (item.kind === 'stone') {
          const iso = projectIso(item.worldX, item.worldZ);
          drawTerrainStone(ctx, iso.x, iso.y, item.size, item.seed, palette);
          continue;
        }

        const { placed: p, isoX, isoY, swayPhase, flipX, shadeOffset } = item;
        const isHighlighted = highlightedId === p.plant.sessionId;

        if (isHighlighted) {
          const ringRx = Math.max(14, p.scale * 22);
          const ringRy = ringRx * 0.48;
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(isoX, isoY + 1, ringRx, ringRy, 0, 0, Math.PI * 2);
          ctx.fillStyle = palette.isDark
            ? 'rgba(96, 165, 250, 0.18)'
            : 'rgba(37, 99, 235, 0.14)';
          ctx.fill();
          ctx.strokeStyle = palette.ringAccentHex;
          ctx.lineWidth = 2 / Math.max(0.6, cam.zoom);
          ctx.stroke();
          ctx.restore();
        }

        const swayRad = motionAllowed
          ? Math.sin(timeSec * 1.45 + swayPhase) * (p.plant.wilted ? 0.012 : 0.036)
          : 0;

        ctx.save();
        ctx.translate(isoX, isoY);
        drawPlant2D(ctx, {
          species: p.plant.species,
          variant: p.plant.variant,
          sizeTier: p.plant.sizeTier,
          scale: p.scale,
          wilted: p.plant.wilted,
          swayRad,
          flipX,
          shadeOffset,
          palette,
          drawShadow: true,
        });
        ctx.restore();
      }

      // 3. Gentle floating sunlit motes above the grove when breeze is enabled
      if (motionAllowed) {
        ctx.fillStyle = palette.moteColorRgba;
        for (let i = 0; i < motes.length; i++) {
          const m = motes[i];
          const mx = m.baseX + Math.sin(timeSec * m.speed + i) * 18;
          const my = m.baseY - 45 + Math.cos(timeSec * m.speed * 0.8 + i * 2) * 10;
          ctx.beginPath();
          ctx.arc(mx, my, m.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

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
      drawScene(performance.now());
      if (breezeActiveRef.current) {
        const tick = (t: number) => {
          if (disposed || !isVisible || document.hidden || !breezeActiveRef.current) {
            frameId = 0;
            return;
          }
          drawScene(t);
          frameId = window.requestAnimationFrame(tick);
        };
        frameId = window.requestAnimationFrame(tick);
      }
    };

    // Hit-test front-to-back in screen pixels
    const pickPlantAt = (clientX: number, clientY: number): PlacedForestPlant | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;

      const cam = cameraRef.current;
      const worldCanvasX = (sx - (dims.w * 0.5 + cam.panX)) / cam.zoom;
      const worldCanvasY = (sy - (dims.h * 0.52 + cam.panY)) / cam.zoom;

      const items = renderablesRef.current;
      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        if (item.kind !== 'plant') continue;
        const p = item.placed;
        const pxH = p.scale * 46;
        const rx = Math.max(15, pxH * 0.44);
        const ry = Math.max(20, pxH * 0.58);
        const cy = item.isoY - pxH * 0.46;
        const dx = (worldCanvasX - item.isoX) / rx;
        const dy = (worldCanvasY - cy) / ry;
        if (dx * dx + dy * dy <= 1.15) {
          return p;
        }
      }
      return null;
    };

    let dragStart: { x: number; y: number; panX: number; panY: number } | null = null;
    let draggedMoved = false;

    const onPointerDown = (e: PointerEvent) => {
      dragStart = {
        x: e.clientX,
        y: e.clientY,
        panX: cameraRef.current.panX,
        panY: cameraRef.current.panY,
      };
      draggedMoved = false;
      canvas.style.cursor = 'grabbing';
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unsupported
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (dragStart) {
        const dx = e.clientX - dragStart.x;
        const dy = e.clientY - dragStart.y;
        if (Math.hypot(dx, dy) > 4) {
          draggedMoved = true;
        }
        const clamped = clampPan(
          dragStart.panX + dx,
          dragStart.panY + dy,
          cameraRef.current.zoom
        );
        cameraRef.current = {
          ...cameraRef.current,
          panX: clamped.panX,
          panY: clamped.panY,
        };
        if (!breezeActiveRef.current) drawScene(performance.now());
        return;
      }

      if (e.pointerType === 'touch') return;
      const hit = pickPlantAt(e.clientX, e.clientY);
      canvas.style.cursor = hit ? 'pointer' : 'grab';
      if (hoveredPlantRef.current?.plant.sessionId !== hit?.plant.sessionId) {
        hoveredPlantRef.current = hit;
        setHoveredPlant(hit);
        if (!breezeActiveRef.current) drawScene(performance.now());
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      canvas.style.cursor = 'grab';
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      if (dragStart && !draggedMoved) {
        const hit = pickPlantAt(e.clientX, e.clientY);
        selectedPlantRef.current = hit;
        setSelectedPlant(hit);
        if (!breezeActiveRef.current) drawScene(performance.now());
      }
      dragStart = null;
      draggedMoved = false;
    };

    const onPointerLeave = () => {
      if (!dragStart) {
        canvas.style.cursor = 'grab';
        if (hoveredPlantRef.current) {
          hoveredPlantRef.current = null;
          setHoveredPlant(null);
          if (!breezeActiveRef.current) drawScene(performance.now());
        }
      }
    };

    const applyZoomAt = (nextZoomRaw: number, clientX?: number, clientY?: number) => {
      const prev = cameraRef.current;
      const nextZoom = Math.max(0.45, Math.min(2.6, nextZoomRaw));
      if (Math.abs(nextZoom - prev.zoom) < 0.001) return;

      let nextPanX = prev.panX;
      let nextPanY = prev.panY;

      if (typeof clientX === 'number' && typeof clientY === 'number') {
        const rect = canvas.getBoundingClientRect();
        const sx = clientX - rect.left;
        const sy = clientY - rect.top;
        const originX = dims.w * 0.5;
        const originY = dims.h * 0.52;
        const wx = (sx - originX - prev.panX) / prev.zoom;
        const wy = (sy - originY - prev.panY) / prev.zoom;
        nextPanX = sx - originX - wx * nextZoom;
        nextPanY = sy - originY - wy * nextZoom;
      }

      const clamped = clampPan(nextPanX, nextPanY, nextZoom);
      cameraRef.current = {
        zoom: nextZoom,
        panX: clamped.panX,
        panY: clamped.panY,
      };
      if (!breezeActiveRef.current) drawScene(performance.now());
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      applyZoomAt(cameraRef.current.zoom * factor, e.clientX, e.clientY);
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    let prevLayoutSig = `${placedRef.current.length}:${placedRef.current[0]?.plant.sessionId ?? ''}`;

    controlsApiRef.current = {
      redraw: (recenter = false) => {
        const nextSig = `${placedRef.current.length}:${placedRef.current[0]?.plant.sessionId ?? ''}`;
        if (recenter || nextSig !== prevLayoutSig) {
          prevLayoutSig = nextSig;
          resetView();
        }
        palette = resolveForestThemePalette();
        startOrRenderOnce();
      },
      resetView: () => {
        resetView();
        if (!breezeActiveRef.current) drawScene(performance.now());
      },
      zoomBy: (factor: number) => {
        applyZoomAt(cameraRef.current.zoom * factor);
      },
      syncMotion: () => {
        startOrRenderOnce();
      },
    };

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            isVisible = entries.some((entry) => entry.isIntersecting);
            if (isVisible) startOrRenderOnce();
            else stopLoop();
          })
        : null;
    io?.observe(wrapperEl);

    const onVisibility = () => {
      if (!document.hidden && isVisible) startOrRenderOnce();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (disposed) return;
            dims = syncCanvasSize();
            const clamped = clampPan(
              cameraRef.current.panX,
              cameraRef.current.panY,
              cameraRef.current.zoom
            );
            cameraRef.current = { ...cameraRef.current, ...clamped };
            startOrRenderOnce();
          })
        : null;
    ro?.observe(wrapperEl);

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
      controlsApiRef.current = null;
      stopLoop();
      io?.disconnect();
      ro?.disconnect();
      mo.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [placed.length === 0]);

  useEffect(() => {
    controlsApiRef.current?.redraw(false);
  }, [renderables]);

  useEffect(() => {
    controlsApiRef.current?.syncMotion();
  }, [breezeActive]);

  const periodLabel = formatForestPeriodLabel(periodMode, periodKey);

  return (
    <section
      aria-label="Forest"
      className={
        embedded
          ? 'space-y-4'
          : 'editorial-rise editorial-rise-3 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5'
      }
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="editorial-kicker">
            <span className="editorial-marker" aria-hidden="true">GROVE</span>
            <span className="editorial-kicker-text">Focus Forest</span>
          </span>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Forest
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Completed focus blocks grow trees by duration; sessions cancelled after 60s wilt
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Month / Year toggle */}
          <div
            role="group"
            aria-label="Forest time grouping"
            className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100/70 dark:bg-slate-800/70"
          >
            {(['month', 'year'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={periodMode === mode}
                onClick={() => handleChangeMode(mode)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                  periodMode === mode
                    ? 'bg-white dark:bg-[#121927] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {/* Prev / Period / Next */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B0F17] overflow-hidden">
            <button
              type="button"
              onClick={() => handleShiftPeriod(-1)}
              aria-label={`Previous ${periodMode}`}
              className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="px-3 text-xs font-medium text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap min-w-[104px] text-center">
              {periodLabel}
            </span>
            <button
              type="button"
              onClick={() => handleShiftPeriod(1)}
              aria-label={`Next ${periodMode}`}
              className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* View Controls */}
          {placed.length > 0 && !canvasUnavailable && (
            <div className="inline-flex items-center gap-1.5">
              {!reducedMotion && (
                <button
                  type="button"
                  aria-pressed={!userStoppedMotion}
                  aria-label="Breeze motion"
                  onClick={() => setUserStoppedMotion((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  title={
                    userStoppedMotion
                      ? 'Resume gentle breeze motion'
                      : 'Pause gentle breeze motion'
                  }
                >
                  {userStoppedMotion ? (
                    <Wind className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{userStoppedMotion ? 'Still' : 'Breeze'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => controlsApiRef.current?.resetView()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset view</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Summary Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-slate-100 dark:border-slate-800/80">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Trees grown</p>
          <p className="mt-0.5 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
            {stats.treesGrown}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Total focus minutes
          </p>
          <p className="mt-0.5 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
            {stats.totalFocusMinutes.toLocaleString()} min
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Wilted</p>
          <p className="mt-0.5 font-mono tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
            {stats.wiltedCount}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Most common species
          </p>
          <p className="mt-0.5 text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
            {stats.mostCommonSpecies
              ? `${stats.mostCommonSpecies.label} (${stats.mostCommonSpecies.count})`
              : '—'}
          </p>
        </div>
      </div>

      {/* Isometric Canvas / Empty State / Lightweight SVG Fallback */}
      {placed.length === 0 ? (
        <EmptyStateIllustration
          kind="stats"
          title={`No plants in ${periodLabel} yet`}
          description="Complete a focus session of at least 1 minute in Focus to grow your forest. Cancelled sessions after 60s appear wilted."
        />
      ) : (
        <div
          ref={viewportWrapperRef}
          className="relative h-[320px] sm:h-[360px] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden select-none bg-slate-50 dark:bg-[#0B0F17]"
        >
          {canvasUnavailable ? (
            <FallbackForestSvg
              placed={placed}
              groundRadius={groundRadius}
              selectedPlant={selectedPlant}
              onSelectPlant={setSelectedPlant}
            />
          ) : (
            <canvas
              ref={canvasRef}
              className="w-full h-full block touch-none cursor-grab"
              aria-label="Interactive isometric focus forest"
            />
          )}

          {/* Compact Zoom Controls */}
          {!canvasUnavailable && (
            <div className="absolute right-3 top-3 z-10 inline-flex flex-col rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#141c2c]/95 shadow-xs overflow-hidden">
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => controlsApiRef.current?.zoomBy(1.22)}
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border-b border-slate-200 dark:border-slate-700"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => controlsApiRef.current?.zoomBy(0.82)}
                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Minus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Plant Inspect Tooltip (Hover or Tap) — solid surface */}
          {activeTooltipPlant && (
            <div
              role="status"
              className="absolute left-3 bottom-3 sm:left-4 sm:bottom-4 z-10 max-w-[270px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141c2c] shadow-lg px-3.5 py-2.5 text-xs space-y-1"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  {activeTooltipPlant.plant.intention}
                </p>
                {selectedPlant && (
                  <button
                    type="button"
                    aria-label="Close plant details"
                    onClick={() => {
                      selectedPlantRef.current = null;
                      setSelectedPlant(null);
                      controlsApiRef.current?.redraw(false);
                    }}
                    className="p-0.5 cadence-text-muted hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                {formatDisplayDate(activeTooltipPlant.plant.dateKey)} ·{' '}
                {activeTooltipPlant.plant.minutes} min
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {FOREST_SPECIES_BY_ID[activeTooltipPlant.plant.species].label} ·{' '}
                {getPlantSizeLabel(
                  activeTooltipPlant.plant.sizeTier,
                  activeTooltipPlant.plant.species
                )}
                {' · '}
                <span
                  className={
                    activeTooltipPlant.plant.wilted
                      ? 'cadence-status-warning font-medium'
                      : 'cadence-status-success font-medium'
                  }
                >
                  {activeTooltipPlant.plant.wilted ? 'Wilted' : 'Grown'}
                </span>
              </p>
            </div>
          )}

          {/* Subtle bottom-right controls hint */}
          <div className="pointer-events-none absolute right-3 bottom-3 hidden sm:block rounded-md border border-slate-200/80 dark:border-slate-700/80 bg-white/95 dark:bg-[#141c2c]/95 px-2.5 py-1 text-[11px] text-slate-500 dark:text-slate-400">
            Drag to pan · Scroll to zoom · Hover or tap a plant
          </div>
        </div>
      )}
    </section>
  );
}
