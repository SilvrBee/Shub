import { formatDateKey } from '../data/initialData';
import { FocusSession } from '../types/dashboard';

export type ForestSpeciesId =
  | 'oak'
  | 'pine'
  | 'cherry-blossom'
  | 'birch'
  | 'palm'
  | 'bamboo'
  | 'cactus'
  | 'flowering-bush'
  | 'tall-flower';

export type PlantSizeTier = 'sprout' | 'sapling' | 'small' | 'full' | 'grand';

export type ForestPeriodMode = 'month' | 'year';

export interface ForestSpeciesMeta {
  id: ForestSpeciesId;
  label: string;
  tagline: string;
}

export const FOREST_SPECIES_LIST: readonly ForestSpeciesMeta[] = [
  { id: 'oak', label: 'Oak', tagline: 'Broad canopy & sturdy trunk' },
  { id: 'pine', label: 'Pine', tagline: 'Layered evergreen tiers' },
  { id: 'cherry-blossom', label: 'Cherry Blossom', tagline: 'Sweeping boughs & pink clouds' },
  { id: 'birch', label: 'Birch', tagline: 'Slender pale bark & airy crown' },
  { id: 'palm', label: 'Palm', tagline: 'Curved trunk & fanning fronds' },
  { id: 'bamboo', label: 'Bamboo', tagline: 'Segmented jade culms' },
  { id: 'cactus', label: 'Cactus', tagline: 'Ribbed saguaro & desert bloom' },
  { id: 'flowering-bush', label: 'Flowering Bush', tagline: 'Low shrub dotted with blooms' },
  { id: 'tall-flower', label: 'Tall Flower', tagline: 'Slender stem & sunlit petals' },
] as const;

export const FOREST_SPECIES_BY_ID: Record<ForestSpeciesId, ForestSpeciesMeta> = {
  oak: FOREST_SPECIES_LIST[0],
  pine: FOREST_SPECIES_LIST[1],
  'cherry-blossom': FOREST_SPECIES_LIST[2],
  birch: FOREST_SPECIES_LIST[3],
  palm: FOREST_SPECIES_LIST[4],
  bamboo: FOREST_SPECIES_LIST[5],
  cactus: FOREST_SPECIES_LIST[6],
  'flowering-bush': FOREST_SPECIES_LIST[7],
  'tall-flower': FOREST_SPECIES_LIST[8],
};

export interface ForestPlant {
  sessionId: string;
  dateKey: string;
  completedAt: string;
  minutes: number;
  intention: string;
  species: ForestSpeciesId;
  variant: 0 | 1 | 2;
  sizeTier: PlantSizeTier;
  wilted: boolean;
  rotationY: number;
  scaleJitter: number;
}

export interface PlacedForestPlant {
  plant: ForestPlant;
  index: number;
  x: number;
  z: number;
  scale: number;
  hitboxRadius: number;
  hitboxHeight: number;
}

export interface ForestSummaryStats {
  totalPlants: number;
  treesGrown: number;
  wiltedCount: number;
  totalFocusMinutes: number;
  mostCommonSpecies: {
    species: ForestSpeciesId;
    label: string;
    count: number;
  } | null;
}

export interface LiveGrowthState {
  species: ForestSpeciesId;
  variant: 0 | 1 | 2;
  sizeTier: PlantSizeTier;
  stageLabel: string;
  visualScale: number;
  progress: number;
  wilted: boolean;
}

export const PLANT_TIER_SCALES: Record<PlantSizeTier, number> = {
  sprout: 0.44,
  sapling: 0.68,
  small: 0.94,
  full: 1.24,
  grand: 1.56,
};

/**
 * FNV-1a 32-bit unsigned hash so every session ID maps deterministically
 * to the exact same species, variant, and micro-variation across sessions/devices.
 */
