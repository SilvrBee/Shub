import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ForestSpeciesId } from './forestUtils';

export interface SpeciesArchetypeGeometries {
  bark: THREE.BufferGeometry;
  canopy: THREE.BufferGeometry;
  accent: THREE.BufferGeometry | null;
  outline: THREE.BufferGeometry;
}

export type ArchetypeKey = `${ForestSpeciesId}:${0 | 1 | 2}`;

const ARCHETYPE_CACHE = new Map<ArchetypeKey, SpeciesArchetypeGeometries>();

function prepPart(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  if (nonIndexed !== geo) {
    geo.dispose();
  }
  if (nonIndexed.getAttribute('uv')) {
    nonIndexed.deleteAttribute('uv');
  }
  nonIndexed.computeVertexNormals();
  return nonIndexed;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepped = parts.map(prepPart);
  const merged = mergeGeometries(prepped, false);
  for (const p of prepped) p.dispose();
  if (!merged) {
    return prepPart(new THREE.BoxGeometry(0.2, 0.2, 0.2));
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Generates an extruded BackSide silhouette geometry for crisp ink outlines
 * in the Doodle theme, averaging vertex normals at shared positions so flat faces never crack.
 */
function buildExtrudedOutline(
  sources: THREE.BufferGeometry[],
  offset: number = 0.028
): THREE.BufferGeometry {
  const cloned = sources.map((g) => prepPart(g.clone()));
  const merged = mergeGeometries(cloned, false) ?? cloned[0].clone();
  for (const c of cloned) c.dispose();

  const pos = merged.getAttribute('position') as THREE.BufferAttribute;
  const nrm = merged.getAttribute('normal') as THREE.BufferAttribute;
  const accum = new Map<string, [number, number, number]>();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * 1000)}:${Math.round(y * 1000)}:${Math.round(z * 1000)}`;
    const prev = accum.get(key) ?? [0, 0, 0];
    accum.set(key, [prev[0] + nrm.getX(i), prev[1] + nrm.getY(i), prev[2] + nrm.getZ(i)]);
  }

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * 1000)}:${Math.round(y * 1000)}:${Math.round(z * 1000)}`;
    const avg = accum.get(key) ?? [0, 1, 0];
    const len = Math.hypot(avg[0], avg[1], avg[2]) || 1;
    pos.setXYZ(
      i,
      x + (avg[0] / len) * offset,
      Math.max(0, y + (avg[1] / len) * offset),
      z + (avg[2] / len) * offset
    );
  }
  pos.needsUpdate = true;
  merged.computeBoundingSphere();
  return merged;
}

function makeCylinder(
  rTop: number,
  rBottom: number,
  h: number,
  radialSegments: number,
  x: number,
  y: number,
  z: number,
  rotX = 0,
  rotZ = 0,
  rotY = 0
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, radialSegments);
  if (rotX) g.rotateX(rotX);
  if (rotZ) g.rotateZ(rotZ);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function makeIco(
  r: number,
  sx: number,
  sy: number,
  sz: number,
  x: number,
  y: number,
  z: number
): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 0);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

function makeDodeca(
  r: number,
  sx: number,
  sy: number,
  sz: number,
  x: number,
  y: number,
  z: number
): THREE.BufferGeometry {
  const g = new THREE.DodecahedronGeometry(r, 0);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

function makeCone(
  r: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number,
  rotX = 0,
  rotZ = 0
): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, h, seg);
  if (rotX) g.rotateX(rotX);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return g;
}

function buildOak(v: 0 | 1 | 2): {
  bark: THREE.BufferGeometry[];
  canopy: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
} {
  const lean = v === 1 ? 0.08 : v === 2 ? -0.07 : 0.02;
  const bark = [
    makeCylinder(0.14, 0.26, 0.28, 7, 0, 0.14, 0),
    makeCylinder(0.1, 0.16, 0.72, 7, lean * 0.4, 0.56, 0, 0, -lean),
    makeCylinder(0.055, 0.09, 0.48, 6, 0.16, 0.96, 0.05, 0.18, -0.58),
    makeCylinder(0.05, 0.085, 0.46, 6, -0.15, 0.94, -0.06, -0.15, 0.54),
  ];
  const crownOffset = v === 1 ? 0.08 : v === 2 ? -0.08 : 0;
  const canopy = [
    makeIco(0.54, 1.12, 0.88, 1.08, crownOffset * 0.5, 1.38, 0),
    makeIco(0.4, 1.05, 0.9, 1.0, 0.34, 1.24, 0.18),
    makeIco(0.38, 1.0, 0.88, 1.06, -0.32, 1.26, -0.16),
    makeDodeca(0.34, 1.1, 0.82, 1.05, 0.04, 1.2, -0.3),
  ];
  const accent = [
    makeIco(0.32, 1.1, 0.78, 1.05, -0.06 + crownOffset * 0.3, 1.66, 0.08),
    makeDodeca(0.24, 1.0, 0.8, 1.0, 0.24, 1.54, -0.08),
  ];
  return { bark, canopy, accent };
}

