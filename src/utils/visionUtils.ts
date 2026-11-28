import { getTodayKey } from '../data/initialData';
import {
  ChapterColorId,
  DEFAULT_CHAPTER_COLOR,
  LIFE_AREA_IDS,
  LifeAreaId,
  VisionGoal,
  VisionGoalStatus,
  VisionHorizon,
  VisionMilestone,
  YearlyTheme,
} from '../types/dashboard';
import { VALID_CHAPTER_COLORS } from './lifeUtils';
import { normalizeDateKey } from './taskUtils';

export interface VisionHorizonMeta {
  id: VisionHorizon;
  label: string;
  shortLabel: string;
  description: string;
}

export const VISION_HORIZONS: readonly VisionHorizonMeta[] = [
  {
    id: 'this-year',
    label: 'This year',
    shortLabel: 'This year',
    description: 'Goals to anchor the current year',
  },
  {
    id: '5-years',
    label: '5 years',
    shortLabel: '5 years',
    description: 'Medium-term craft, milestones, and growth',
  },
  {
    id: '10-years',
    label: '10 years',
    shortLabel: '10 years',
    description: 'Long-range north stars',
  },
  {
    id: 'someday',
    label: 'Someday',
    shortLabel: 'Bucket list',
    description: 'Experiences and life wishes to check off someday',
  },
] as const;

export const VALID_VISION_HORIZONS: readonly VisionHorizon[] = [
  'this-year',
  '5-years',
  '10-years',
  'someday',
] as const;

export const VISION_GOAL_STATUSES: ReadonlyArray<{
  id: VisionGoalStatus;
  label: string;
}> = [
  { id: 'not-started', label: 'Not started' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
] as const;

export const VALID_VISION_STATUSES: readonly VisionGoalStatus[] = [
  'not-started',
  'in-progress',
  'done',
] as const;

export const VISION_EMOJI_PRESETS: readonly string[] = [
  '🎯',
  '🚀',
  '📚',
  '🏃',
  '🧠',
  '🤝',
  '🛠️',
  '✨',
  '🏔️',
  '🧭',
  '🎨',
  '🌱',
  '🏆',
  '✈️',
  '💡',
  '🔥',
] as const;

export interface VisionExamplePrompt {
  id: string;
  title: string;
  note: string;
  areaId: LifeAreaId;
  emoji: string;
  horizon: VisionHorizon;
  milestones: string[];
}

export const VISION_EXAMPLE_PROMPTS: readonly VisionExamplePrompt[] = [
  {
    id: 'prompt-project',
    title: 'Ship a side project from scratch',
    note: 'Take one idea from sketch to a live release people can try.',
    areaId: 'projects',
    emoji: '🚀',
    horizon: 'this-year',
    milestones: ['Sketch core scope', 'Build working prototype', 'Publish and share'],
  },
  {
    id: 'prompt-run',
    title: 'Run 10 km without stopping',
    note: 'Build steady endurance three mornings a week.',
    areaId: 'body',
    emoji: '🏃',
    horizon: 'this-year',
    milestones: ['Run 3 km comfortably', 'Complete 5 km nonstop', 'Finish 10 km route'],
  },
  {
    id: 'prompt-bucket',
    title: 'Watch the northern lights under a dark sky',
    note: 'Bucket list trip during winter solar peak.',
    areaId: 'mind',
    emoji: '✨',
    horizon: 'someday',
    milestones: [],
  },
] as const;

export function sanitizeYearlyTheme(raw: unknown): YearlyTheme | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const rawYear =
    typeof rec.year === 'number'
      ? rec.year
      : typeof rec.id === 'string' && /^\d{4}$/.test(rec.id.trim())
        ? Number(rec.id.trim())
        : NaN;
  if (!Number.isFinite(rawYear)) return null;
  const year = Math.round(rawYear);
  if (year < 1900 || year > 2200) return null;

  const phrase =
    typeof rec.phrase === 'string' ? rec.phrase.trim().slice(0, 120) : '';
  if (!phrase) return null;

  const description =
    typeof rec.description === 'string' ? rec.description.trim().slice(0, 240) : '';
  const color: ChapterColorId =
    typeof rec.color === 'string' &&
    VALID_CHAPTER_COLORS.includes(rec.color as ChapterColorId)
      ? (rec.color as ChapterColorId)
      : DEFAULT_CHAPTER_COLOR;

  return {
    id: String(year),
    year,
    phrase,
    description,
    color,
    createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : undefined,
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : undefined,
  };
}

export function validateYearlyThemes(raw: unknown): YearlyTheme[] {
  if (!Array.isArray(raw)) return [];
  const byYear = new Map<number, YearlyTheme>();
  for (const item of raw) {
    const clean = sanitizeYearlyTheme(item);
    if (!clean) continue;
    byYear.set(clean.year, clean);
  }
  return Array.from(byYear.values()).sort((a, b) => b.year - a.year);
}

