import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { useIsDoodleTheme } from '../hooks/useCadenceStyle';
import {
  checkWebGLSupport,
  createToonGradientMap,
  disposeGroupResources,
  getSpeciesArchetype,
  retainForestGeometries,
} from '../utils/forestGeometry3d';
import { resolveForestThemePalette } from '../utils/forestTheme';
import {
  FOREST_SPECIES_BY_ID,
  computeLiveGrowthState,
} from '../utils/forestUtils';

interface ForestPlant3DProps {
  sessionId: string;
  elapsedSeconds: number;
  targetDurationSeconds: number | null;
  isRunning: boolean;
  isWilted?: boolean;
  reducedMotion?: boolean;
  compact?: boolean;
}

export function ForestPlant3D({
  sessionId,
  elapsedSeconds,
  targetDurationSeconds,
  isRunning,
  isWilted = false,
  reducedMotion = false,
  compact = false,
}: ForestPlant3DProps) {
  const isDoodle = useIsDoodleTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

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
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const rebuildSceneRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const mountEl = mountRef.current;
    const wrapperEl = containerRef.current;
    if (!mountEl || !wrapperEl) return;

    const { supported, isSoftwareGl } = checkWebGLSupport();
    if (!supported) {
      setWebglUnavailable(true);
      return;
    }

    const releaseGeometries = retainForestGeometries();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      releaseGeometries();
      setWebglUnavailable(true);
      return;
    }

    const width = Math.max(64, mountEl.clientWidth || (compact ? 84 : 108));
    const height = Math.max(64, mountEl.clientHeight || (compact ? 84 : 108));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    mountEl.innerHTML = '';
    mountEl.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(2.3, 1.85, 2.55);
    camera.lookAt(0, 0.65, 0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const toonGradient = createToonGradientMap();

    const hemiLight = new THREE.HemisphereLight(0xd6ebff, 0x6b5344, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.35);
    keyLight.position.set(3.5, 5.5, 3.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9ac6ff, 0.45);
    rimLight.position.set(-3.2, 2.5, -3.5);
    scene.add(rimLight);

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const plantPivot = new THREE.Group();
    plantPivot.position.set(0, 0.08, 0);
    stageGroup.add(plantPivot);

    // Pedestal base
    const potGeo = new THREE.CylinderGeometry(0.72, 0.58, 0.16, 14);
    const rimGeo = new THREE.CylinderGeometry(0.76, 0.74, 0.05, 14);
    const soilMat = new THREE.MeshStandardMaterial({
      color: 0x6c5442,
      roughness: 0.92,
      flatShading: true,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x3b8a57,
      roughness: 0.78,
      flatShading: true,
    });
    const potMesh = new THREE.Mesh(potGeo, soilMat);
    potMesh.position.y = -0.02;
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.y = 0.06;
    stageGroup.add(potMesh, rimMesh);

    let currentScale = growthRef.current.visualScale;
    let currentDroop = growthRef.current.wilted ? 0.24 : 0;
    let currentKey = '';

    const rebuildPlantMeshes = () => {
      const state = growthRef.current;
      const palette = resolveForestThemePalette();
      const nextKey = `${state.species}:${state.variant}:${state.wilted ? 'w' : 'h'}:${palette.isDoodle ? 'd' : 'p'}:${palette.isDark ? 'dk' : 'lt'}:${palette.species[state.species].canopy}`;
      if (nextKey === currentKey) return;
      currentKey = nextKey;

      // Dispose previous plant children materials (geometries come from retained cache)
      disposeGroupResources(plantPivot, { disposeCachedGeometries: false });
      plantPivot.clear();

      hemiLight.color.set(palette.hemiSkyHex);
      hemiLight.groundColor.set(palette.hemiGroundHex);
      keyLight.color.set(palette.keyLightHex);
      soilMat.color.set(palette.groundRimHex);
      rimMat.color.set(palette.groundTopHex);

      const arch = getSpeciesArchetype(state.species, state.variant);
      const colors = state.wilted ? palette.wilted : palette.species[state.species];

      const makeMat = (hex: string, roughness: number) =>
        palette.isDoodle
          ? new THREE.MeshToonMaterial({
              color: hex,
              gradientMap: toonGradient,
            })
          : new THREE.MeshStandardMaterial({
              color: hex,
              roughness,
              metalness: 0.04,
              flatShading: true,
            });

      const barkMesh = new THREE.Mesh(arch.bark, makeMat(colors.bark, 0.92));
      const canopyMesh = new THREE.Mesh(arch.canopy, makeMat(colors.canopy, 0.64));
      plantPivot.add(barkMesh, canopyMesh);

      if (arch.accent) {
        const accentMesh = new THREE.Mesh(arch.accent, makeMat(colors.accent, 0.56));
        plantPivot.add(accentMesh);
      }

      if (palette.isDoodle) {
        const outlineMat = new THREE.MeshBasicMaterial({
          color: palette.inkOutlineHex,
          side: THREE.BackSide,
        });
        const outlineMesh = new THREE.Mesh(arch.outline, outlineMat);
        plantPivot.add(outlineMesh);
      }
    };

    rebuildSceneRef.current = () => {
      rebuildPlantMeshes();
      renderFrame(performance.now());
    };
    rebuildPlantMeshes();

    let isVisible = true;
    let isContextLost = false;
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsedAnim = 0;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      isContextLost = false;
      setWebglUnavailable(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const renderFrame = (now: number) => {
      if (disposed || isContextLost) return;
      const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const g = growthRef.current;
      const rm = reducedMotionRef.current;
      const targetScale = g.visualScale;
      const targetDroop = g.wilted ? 0.24 : 0;

      if (rm || isSoftwareGl) {
        currentScale = targetScale;
        currentDroop = targetDroop;
      } else {
        currentScale = THREE.MathUtils.damp(currentScale, targetScale, 5.5, dt);
        currentDroop = THREE.MathUtils.damp(currentDroop, targetDroop, 4.5, dt);
        elapsedAnim += dt;
      }

      const squashY = g.wilted ? 0.85 : 1;
      plantPivot.scale.set(currentScale, currentScale * squashY, currentScale);
      plantPivot.rotation.z = currentDroop;
      plantPivot.rotation.y =
        rm || isSoftwareGl ? 0.35 : elapsedAnim * 0.35;

      // Adjust camera slightly for tall vs sprout scale
      const camY = 1.2 + currentScale * 0.72;
      camera.position.set(2.05 + currentScale * 0.45, camY, 2.25 + currentScale * 0.45);
      camera.lookAt(0, 0.45 * currentScale + 0.15, 0);

      renderer.render(scene, camera);
    };

    const scheduleNext = () => {
      if (disposed || !isVisible || document.hidden || isContextLost) return;
      if (isSoftwareGl) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
        if (sync && gl.flush) {
          gl.flush();
          const poll = () => {
            if (disposed) {
              gl.deleteSync(sync);
              return;
            }
            const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (status === gl.UNSIGNALED) {
              frameId = window.setTimeout(poll, 5);
            } else {
              gl.deleteSync(sync);
              frameId = window.setTimeout(() => {
                renderFrame(performance.now());
                scheduleNext();
              }, 110);
            }
          };
          frameId = window.setTimeout(poll, 5);
        } else {
          frameId = window.setTimeout(() => {
            renderFrame(performance.now());
            scheduleNext();
          }, 120);
        }
      } else {
        frameId = window.requestAnimationFrame((t) => {
          renderFrame(t);
          scheduleNext();
        });
      }
    };

    const stopLoop = () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
    };

    const startOrRenderOnce = () => {
      stopLoop();
      if (disposed || !isVisible || document.hidden || isContextLost) return;
      renderFrame(performance.now());
      if (!reducedMotionRef.current && !isSoftwareGl) {
        scheduleNext();
      }
    };

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            isVisible = entries.some((e) => e.isIntersecting);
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
            if (!mountEl || disposed) return;
            const w = Math.max(64, mountEl.clientWidth);
            const h = Math.max(64, mountEl.clientHeight);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h, false);
            renderFrame(performance.now());
          })
        : null;
    ro?.observe(mountEl);

    const mo = new MutationObserver(() => {
      rebuildPlantMeshes();
      renderFrame(performance.now());
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-style', 'data-theme'],
    });

    startOrRenderOnce();

    return () => {
      disposed = true;
      stopLoop();
      io?.disconnect();
      ro?.disconnect();
      mo.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      disposeGroupResources(stageGroup, { disposeCachedGeometries: false });
      potGeo.dispose();
      rimGeo.dispose();
      soilMat.dispose();
      rimMat.dispose();
      toonGradient.dispose();
      envTarget.dispose();
      scene.environment = null;
      renderer.dispose();
      releaseGeometries();
      mountEl.innerHTML = '';
    };
  }, [compact]);

  useEffect(() => {
    rebuildSceneRef.current?.();
  }, [growth.species, growth.variant, growth.wilted, growth.visualScale, isDoodle]);

  const speciesMeta = FOREST_SPECIES_BY_ID[growth.species];
  const boxSizeClass = compact ? 'w-20 h-20' : 'w-24 h-24 sm:w-28 sm:h-28';

  return (
    <div
      ref={containerRef}
      className="flex flex-col items-center gap-1.5 shrink-0"
      aria-label={`Live 3D ${speciesMeta.label}: ${growth.stageLabel}`}
    >
      <div
        className={`${boxSizeClass} rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17]/70 overflow-hidden flex items-center justify-center relative`}
      >
        {webglUnavailable ? (
          <div className="px-2 text-center">
            <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 leading-tight">
              {speciesMeta.label}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
              {growth.stageLabel}
            </p>
          </div>
        ) : (
          <div ref={mountRef} className="w-full h-full" />
        )}
      </div>

      <div className="text-center leading-tight max-w-[116px]">
        <p className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">
          {speciesMeta.label}
        </p>
        <p
          className={`text-[10px] font-mono tabular-nums truncate ${
            growth.wilted
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {growth.stageLabel}
        </p>
      </div>
    </div>
  );
}