function buildPine(v: 0 | 1 | 2): {
  bark: THREE.BufferGeometry[];
  canopy: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
} {
  const seg = v === 1 ? 8 : 7;
  const bark = [
    makeCylinder(0.1, 0.2, 0.3, 6, 0, 0.15, 0),
    makeCylinder(0.05, 0.12, 0.82, 6, 0, 0.65, 0),
  ];
  const tierStretch = v === 2 ? 1.08 : 1;
  const canopy = [
    makeCone(0.68, 0.66 * tierStretch, seg, 0, 0.88, 0, 0, v === 1 ? 0.03 : 0),
    makeCone(0.56, 0.62 * tierStretch, seg, 0, 1.24, 0, 0, v === 2 ? -0.03 : 0),
    makeCone(0.42, 0.56 * tierStretch, seg, 0, 1.58, 0),
  ];
  const accent = [
    makeCone(0.25, 0.44 * tierStretch, seg, 0, 1.88, 0),
  ];
  return { bark, canopy, accent };
}

function buildCherryBlossom(v: 0 | 1 | 2): {
  bark: THREE.BufferGeometry[];
  canopy: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
} {
  const dir = v === 2 ? -1 : 1;
  const bark = [
    makeCylinder(0.12, 0.22, 0.26, 7, 0, 0.13, 0),
    makeCylinder(0.085, 0.13, 0.76, 7, 0.08 * dir, 0.55, 0.02, 0.06, -0.22 * dir),
    makeCylinder(0.05, 0.08, 0.55, 6, 0.28 * dir, 0.96, 0.08, 0.2, -0.62 * dir),
    makeCylinder(0.045, 0.075, 0.5, 6, -0.14 * dir, 0.92, -0.12, -0.25, 0.48 * dir),
  ];
  const canopy = [
    makeDodeca(0.46, 1.35, 0.68, 1.2, 0.2 * dir, 1.32, 0.06),
    makeDodeca(0.36, 1.3, 0.66, 1.15, -0.28 * dir, 1.2, -0.16),
    makeDodeca(0.32, 1.25, 0.64, 1.2, 0.44 * dir, 1.14, 0.2),
  ];
  const accent = [
    makeIco(0.24, 1.3, 0.6, 1.2, 0.08 * dir, 1.52, -0.04),
    // Fallen petal discs at the root collar
    makeCylinder(0.07, 0.07, 0.018, 5, 0.28, 0.01, 0.22),
    makeCylinder(0.055, 0.055, 0.018, 5, -0.24, 0.01, 0.18),
    makeCylinder(0.06, 0.06, 0.018, 5, 0.12, 0.01, -0.28),
  ];
  return { bark, canopy, accent };
}

function buildBirch(v: 0 | 1 | 2): {
  bark: THREE.BufferGeometry[];
  canopy: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
} {
  const spread = v === 1 ? 0.22 : 0.16;
  const bark = [
    makeCylinder(0.075, 0.12, 0.72, 6, 0, 0.36, 0),
    makeCylinder(0.045, 0.07, 0.74, 6, spread, 0.98, 0.04, 0.05, -0.24),
    makeCylinder(0.04, 0.065, 0.68, 6, -spread * 0.9, 0.94, -0.04, -0.04, 0.22),
  ];
  const canopy = [
    makeIco(0.36, 0.92, 1.38, 0.92, spread * 1.1, 1.46, 0.04),
    makeIco(0.33, 0.9, 1.34, 0.9, -spread, 1.38, -0.05),
    makeDodeca(0.28, 0.95, 1.25, 0.95, 0, 1.66, 0),
  ];
  // Signature dark horizontal birch bark stripes
  const accent = [
    makeCylinder(0.105, 0.11, 0.045, 6, 0, 0.22, 0),
    makeCylinder(0.088, 0.094, 0.042, 6, 0, 0.46, 0),
    makeCylinder(0.062, 0.065, 0.038, 6, spread * 0.78, 0.88, 0.03, 0.05, -0.24),
    makeCylinder(0.058, 0.061, 0.038, 6, -spread * 0.72, 0.84, -0.03, -0.04, 0.22),
  ];
  return { bark, canopy, accent };
}

