import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  RotateCcw,
  RotateCw,
  Trees,
  X,
} from 'lucide-react';
import { FocusSession } from '../types/dashboard';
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

interface StatsForest3DProps {
  focusSessions: FocusSession[];
  reducedMotion?: boolean;
}

const _dummy = new THREE.Object3D();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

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

export function StatsForest3D({
  focusSessions,
  reducedMotion = false,
}: StatsForest3DProps) {
  const [periodMode, setPeriodMode] = useState<ForestPeriodMode>('month');
  const [periodKey, setPeriodKey] = useState<string>(() =>
    getDefaultForestPeriodKey('month')
  );
  const [userStoppedRotate, setUserStoppedRotate] = useState(false);
  const [hoveredPlant, setHoveredPlant] = useState<PlacedForestPlant | null>(null);
  const [selectedPlant, setSelectedPlant] = useState<PlacedForestPlant | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const viewportWrapperRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);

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

  const activeTooltipPlant = selectedPlant ?? hoveredPlant;

  const placedRef = useRef(placed);
  placedRef.current = placed;
  const groundRadiusRef = useRef(groundRadius);
  groundRadiusRef.current = groundRadius;
  const selectedPlantRef = useRef(selectedPlant);
  selectedPlantRef.current = selectedPlant;

  const autoRotateDesired = !reducedMotion && !userStoppedRotate;
  const autoRotateDesiredRef = useRef(autoRotateDesired);
  autoRotateDesiredRef.current = autoRotateDesired;

  const controlsApiRef = useRef<{
    rebuildForest: () => void;
    resetCamera: () => void;
    syncAutoRotate: () => void;
  } | null>(null);

  const handleChangeMode = (nextMode: ForestPeriodMode) => {
    if (nextMode === periodMode) return;
    setPeriodMode(nextMode);
    if (nextMode === 'year') {
      setPeriodKey((prev) => prev.slice(0, 4) || getDefaultForestPeriodKey('year'));
    } else {
      const nowMonth = getDefaultForestPeriodKey('month');
      setPeriodKey((prev) =>
        prev.length >= 7 ? prev.slice(0, 7) : `${prev.slice(0, 4)}-${nowMonth.slice(5, 7)}`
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
    const mountEl = mountRef.current;
    if (!wrapperEl || !mountEl) return;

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
        powerPreference: 'high-performance',
      });
    } catch {
      releaseGeometries();
      setWebglUnavailable(true);
      return;
    }

    const initialW = Math.max(280, mountEl.clientWidth || 720);
    const initialH = Math.max(240, mountEl.clientHeight || 380);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(initialW, initialH, false);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    mountEl.innerHTML = '';
    mountEl.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, initialW / initialH, 0.2, 220);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const toonGradient = createToonGradientMap();

    const hemiLight = new THREE.HemisphereLight(0xd6ebff, 0x7b6550, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.35);
    keyLight.position.set(16, 26, 14);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9bc4f7, 0.42);
    rimLight.position.set(-14, 10, -16);
    scene.add(rimLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.enableRotate = true;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.44;
    controls.autoRotate = autoRotateDesiredRef.current && !isSoftwareGl;
    controls.autoRotateSpeed = 0.55;

    const forestGroup = new THREE.Group();
    const environmentGroup = new THREE.Group();
    const hitboxGroup = new THREE.Group();
    scene.add(environmentGroup, forestGroup, hitboxGroup);

    // Selection/hover highlight ring
    const ringGeo = new THREE.RingGeometry(0.46, 0.64, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const highlightRing = new THREE.Mesh(ringGeo, ringMat);
    highlightRing.visible = false;
    scene.add(highlightRing);

    const hitboxUnitGeo = new THREE.CylinderGeometry(0.5, 0.6, 1, 8);
    hitboxUnitGeo.translate(0, 0.5, 0);
    const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    let hitboxMesh: THREE.InstancedMesh | null = null;

    const resetCamera = () => {
      const r = groundRadiusRef.current;
      const dist = Math.max(11, Math.min(44, r * 1.48));
      camera.position.set(dist * 0.72, dist * 0.54, dist * 0.78);
      controls.target.set(0, 0.8, 0);
      controls.minDistance = 5.5;
      controls.maxDistance = Math.max(32, r * 2.75);
      controls.update();
    };

    let rebuildKey = '';

    const rebuildForest = () => {
      const items = placedRef.current;
      const r = groundRadiusRef.current;
      const palette = resolveForestThemePalette();

      const sceneBg = new THREE.Color(palette.backgroundHex);
      scene.background = sceneBg;
      scene.fog = new THREE.FogExp2(palette.fogHex, Math.max(0.008, 0.36 / Math.max(12, r)));

      hemiLight.color.set(palette.hemiSkyHex);
      hemiLight.groundColor.set(palette.hemiGroundHex);
      keyLight.color.set(palette.keyLightHex);
      ringMat.color.set(palette.ringAccentHex);

      // Update key light shadow bounds cleanly
      const shadowSpan = Math.min(36, Math.max(12, r * 1.1));
      keyLight.shadow.camera.left = -shadowSpan;
      keyLight.shadow.camera.right = shadowSpan;
      keyLight.shadow.camera.top = shadowSpan;
      keyLight.shadow.camera.bottom = -shadowSpan;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 85;
      keyLight.shadow.camera.updateProjectionMatrix();

      // Clear previous groups cleanly (archetype geometries stay in retained cache)
      disposeGroupResources(forestGroup, { disposeCachedGeometries: false });
      forestGroup.clear();
      disposeGroupResources(environmentGroup, { disposeCachedGeometries: false });
      environmentGroup.clear();
      hitboxGroup.clear();
      hitboxMesh = null;

      // Ground terrain island + soil skirt + subtle perimeter stones
      const islandGeo = new THREE.CylinderGeometry(r, r * 1.03, 0.42, 42);
      const islandMat = palette.isDoodle
        ? new THREE.MeshToonMaterial({
            color: palette.groundTopHex,
            gradientMap: toonGradient,
          })
        : new THREE.MeshStandardMaterial({
            color: palette.groundTopHex,
            roughness: 0.92,
            metalness: 0.02,
            flatShading: true,
          });
      const islandMesh = new THREE.Mesh(islandGeo, islandMat);
      islandMesh.position.y = -0.21;
      islandMesh.receiveShadow = !isSoftwareGl;
      environmentGroup.add(islandMesh);

      const rimBaseGeo = new THREE.CylinderGeometry(r * 1.03, r * 0.96, 0.5, 42);
      const rimBaseMat = palette.isDoodle
        ? new THREE.MeshToonMaterial({
            color: palette.groundRimHex,
            gradientMap: toonGradient,
          })
        : new THREE.MeshStandardMaterial({
            color: palette.groundRimHex,
            roughness: 0.95,
            flatShading: true,
          });
      const rimBaseMesh = new THREE.Mesh(rimBaseGeo, rimBaseMat);
      rimBaseMesh.position.y = -0.66;
      environmentGroup.add(rimBaseMesh);

      // Subtle perimeter natural stones around the meadow rim
      const stoneCount = 18;
      const stoneGeo = new THREE.DodecahedronGeometry(0.45, 0);
      const stoneMat = palette.isDoodle
        ? new THREE.MeshToonMaterial({
            color: palette.groundRimHex,
            gradientMap: toonGradient,
          })
        : new THREE.MeshStandardMaterial({
            color: palette.groundRimHex,
            roughness: 0.94,
            flatShading: true,
          });
      const stoneInstanced = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneCount);
      for (let i = 0; i < stoneCount; i++) {
        const ang = (i / stoneCount) * Math.PI * 2 + 0.19;
        const rad = r - 0.7 - (i % 3) * 0.35;
        _pos.set(Math.cos(ang) * rad, 0.08, Math.sin(ang) * rad);
        _euler.set((i % 2) * 0.25, ang, (i % 3) * 0.18);
        _quat.setFromEuler(_euler);
        const s = 0.48 + (i % 4) * 0.14;
        _scale.set(s * 1.3, s * 0.65, s);
        _dummy.matrix.compose(_pos, _quat, _scale);
        stoneInstanced.setMatrixAt(i, _dummy.matrix);
      }
      stoneInstanced.instanceMatrix.needsUpdate = true;
      stoneInstanced.computeBoundingSphere();
      environmentGroup.add(stoneInstanced);

      if (items.length === 0) return;

      // Group placed plants by (species, variant) for minimal InstancedMesh draw calls
      const groups = new Map<string, PlacedForestPlant[]>();
      for (const item of items) {
        const k = `${item.plant.species}:${item.plant.variant}`;
        const list = groups.get(k);
        if (list) list.push(item);
        else groups.set(k, [item]);
      }

      const makeLayerMaterial = (roughness: number) =>
        palette.isDoodle
          ? new THREE.MeshToonMaterial({
              color: 0xffffff,
              gradientMap: toonGradient,
            })
          : new THREE.MeshStandardMaterial({
              color: 0xffffff,
              roughness,
              metalness: 0.04,
              flatShading: true,
            });

      const outlineMat = palette.isDoodle
        ? new THREE.MeshBasicMaterial({
            color: palette.inkOutlineHex,
            side: THREE.BackSide,
          })
        : null;

      for (const bucket of groups.values()) {
        const sample = bucket[0].plant;
        const arch = getSpeciesArchetype(sample.species, sample.variant);
        const count = bucket.length;

        const barkInst = new THREE.InstancedMesh(arch.bark, makeLayerMaterial(0.92), count);
        const canopyInst = new THREE.InstancedMesh(arch.canopy, makeLayerMaterial(0.64), count);
        const accentInst = arch.accent
          ? new THREE.InstancedMesh(arch.accent, makeLayerMaterial(0.56), count)
          : null;
        const outlineInst =
          palette.isDoodle && outlineMat
            ? new THREE.InstancedMesh(arch.outline, outlineMat, count)
            : null;

        barkInst.castShadow = !isSoftwareGl;
        barkInst.receiveShadow = !isSoftwareGl;
        canopyInst.castShadow = !isSoftwareGl;
        canopyInst.receiveShadow = !isSoftwareGl;
        if (accentInst) {
          accentInst.castShadow = !isSoftwareGl;
        }

        const healthyBase = palette.species[sample.species];

        bucket.forEach((placedItem, idx) => {
          const { plant, x, z, scale } = placedItem;
          const hash = hashSessionId(plant.sessionId);
          const shadeDelta = ((hash % 13) - 6) * 0.01; // -0.06..+0.06 subtle variation

          const tiltZ = plant.wilted ? 0.2 : 0;
          const tiltX = plant.wilted ? ((hash % 5) - 2) * 0.04 : 0;
          const scaleY = plant.wilted ? scale * 0.85 : scale;

          _pos.set(x, 0, z);
          _euler.set(tiltX, plant.rotationY, tiltZ, 'YXZ');
          _quat.setFromEuler(_euler);
          _scale.set(scale, scaleY, scale);
          _dummy.matrix.compose(_pos, _quat, _scale);

          barkInst.setMatrixAt(idx, _dummy.matrix);
          canopyInst.setMatrixAt(idx, _dummy.matrix);
          accentInst?.setMatrixAt(idx, _dummy.matrix);
          outlineInst?.setMatrixAt(idx, _dummy.matrix);

          const srcColors = plant.wilted ? palette.wilted : healthyBase;

          _color.set(srcColors.bark).offsetHSL(0, 0, shadeDelta * 0.5);
          barkInst.setColorAt(idx, _color);

          _color.set(srcColors.canopy).offsetHSL(0, 0, shadeDelta);
          canopyInst.setColorAt(idx, _color);

          if (accentInst) {
            _color.set(srcColors.accent).offsetHSL(0, 0, shadeDelta * 0.6);
            accentInst.setColorAt(idx, _color);
          }
        });

        [barkInst, canopyInst, accentInst, outlineInst].forEach((im) => {
          if (!im) return;
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.computeBoundingSphere();
          im.frustumCulled = false;
          forestGroup.add(im);
        });
      }

      // Build unified invisible hitbox InstancedMesh on layer 1 for O(1) hover/tap raycasting
      hitboxMesh = new THREE.InstancedMesh(hitboxUnitGeo, hitboxMat, items.length);
      hitboxMesh.layers.set(1);
      items.forEach((item, idx) => {
        _pos.set(item.x, 0, item.z);
        _quat.identity();
        _scale.set(item.hitboxRadius, item.hitboxHeight, item.hitboxRadius);
        _dummy.matrix.compose(_pos, _quat, _scale);
        hitboxMesh!.setMatrixAt(idx, _dummy.matrix);
      });
      hitboxMesh.instanceMatrix.needsUpdate = true;
      hitboxMesh.computeBoundingSphere();
      hitboxMesh.frustumCulled = false;
      hitboxGroup.add(hitboxMesh);

      const layoutSig = `${items.length}:${items[0]?.plant.sessionId ?? ''}:${items[items.length - 1]?.plant.sessionId ?? ''}`;
      if (layoutSig !== rebuildKey) {
        rebuildKey = layoutSig;
        resetCamera();
      }
    };

    // Raycasting state
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let pointerDownPos: { x: number; y: number } | null = null;
    let lastRaycastMs = 0;

    const pickPlantAt = (clientX: number, clientY: number): PlacedForestPlant | null => {
      if (!hitboxMesh) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(hitboxMesh, false);
      if (hits.length > 0 && typeof hits[0].instanceId === 'number') {
        return placedRef.current[hits[0].instanceId] ?? null;
      }
      return null;
    };

    const updateHighlightRing = (item: PlacedForestPlant | null) => {
      if (!item) {
        highlightRing.visible = false;
        return;
      }
      highlightRing.visible = true;
      highlightRing.position.set(item.x, 0.025, item.z);
      const s = Math.max(0.75, item.scale * 0.95);
      highlightRing.scale.set(s, 1, s);
    };

    // Render scheduler: strictly visible-only + software-GL safe
    let isVisible = true;
    let isContextLost = false;
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let idleSettledFrames = 0;

    const stopLoop = () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
    };

    const afterDraw = (cb: () => void) => {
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
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const requestRender = () => {
      if (disposed || !isVisible || document.hidden || isContextLost) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        if (disposed || !isVisible || document.hidden || isContextLost) {
          renderBusy = false;
          return;
        }
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const tickLoop = () => {
      if (disposed || !isVisible || document.hidden || isContextLost) return;
      const changed = controls.update();
      renderer.render(scene, camera);

      if (controls.autoRotate || changed) {
        idleSettledFrames = 0;
      } else {
        idleSettledFrames += 1;
      }

      if (controls.autoRotate || idleSettledFrames < 4) {
        frameId = window.requestAnimationFrame(tickLoop);
      }
    };

    const ensureLoopActive = () => {
      if (disposed || !isVisible || document.hidden || isContextLost) return;
      if (isSoftwareGl) {
        requestRender();
      } else {
        stopLoop();
        idleSettledFrames = 0;
        frameId = window.requestAnimationFrame(tickLoop);
      }
    };

    const onControlStart = () => {
      if (controls.autoRotate) {
        controls.autoRotate = false;
        setUserStoppedRotate(true);
      }
      ensureLoopActive();
    };

    const onControlChange = () => {
      if (isSoftwareGl) requestRender();
      else ensureLoopActive();
    };

    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const now = performance.now();
      if (now - lastRaycastMs < 45) return;
      lastRaycastMs = now;
      const hit = pickPlantAt(e.clientX, e.clientY);
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
      setHoveredPlant(hit);
      if (!selectedPlantRef.current) {
        updateHighlightRing(hit);
        if (isSoftwareGl) requestRender();
        else ensureLoopActive();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      renderer.domElement.style.cursor = 'grabbing';
    };

    const onPointerUp = (e: PointerEvent) => {
      renderer.domElement.style.cursor = 'grab';
      if (!pointerDownPos) return;
      const dist = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y
      );
      pointerDownPos = null;
      if (dist <= 6) {
        const hit = pickPlantAt(e.clientX, e.clientY);
        selectedPlantRef.current = hit;
        setSelectedPlant(hit);
        updateHighlightRing(hit);
        if (isSoftwareGl) requestRender();
        else ensureLoopActive();
      }
    };

    const onPointerLeave = () => {
      setHoveredPlant(null);
      if (!selectedPlantRef.current) {
        updateHighlightRing(null);
        if (isSoftwareGl) requestRender();
        else ensureLoopActive();
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      stopLoop();
      setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      isContextLost = false;
      setWebglUnavailable(false);
      ensureLoopActive();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    controlsApiRef.current = {
      rebuildForest: () => {
        rebuildForest();
        updateHighlightRing(null);
        ensureLoopActive();
      },
      resetCamera: () => {
        resetCamera();
        ensureLoopActive();
      },
      syncAutoRotate: () => {
        controls.autoRotate = autoRotateDesiredRef.current && !isSoftwareGl;
        ensureLoopActive();
      },
    };

    rebuildForest();
    ensureLoopActive();

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            isVisible = entries.some((entry) => entry.isIntersecting);
            if (isVisible) ensureLoopActive();
            else stopLoop();
          })
        : null;
    io?.observe(wrapperEl);

    const onVisibility = () => {
      if (!document.hidden && isVisible) ensureLoopActive();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!mountEl || disposed) return;
            const w = Math.max(240, mountEl.clientWidth);
            const h = Math.max(220, mountEl.clientHeight);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h, false);
            ensureLoopActive();
          })
        : null;
    ro?.observe(mountEl);

    const mo = new MutationObserver(() => {
      rebuildForest();
      ensureLoopActive();
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-style', 'data-theme'],
    });

    return () => {
      disposed = true;
      controlsApiRef.current = null;
      stopLoop();
      io?.disconnect();
      ro?.disconnect();
      mo.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      disposeGroupResources(forestGroup, { disposeCachedGeometries: false });
      disposeGroupResources(environmentGroup, { disposeCachedGeometries: false });
      ringGeo.dispose();
      ringMat.dispose();
      hitboxUnitGeo.dispose();
      hitboxMat.dispose();
      toonGradient.dispose();
      envTarget.dispose();
      scene.environment = null;
      renderer.dispose();
      releaseGeometries();
      mountEl.innerHTML = '';
    };
  }, [placed.length === 0]);

  useEffect(() => {
    controlsApiRef.current?.rebuildForest();
  }, [placed]);

  useEffect(() => {
    controlsApiRef.current?.syncAutoRotate();
  }, [autoRotateDesired]);

  const periodLabel = formatForestPeriodLabel(periodMode, periodKey);

  return (
    <section
      aria-label="Forest"
      className="editorial-rise editorial-rise-3 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="editorial-kicker">
            <span className="editorial-marker" aria-hidden="true">GROVE</span>
            <span className="editorial-kicker-text">3D Focus Forest</span>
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
              <ChevronLeft className="w-4 h-4" />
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
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* View Controls */}
          {placed.length > 0 && !webglUnavailable && (
            <div className="inline-flex items-center gap-1.5">
              {!reducedMotion && (
                <button
                  type="button"
                  onClick={() => setUserStoppedRotate((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  title={
                    userStoppedRotate
                      ? 'Resume gentle auto-rotation'
                      : 'Pause auto-rotation'
                  }
                >
                  {userStoppedRotate ? (
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{userStoppedRotate ? 'Rotate' : 'Rotating'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => controlsApiRef.current?.resetCamera()}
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

      {/* 3D Viewport / Empty State / WebGL Fallback */}
      {placed.length === 0 ? (
        <EmptyStateIllustration
          kind="stats"
          title={`No plants in ${periodLabel} yet`}
          description="Complete a focus session of at least 1 minute in Focus to grow your forest. Cancelled sessions after 60s appear wilted."
        />
      ) : webglUnavailable ? (
        <div
          role="status"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] p-6 text-center space-y-2"
        >
          <Trees
            className="w-8 h-8 mx-auto text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            3D Forest requires WebGL
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            WebGL is unavailable or disabled in this browser context. Your focus summary above remains up to date.
          </p>
        </div>
      ) : (
        <div
          ref={viewportWrapperRef}
          className="relative h-[360px] sm:h-[420px] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden select-none"
        >
          <div ref={mountRef} className="w-full h-full" />

          {/* Plant Inspect Tooltip (Hover or Tap) — solid popover surface (no backdrop-blur over WebGL) */}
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
                    onClick={() => setSelectedPlant(null)}
                    className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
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
                      ? 'text-amber-700 dark:text-amber-400 font-medium'
                      : 'text-emerald-700 dark:text-emerald-400 font-medium'
                  }
                >
                  {activeTooltipPlant.plant.wilted ? 'Wilted' : 'Grown'}
                </span>
              </p>
            </div>
          )}

          {/* Subtle bottom-right controls hint */}
          <div className="pointer-events-none absolute right-3 bottom-3 hidden sm:block rounded-md border border-slate-200/80 dark:border-slate-700/80 bg-white/95 dark:bg-[#141c2c]/95 px-2.5 py-1 text-[11px] text-slate-500 dark:text-slate-400">
            Drag to orbit · Scroll to zoom · Hover or tap a plant
          </div>
        </div>
      )}
    </section>
  );
}