export function hashSessionId(sessionId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < sessionId.length; i++) {
    hash ^= sessionId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getDeterministicSpecies(sessionId: string): ForestSpeciesId {
  const hash = hashSessionId(sessionId || 'default-session');
  return FOREST_SPECIES_LIST[hash % FOREST_SPECIES_LIST.length].id;
}

export function getDeterministicVariant(sessionId: string): 0 | 1 | 2 {
  const hash = hashSessionId(`${sessionId || 'default-session'}:v`);
  return (hash % 3) as 0 | 1 | 2;
}

export function getDeterministicRotationY(sessionId: string): number {
  const hash = hashSessionId(`${sessionId || 'default-session'}:rot`);
  return ((hash % 3600) / 3600) * Math.PI * 2;
}

export function getDeterministicScaleJitter(sessionId: string): number {
  const hash = hashSessionId(`${sessionId || 'default-session'}:jit`);
  return 0.92 + ((hash % 17) / 16) * 0.16; // 0.92..1.08
}

/**
 * Size bucket rules:
 * - under 15 min: sprout / small flower
 * - 15-30 min (15..29): sapling / bush
 * - 30-50 min (30..49): small tree
 * - 50-90 min (50..90): full tree
 * - over 90 min (91+): grand tree
 */
export function getPlantSizeTier(minutes: number): PlantSizeTier {
  if (!Number.isFinite(minutes) || minutes < 15) return 'sprout';
  if (minutes < 30) return 'sapling';
  if (minutes < 50) return 'small';
  if (minutes <= 90) return 'full';
  return 'grand';
}

export function getPlantSizeLabel(
  tier: PlantSizeTier,
  species: ForestSpeciesId
): string {
  switch (tier) {
    case 'sprout':
      return species === 'tall-flower' ? 'Small flower' : 'Sprout';
    case 'sapling':
      return species === 'flowering-bush' || species === 'cactus'
        ? 'Young bush'
        : 'Sapling';
    case 'small':
      return 'Small tree';
    case 'full':
      return 'Full tree';
    case 'grand':
      return 'Grand tree';
  }
}

/**
 * Derives a ForestPlant from a FocusSession without duplicate storage.
 * - Breaks plant nothing.
 * - Sessions under 1 minute plant nothing.
 * - Cancelled sessions inside the 60s grace period plant nothing.
 * - Cancelled sessions after the 60s grace period become wilted plants.
 * - Completed work sessions >= 1 min become healthy grown plants.
 */
export function deriveForestPlant(session: FocusSession): ForestPlant | null {
  if (!session || typeof session.id !== 'string' || !session.id.trim()) return null;
  if (session.type === 'break') return null;
  if (typeof session.minutes !== 'number' || !Number.isFinite(session.minutes)) {
    return null;
  }
  if (session.minutes < 1) return null;

  const isCancelled = session.status === 'cancelled';
  if (isCancelled && session.startedAt && session.completedAt) {
    const startMs = Date.parse(session.startedAt);
    const endMs = Date.parse(session.completedAt);
    if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
      const elapsedSeconds = (endMs - startMs) / 1000;
      if (elapsedSeconds >= 0 && elapsedSeconds < 60) {
        return null;
      }
    }
  }

  const roundedMinutes = Math.max(1, Math.round(session.minutes));
  const species = getDeterministicSpecies(session.id);

  return {
    sessionId: session.id,
    dateKey: session.dateKey || formatDateKey(new Date()),
    completedAt: session.completedAt || `${session.dateKey || formatDateKey(new Date())}T12:00:00.000Z`,
    minutes: roundedMinutes,
    intention: (session.label || 'Focus session').trim() || 'Focus session',
    species,
    variant: getDeterministicVariant(session.id),
    sizeTier: getPlantSizeTier(roundedMinutes),
    wilted: isCancelled,
    rotationY: getDeterministicRotationY(session.id),
    scaleJitter: getDeterministicScaleJitter(session.id),
  };
}

export function deriveForestPlants(
  sessions: ReadonlyArray<FocusSession>
): ForestPlant[] {
  const plants: ForestPlant[] = [];
  for (const session of sessions) {
    const plant = deriveForestPlant(session);
    if (plant) plants.push(plant);
  }
  plants.sort((a, b) => {
    const dateCmp = a.dateKey.localeCompare(b.dateKey);
    if (dateCmp !== 0) return dateCmp;
    const completedCmp = a.completedAt.localeCompare(b.completedAt);
    if (completedCmp !== 0) return completedCmp;
    return a.sessionId.localeCompare(b.sessionId);
  });
  return plants;
}

export function filterForestPlantsByPeriod(
  plants: ReadonlyArray<ForestPlant>,
  mode: ForestPeriodMode,
  periodKey: string
): ForestPlant[] {
  if (!periodKey) return [...plants];
  const prefix = mode === 'month' ? periodKey.slice(0, 7) : periodKey.slice(0, 4);
  return plants.filter((p) => p.dateKey.startsWith(prefix));
}

const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5));

/**
 * Places plants chronologically from earliest (center) outward along a spacious
 * botanical phyllotaxis spiral so hundreds of plants remain readable and collision-free.
 */
export function buildForestLayout(
  plants: ReadonlyArray<ForestPlant>
): { placed: PlacedForestPlant[]; groundRadius: number } {
  const count = plants.length;
  if (count === 0) {
    return { placed: [], groundRadius: 10 };
  }

  const spacing = 2.05;
  const placed: PlacedForestPlant[] = plants.map((plant, index) => {
    const radius = index === 0 ? 0 : spacing * Math.sqrt(index + 0.35);
    const angle = index * GOLDEN_ANGLE_RAD;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const baseScale = PLANT_TIER_SCALES[plant.sizeTier];
    const scale = baseScale * plant.scaleJitter;
    const hitboxRadius = Math.max(0.55, 0.72 * scale);
    const hitboxHeight = Math.max(1.05, 2.35 * scale);

    return {
      plant,
      index,
      x,
      z,
      scale,
      hitboxRadius,
      hitboxHeight,
    };
  });

  const maxRadius = placed.reduce(
    (max, item) => Math.max(max, Math.hypot(item.x, item.z)),
    0
  );
  const groundRadius = Math.max(9.5, maxRadius + 4.8);
  return { placed, groundRadius };
}