function buildPalm(v: 0 | 1 | 2): {
  bark: THREE.BufferGeometry[];
  canopy: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
} {
  const curveDir = v === 1 ? -1 : 1;
  const arcX = v === 2 ? 0.26 : 0.19 * curveDir;
  const bark: THREE.BufferGeometry[] = [];
  const segCount = 5;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < segCount; i++) {
    const t = i / (segCount - 1);
    const tilt = -0.14 * curveDir * (0.6 + t);
    const h = 0.34;
    const rB = 0.13 - i * 0.015;
    const rT = rB - 0.014;
    bark.push(makeCylinder(rT, rB, h, 7, cx, cy + h * 0.48, 0, 0, tilt));
    cx += arcX * 0.18;
    cy += h * 0.92;
  }

  const topX = cx;
  const topY = cy;
  const canopy: THREE.BufferGeometry[] = [];
  const frondCount = v === 2 ? 7 : 6;
  for (let i = 0; i < frondCount; i++) {
    const yaw = (i / frondCount) * Math.PI * 2 + v * 0.35;
    const frond = new THREE.ConeGeometry(0.16, 0.88, 4);
    frond.scale(1.1, 1, 0.24);
    frond.rotateX(Math.PI * 0.42);
    frond.translate(0, 0.02, 0.4);
    frond.rotateY(yaw);
    frond.translate(topX, topY - 0.02, 0);
    canopy.push(frond);
  }

  const accent = [
    makeDodeca(0.085, 1, 1, 1, topX + 0.08, topY - 0.1, 0.06),
    makeDodeca(0.08, 1, 1, 1, topX - 0.07, topY - 0.11, 0.05),
    makeDodeca(0.08, 1, 1, 1, topX, topY - 0.11, -0.08),
  ];
  return { bark, canopy, accent };
}

function buildBamboo(v: 0 | 1 | 2): {
  bark: THREE.BufferGeometry[];
  canopy: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
} {
  const culmOffsets =
    v === 1
      ? [
          { x: -0.15, z: -0.06, h: 1.82, tiltZ: 0.04 },
          { x: 0.14, z: 0.08, h: 1.56, tiltZ: -0.05 },
          { x: 0.01, z: -0.14, h: 1.32, tiltZ: 0.02 },
        ]
      : [
          { x: -0.14, z: 0.06, h: 1.76, tiltZ: 0.05 },
          { x: 0.15, z: -0.05, h: 1.62, tiltZ: -0.04 },
          { x: -0.02, z: -0.13, h: 1.38, tiltZ: -0.02 },
          { x: 0.06, z: 0.14, h: 1.14, tiltZ: -0.06 },
        ];

  const bark: THREE.BufferGeometry[] = [];
  const canopy: THREE.BufferGeometry[] = [];
  const accent: THREE.BufferGeometry[] = [];

  culmOffsets.forEach((culm, idx) => {
    const segs = 4;
    const segH = culm.h / segs;
    for (let s = 0; s < segs; s++) {
      const y = (s + 0.5) * segH;
      const xShift = culm.x - Math.sin(culm.tiltZ) * y * 0.4;
      bark.push(
        makeCylinder(0.052, 0.058, segH * 0.94, 6, xShift, y, culm.z, 0, culm.tiltZ)
      );
      if (s < segs - 1) {
        accent.push(
          makeCylinder(0.066, 0.066, 0.032, 6, xShift, (s + 1) * segH, culm.z, 0, culm.tiltZ)
        );
      }
    }
    const topX = culm.x - Math.sin(culm.tiltZ) * culm.h * 0.45;
    for (let l = 0; l < 3; l++) {
      const yaw = (idx * 1.7 + l * 2.1) % (Math.PI * 2);
      const leaf = new THREE.ConeGeometry(0.11, 0.44, 4);
      leaf.scale(1, 1, 0.2);
      leaf.rotateX(Math.PI * 0.35);
      leaf.translate(0, 0, 0.18);
      leaf.rotateY(yaw);
      leaf.translate(topX, culm.h - 0.16 - l * 0.1, culm.z);
      canopy.push(leaf);
    }
  });

  return { bark, canopy, accent };
}