export function sanitizeVisionMilestones(raw: unknown): VisionMilestone[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: VisionMilestone[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim().slice(0, 128)
        : `ms_${result.length + 1}`;
    const title =
      typeof rec.title === 'string' ? rec.title.trim().slice(0, 200) : '';
    if (!title || seen.has(id)) continue;
    seen.add(id);
    result.push({
      id,
      title,
      completed: Boolean(rec.completed),
    });
    if (result.length >= 25) break;
  }
  return result;
}

export function sanitizeVisionGoal(raw: unknown): VisionGoal | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;

  const id =
    typeof rec.id === 'string' && rec.id.trim()
      ? rec.id.trim().slice(0, 128)
      : '';
  const title =
    typeof rec.title === 'string' ? rec.title.trim().slice(0, 200) : '';
  if (!id || !title) return null;

  const note =
    typeof rec.note === 'string' && rec.note.trim()
      ? rec.note.trim().slice(0, 2000)
      : undefined;

  const areaId: LifeAreaId =
    typeof rec.areaId === 'string' && LIFE_AREA_IDS.includes(rec.areaId as LifeAreaId)
      ? (rec.areaId as LifeAreaId)
      : 'projects';

  const rawEmoji =
    typeof rec.emoji === 'string' && rec.emoji.trim()
      ? rec.emoji.trim().slice(0, 16)
      : '🎯';

  const status: VisionGoalStatus =
    typeof rec.status === 'string' &&
    VALID_VISION_STATUSES.includes(rec.status as VisionGoalStatus)
      ? (rec.status as VisionGoalStatus)
      : 'not-started';

  const horizon: VisionHorizon =
    typeof rec.horizon === 'string' &&
    VALID_VISION_HORIZONS.includes(rec.horizon as VisionHorizon)
      ? (rec.horizon as VisionHorizon)
      : 'this-year';

  const order =
    typeof rec.order === 'number' && Number.isFinite(rec.order) && rec.order >= 0
      ? Math.min(1_000_000, Math.round(rec.order))
      : 0;

  const milestones = sanitizeVisionMilestones(rec.milestones);
  const completedAt = normalizeDateKey(rec.completedAt) ?? undefined;

  return {
    id,
    title,
    ...(note !== undefined ? { note } : {}),
    areaId,
    emoji: rawEmoji,
    status,
    horizon,
    order,
    ...(milestones.length > 0 ? { milestones } : {}),
    ...(completedAt ? { completedAt } : {}),
    createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : undefined,
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : undefined,
  };
}

export function validateVisionGoals(raw: unknown): VisionGoal[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: VisionGoal[] = [];
  for (const item of raw) {
    const clean = sanitizeVisionGoal(item);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    result.push(clean);
  }
  const horizonRank = new Map<VisionHorizon, number>(
    VALID_VISION_HORIZONS.map((h, i) => [h, i])
  );
  return result.sort((a, b) => {
    const hDiff = (horizonRank.get(a.horizon) ?? 0) - (horizonRank.get(b.horizon) ?? 0);
    if (hDiff !== 0) return hDiff;
    if (a.order !== b.order) return a.order - b.order;
    return a.title.localeCompare(b.title);
  });
}

export interface VisionGoalProgress {
  percent: number;
  completedMilestones: number;
  totalMilestones: number;
  source: 'milestones' | 'status';
}

export function computeVisionGoalProgress(goal: VisionGoal): VisionGoalProgress {
  const milestones = goal.milestones ?? [];
  if (milestones.length > 0) {
    const completedMilestones = milestones.filter((m) => m.completed).length;
    const percent = Math.round((completedMilestones / milestones.length) * 100);
    return {
      percent,
      completedMilestones,
      totalMilestones: milestones.length,
      source: 'milestones',
    };
  }

  const percent =
    goal.status === 'done' ? 100 : goal.status === 'in-progress' ? 50 : 0;
  return {
    percent,
    completedMilestones: 0,
    totalMilestones: 0,
    source: 'status',
  };
}

export function deriveVisionStatusFromMilestones(
  milestones: VisionMilestone[] | undefined,
  fallbackStatus: VisionGoalStatus
): VisionGoalStatus {
  if (!milestones || milestones.length === 0) return fallbackStatus;
  const doneCount = milestones.filter((m) => m.completed).length;
  if (doneCount === 0) return 'not-started';
  if (doneCount === milestones.length) return 'done';
  return 'in-progress';
}