export function computeForestStats(
  plants: ReadonlyArray<ForestPlant>
): ForestSummaryStats {
  let treesGrown = 0;
  let wiltedCount = 0;
  let totalFocusMinutes = 0;
  const speciesCounts = new Map<ForestSpeciesId, number>();

  for (const p of plants) {
    if (p.wilted) wiltedCount += 1;
    else treesGrown += 1;
    totalFocusMinutes += p.minutes;
    speciesCounts.set(p.species, (speciesCounts.get(p.species) ?? 0) + 1);
  }

  let mostCommonSpecies: ForestSummaryStats['mostCommonSpecies'] = null;
  for (const spec of FOREST_SPECIES_LIST) {
    const count = speciesCounts.get(spec.id) ?? 0;
    if (count > 0 && (!mostCommonSpecies || count > mostCommonSpecies.count)) {
      mostCommonSpecies = {
        species: spec.id,
        label: spec.label,
        count,
      };
    }
  }

  return {
    totalPlants: plants.length,
    treesGrown,
    wiltedCount,
    totalFocusMinutes,
    mostCommonSpecies,
  };
}

export function getDefaultForestPeriodKey(
  mode: ForestPeriodMode,
  now: Date = new Date()
): string {
  const year = now.getFullYear();
  if (mode === 'year') return String(year);
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function shiftForestPeriodKey(
  mode: ForestPeriodMode,
  currentKey: string,
  delta: -1 | 1
): string {
  if (mode === 'year') {
    const yr = Number.parseInt(currentKey.slice(0, 4), 10);
    const baseYear = Number.isFinite(yr) ? yr : new Date().getFullYear();
    return String(Math.max(2000, Math.min(2100, baseYear + delta)));
  }

  const [yStr, mStr] = currentKey.split('-');
  const yr = Number.parseInt(yStr, 10);
  const mo = Number.parseInt(mStr, 10);
  if (!Number.isFinite(yr) || !Number.isFinite(mo) || mo < 1 || mo > 12) {
    return getDefaultForestPeriodKey('month');
  }
  const shifted = new Date(yr, mo - 1 + delta, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`;
}

export function formatForestPeriodLabel(
  mode: ForestPeriodMode,
  periodKey: string
): string {
  if (mode === 'year') return periodKey.slice(0, 4);
  const [yStr, mStr] = periodKey.split('-');
  const yr = Number.parseInt(yStr, 10);
  const mo = Number.parseInt(mStr, 10);
  if (!Number.isFinite(yr) || !Number.isFinite(mo) || mo < 1 || mo > 12) {
    return periodKey;
  }
  return new Date(yr, mo - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Computes the live 3D growth state for an active or recently finished/wilted Focus timer session.
 */
export function computeLiveGrowthState(params: {
  sessionId: string;
  elapsedSeconds: number;
  targetDurationSeconds: number | null;
  isRunning: boolean;
  isWilted: boolean;
}): LiveGrowthState {
  const species = getDeterministicSpecies(params.sessionId || 'preview');
  const variant = getDeterministicVariant(params.sessionId || 'preview');
  const elapsedMinutes = Math.max(0, params.elapsedSeconds) / 60;
  const targetMinutes =
    params.targetDurationSeconds !== null && params.targetDurationSeconds > 0
      ? params.targetDurationSeconds / 60
      : null;

  const progress =
    targetMinutes !== null
      ? Math.max(0, Math.min(1, elapsedMinutes / targetMinutes))
      : Math.max(0, Math.min(1, elapsedMinutes / 90));

  // Determine the botanical tier reached so far, matching session duration tiers cleanly.
  const effectiveDurationMinutes = params.isRunning
    ? elapsedMinutes
    : targetMinutes ?? elapsedMinutes;
  const sizeTier = getPlantSizeTier(effectiveDurationMinutes);

  if (params.isWilted) {
    return {
      species,
      variant,
      sizeTier,
      stageLabel: 'Wilted',
      visualScale: Math.max(0.42, PLANT_TIER_SCALES[sizeTier] * 0.88),
      progress,
      wilted: true,
    };
  }

  if (!params.isRunning) {
    return {
      species,
      variant,
      sizeTier: 'sprout',
      stageLabel: 'Seedling ready',
      visualScale: 0.42,
      progress: 0,
      wilted: false,
    };
  }

  // Smoothly grow within the current session while stepping across botanical stages
  const targetTier = targetMinutes !== null ? getPlantSizeTier(targetMinutes) : 'grand';
  const maxTargetScale = PLANT_TIER_SCALES[targetTier];
  const visualScale = 0.34 + (maxTargetScale - 0.34) * Math.pow(progress, 0.72);

  let stageLabel = 'Sprouting';
  if (progress >= 0.85) {
    stageLabel = getPlantSizeLabel(targetTier, species);
  } else if (progress >= 0.55) {
    stageLabel = 'Leafing out';
  } else if (progress >= 0.25) {
    stageLabel = 'Taking root';
  }

  return {
    species,
    variant,
    sizeTier,
    stageLabel,
    visualScale,
    progress,
    wilted: false,
  };
}