function buildCactus(v: 0 | 1 | 2): {
  bark: THREE.BufferGeometry[];
  canopy: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
} {
  const bark = [makeCylinder(0.24, 0.3, 0.08, 7, 0, 0.04, 0)];
  const canopy = [
    // Main fluted column
    makeCylinder(0.17, 0.2, 1.38, 8, 0, 0.72, 0),
    makeIco(0.17, 0.98, 0.9, 0.98, 0, 1.42, 0),
  ];

  // Classic elbow arms varied per variant
  const armRightY = v === 1 ? 0.72 : 0.84;
  canopy.push(
    makeCylinder(0.1, 0.11, 0.36, 7, 0.22, armRightY, 0, 0, Math.PI / 2),
    makeIco(0.105, 1, 1, 1, 0.4, armRightY, 0),
    makeCylinder(0.1, 0.105, 0.46, 7, 0.4, armRightY + 0.24, 0),
    makeIco(0.1, 0.98, 0.9, 0.98, 0.4, armRightY + 0.47, 0)
  );

  if (v !== 2) {
    const armLeftY = v === 1 ? 1.0 : 0.62;
    canopy.push(
      makeCylinder(0.095, 0.105, 0.32, 7, -0.2, armLeftY, 0.03, 0, Math.PI / 2),
      makeIco(0.1, 1, 1, 1, -0.36, armLeftY, 0.03),
      makeCylinder(0.09, 0.095, 0.4, 7, -0.36, armLeftY + 0.21, 0.03),
      makeIco(0.09, 0.98, 0.9, 0.98, -0.36, armLeftY + 0.41, 0.03)
    );
  }

  const accent = [
    makeDodeca(0.11, 1.15, 0.72, 1.15, 0, 1.56, 0),
    makeCone(0.075, 0.12, 5, 0.4, armRightY + 0.56, 0),
  ];
  return { bark, canopy, accent };
}

function buildFloweringBush(v: 0 | 1 | 2): {
  bark: THREE.BufferGeometry[];
  canopy: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
} {
  const bark = [
    makeCylinder(0.11, 0.16, 0.22, 6, 0, 0.11, 0),
    makeCylinder(0.06, 0.09, 0.26, 5, 0.12, 0.22, 0.05, 0, -0.45),
    makeCylinder(0.06, 0.09, 0.26, 5, -0.12, 0.22, -0.04, 0, 0.42),
  ];
  const canopy = [
    makeDodeca(0.46, 1.24, 0.88, 1.18, 0, 0.48, 0),
    makeDodeca(0.35, 1.15, 0.85, 1.1, 0.34, 0.38, 0.14),
    makeDodeca(0.34, 1.1, 0.88, 1.15, -0.32, 0.4, -0.12),
    makeDodeca(0.32, 1.1, 0.85, 1.1, 0.04, 0.4, -0.32),
    makeIco(0.3, 1.1, 0.85, 1.1, -0.06, 0.68, 0.1),
  ];
  const blossomPts: Array<[number, number, number]> =
    v === 1
      ? [
          [0.24, 0.72, 0.22],
          [-0.26, 0.68, -0.18],
          [0.04, 0.88, 0.06],
          [0.44, 0.52, -0.1],
          [-0.4, 0.48, 0.22],
        ]
      : [
          [-0.22, 0.74, 0.2],
          [0.28, 0.66, -0.16],
          [0.02, 0.9, -0.04],
          [-0.42, 0.52, -0.12],
          [0.38, 0.52, 0.24],
          [0.06, 0.58, -0.42],
        ];
  const accent = blossomPts.map(([bx, by, bz]) =>
    makeDodeca(0.11, 1.15, 0.75, 1.15, bx, by, bz)
  );
  return { bark, canopy, accent };
}