export function toggleVisionGoalStatusWithDate(
  goal: VisionGoal,
  nextStatus: VisionGoalStatus,
  todayKey = getTodayKey()
): Pick<VisionGoal, 'status' | 'completedAt'> {
  if (nextStatus === 'done') {
    return {
      status: 'done',
      completedAt: goal.completedAt || todayKey,
    };
  }
  return {
    status: nextStatus,
    completedAt: undefined,
  };
}

export interface VisionSummaryStats {
  totalGoals: number;
  hasData: boolean;
  doneThisYear: number;
  inProgressCount: number;
  bucketTotal: number;
  bucketDone: number;
  areaCounts: Record<LifeAreaId, number>;
}

export function computeVisionSummary(
  goals: VisionGoal[],
  currentYear = new Date().getFullYear()
): VisionSummaryStats {
  const yearPrefix = `${currentYear}-`;
  const areaCounts: Record<LifeAreaId, number> = {
    study: 0,
    body: 0,
    mind: 0,
    people: 0,
    skills: 0,
    projects: 0,
  };

  let doneThisYear = 0;
  let inProgressCount = 0;
  let bucketTotal = 0;
  let bucketDone = 0;

  for (const goal of goals) {
    areaCounts[goal.areaId] = (areaCounts[goal.areaId] ?? 0) + 1;

    if (goal.status === 'in-progress') {
      inProgressCount += 1;
    }

    if (goal.status === 'done') {
      const doneInYear = goal.completedAt
        ? goal.completedAt.startsWith(yearPrefix)
        : goal.horizon === 'this-year';
      if (doneInYear) {
        doneThisYear += 1;
      }
    }

    if (goal.horizon === 'someday') {
      bucketTotal += 1;
      if (goal.status === 'done') {
        bucketDone += 1;
      }
    }
  }

  return {
    totalGoals: goals.length,
    hasData: goals.length > 0,
    doneThisYear,
    inProgressCount,
    bucketTotal,
    bucketDone,
    areaCounts,
  };
}

export function reorderVisionGoals(
  goals: VisionGoal[],
  draggedId: string,
  targetHorizon: VisionHorizon,
  targetIndex?: number
): { nextGoals: VisionGoal[]; changedGoals: VisionGoal[] } {
  const dragged = goals.find((g) => g.id === draggedId);
  if (!dragged) {
    return { nextGoals: goals, changedGoals: [] };
  }

  const sourceHorizon = dragged.horizon;
  const byHorizon = new Map<VisionHorizon, VisionGoal[]>();
  for (const h of VALID_VISION_HORIZONS) {
    byHorizon.set(
      h,
      goals
        .filter((g) => g.horizon === h && g.id !== draggedId)
        .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
    );
  }

  const targetList = [...(byHorizon.get(targetHorizon) ?? [])];
  const clampedIndex =
    typeof targetIndex === 'number' && Number.isFinite(targetIndex)
      ? Math.max(0, Math.min(targetList.length, Math.round(targetIndex)))
      : targetList.length;

  const movedGoal: VisionGoal = {
    ...dragged,
    horizon: targetHorizon,
  };
  targetList.splice(clampedIndex, 0, movedGoal);
  byHorizon.set(targetHorizon, targetList);

  const affectedHorizons = new Set<VisionHorizon>([sourceHorizon, targetHorizon]);
  const updatedById = new Map<string, VisionGoal>();
  const changedGoals: VisionGoal[] = [];

  for (const h of VALID_VISION_HORIZONS) {
    const list = byHorizon.get(h) ?? [];
    list.forEach((item, idx) => {
      const nextItem: VisionGoal = affectedHorizons.has(h)
        ? { ...item, horizon: h, order: idx }
        : item;
      updatedById.set(nextItem.id, nextItem);
      const orig = goals.find((g) => g.id === nextItem.id);
      if (orig && (orig.horizon !== nextItem.horizon || orig.order !== nextItem.order)) {
        changedGoals.push(nextItem);
      }
    });
  }

  const nextGoals = validateVisionGoals(Array.from(updatedById.values()));
  return { nextGoals, changedGoals };
}

export function getNextVisionOrder(
  goals: VisionGoal[],
  horizon: VisionHorizon
): number {
  const inHorizon = goals.filter((g) => g.horizon === horizon);
  if (inHorizon.length === 0) return 0;
  return Math.max(...inHorizon.map((g) => g.order)) + 1;
}

export function getYearlyThemeForYear(
  themes: YearlyTheme[],
  year: number
): YearlyTheme | null {
  return themes.find((t) => t.year === year) ?? null;
}

export function getVisionYearOptions(
  themes: YearlyTheme[],
  currentYear = new Date().getFullYear()
): number[] {
  const years = new Set<number>();
  for (let y = currentYear - 5; y <= currentYear + 10; y += 1) {
    years.add(y);
  }
  for (const t of themes) {
    years.add(t.year);
  }
  return Array.from(years).sort((a, b) => a - b);
}