function buildTallFlower(v: 0 | 1 | 2): {
  bark: THREE.BufferGeometry[];
  canopy: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
} {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(v === 1 ? -0.08 : 0.06, 0.45, 0.02),
    new THREE.Vector3(v === 2 ? 0.1 : -0.04, 0.95, 0.04),
    new THREE.Vector3(0.02, 1.32, 0.08),
  ]);
  const stem = new THREE.TubeGeometry(curve, 10, 0.055, 6, false);

  const leafA = new THREE.ConeGeometry(0.15, 0.44, 4);
  leafA.scale(1, 1, 0.22);
  leafA.rotateZ(-0.92);
  leafA.translate(0.2, 0.44, 0);

  const leafB = new THREE.ConeGeometry(0.14, 0.4, 4);
  leafB.scale(1, 1, 0.22);
  leafB.rotateZ(0.88);
  leafB.rotateY(0.5);
  leafB.translate(-0.18, 0.64, -0.04);

  const bark = [stem, leafA, leafB];
  // Sunny center disc + calyx
  const canopy = [
    makeCylinder(0.17, 0.14, 0.1, 8, 0.02, 1.35, 0.08, 0.32, 0),
    makeDodeca(0.16, 1.05, 0.65, 1.05, 0.02, 1.4, 0.11),
  ];

  // Radiating petals around tilted flower head
  const accent: THREE.BufferGeometry[] = [];
  const petalCount = v === 2 ? 8 : 7;
  for (let i = 0; i < petalCount; i++) {
    const a = (i / petalCount) * Math.PI * 2;
    const petal = new THREE.ConeGeometry(0.11, 0.34, 4);
    petal.scale(1.1, 1, 0.26);
    petal.rotateX(Math.PI * 0.5);
    petal.translate(0, 0, 0.26);
    petal.rotateY(a);
    petal.rotateX(0.32);
    petal.translate(0.02, 1.36, 0.09);
    accent.push(petal);
  }
  return { bark, canopy, accent };
}

export function getSpeciesArchetype(
  species: ForestSpeciesId,
  variant: 0 | 1 | 2
): SpeciesArchetypeGeometries {
  const key: ArchetypeKey = `${species}:${variant}`;
  const cached = ARCHETYPE_CACHE.get(key);
  if (cached) return cached;

  let raw: {
    bark: THREE.BufferGeometry[];
    canopy: THREE.BufferGeometry[];
    accent: THREE.BufferGeometry[];
  };

  switch (species) {
    case 'oak':
      raw = buildOak(variant);
      break;
    case 'pine':
      raw = buildPine(variant);
      break;
    case 'cherry-blossom':
      raw = buildCherryBlossom(variant);
      break;
    case 'birch':
      raw = buildBirch(variant);
      break;
    case 'palm':
      raw = buildPalm(variant);
      break;
    case 'bamboo':
      raw = buildBamboo(variant);
      break;
    case 'cactus':
      raw = buildCactus(variant);
      break;
    case 'flowering-bush':
      raw = buildFloweringBush(variant);
      break;
    case 'tall-flower':
      raw = buildTallFlower(variant);
      break;
  }

  const bark = mergeParts(raw.bark);
  const canopy = mergeParts(raw.canopy);
  const accent = raw.accent.length > 0 ? mergeParts(raw.accent) : null;
  const outlineSources = accent ? [bark, canopy, accent] : [bark, canopy];
  const outline = buildExtrudedOutline(outlineSources, 0.028);

  const built: SpeciesArchetypeGeometries = { bark, canopy, accent, outline };
  ARCHETYPE_CACHE.set(key, built);
  return built;
}

export function createToonGradientMap(): THREE.DataTexture {
  const colors = new Uint8Array([88, 168, 255]);
  const tex = new THREE.DataTexture(colors, 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function checkWebGLSupport(): {
  supported: boolean;
  isSoftwareGl: boolean;
} {
  if (typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { supported: false, isSoftwareGl: true };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

export function disposeMaterial(mat: THREE.Material | THREE.Material[] | null | undefined) {
  if (!mat) return;
  if (Array.isArray(mat)) {
    mat.forEach((m) => m.dispose());
  } else {
    mat.dispose();
  }
}

let activeForestConsumers = 0;

export function retainForestGeometries(): () => void {
  activeForestConsumers += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeForestConsumers = Math.max(0, activeForestConsumers - 1);
    if (activeForestConsumers === 0) {
      for (const entry of ARCHETYPE_CACHE.values()) {
        entry.bark.dispose();
        entry.canopy.dispose();
        entry.accent?.dispose();
        entry.outline.dispose();
      }
      ARCHETYPE_CACHE.clear();
    }
  };
}

export function disposeGroupResources(
  root: THREE.Object3D,
  options: { disposeCachedGeometries?: boolean } = {}
) {
  const { disposeCachedGeometries = false } = options;
  const cachedGeos = new Set<THREE.BufferGeometry>();
  if (!disposeCachedGeometries) {
    for (const entry of ARCHETYPE_CACHE.values()) {
      cachedGeos.add(entry.bark);
      cachedGeos.add(entry.canopy);
      if (entry.accent) cachedGeos.add(entry.accent);
      cachedGeos.add(entry.outline);
    }
  }

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && (disposeCachedGeometries || !cachedGeos.has(mesh.geometry))) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      disposeMaterial(mesh.material);
    }
  });
}
