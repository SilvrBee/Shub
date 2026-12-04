import { formatDateKey, getCurrentWeekDateKeys, getTodayKey } from '../data/initialData';
import {
  AreaSettings,
  CountdownItem,
  FocusSession,
  PLANNER_BLOCK_TYPES,
  PlannerBlock,
  PlannerBlockType,
  PlannerTemplate,
  PlannerTemplateBlock,
} from '../types/dashboard';
import {
  CountdownDisplayMeta,
  getCountdownDisplay,
  getPinnedCountdown,
} from './lifeUtils';
import { isFocusWorkSession } from './focusUtils';
import {
  addDaysToDateKey,
  formatTimeShort,
  parseDateKeyLocal,
} from './taskUtils';

export const PLANNER_SNAP_MINUTES = 15;
export const DEFAULT_PLANNER_DAY_START = '06:00';
export const DEFAULT_PLANNER_DAY_END = '23:00';
export const MAX_PLANNER_TEMPLATE_BLOCKS = 48;

export interface PlannerTypeMeta {
  type: PlannerBlockType;
  label: string;
  colorVar: string;
  textColorVar: string;
}

export const PLANNER_TYPE_META: Record<PlannerBlockType, PlannerTypeMeta> = {
  Study: {
    type: 'Study',
    label: 'Study',
    colorVar: 'var(--cadence-area-study)',
    textColorVar: 'var(--cadence-area-study-text)',
  },
  Break: {
    type: 'Break',
    label: 'Break',
    colorVar: 'var(--cadence-area-mind)',
    textColorVar: 'var(--cadence-area-mind-text)',
  },
  Meal: {
    type: 'Meal',
    label: 'Meal',
    colorVar: 'var(--cadence-area-people)',
    textColorVar: 'var(--cadence-area-people-text)',
  },
  Walk: {
    type: 'Walk',
    label: 'Walk',
    colorVar: 'var(--cadence-area-body)',
    textColorVar: 'var(--cadence-area-body-text)',
  },
  'Sleep/Rest': {
    type: 'Sleep/Rest',
    label: 'Sleep/Rest',
    colorVar: 'var(--cadence-area-skills)',
    textColorVar: 'var(--cadence-area-skills-text)',
  },
  Other: {
    type: 'Other',
    label: 'Other',
    colorVar: 'var(--cadence-area-muted)',
    textColorVar: 'var(--cadence-area-muted-text)',
  },
};

const VALID_PLANNER_TYPES = new Set<string>(PLANNER_BLOCK_TYPES);

export function isValidPlannerBlockType(val: unknown): val is PlannerBlockType {
  return typeof val === 'string' && VALID_PLANNER_TYPES.has(val);
}

/**
 * Parses a strict 24-hour HH:MM string (00:00..23:59, plus optional 24:00).
 */
export function plannerTimeToMinutes(raw: unknown, allow2400 = true): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (allow2400 && trimmed === '24:00') return 24 * 60;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(trimmed);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesToPlannerTime(totalMinutes: number, allow2400 = true): string {
  const maxMin = allow2400 ? 24 * 60 : 23 * 60 + 59;
  const clamped = Math.max(0, Math.min(maxMin, Math.round(totalMinutes)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Snaps a minute offset onto the 15-minute planner grid and clamps to [minMinutes, maxMinutes].
 */
export function snapMinutesToGrid(
  rawMinutes: number,
  minMinutes = 0,
  maxMinutes = 24 * 60,
  step = PLANNER_SNAP_MINUTES
): number {
  if (!Number.isFinite(rawMinutes)) return minMinutes;
  const safeStep = Math.max(1, Math.round(step));
  const snapped = Math.round(rawMinutes / safeStep) * safeStep;
  return Math.max(minMinutes, Math.min(maxMinutes, snapped));
}

export function isValidPlannerTimeRange(startTime: string, endTime: string): boolean {
  const startMin = plannerTimeToMinutes(startTime, false);
  const endMin = plannerTimeToMinutes(endTime, true);
  if (startMin === null || endMin === null) return false;
  return endMin > startMin && startMin >= 0 && endMin <= 24 * 60;
}

export interface PlannerDayWindow {
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  totalMinutes: number;
}

export function resolvePlannerDayWindow(
  dayStart?: string,
  dayEnd?: string
): PlannerDayWindow {
  const parsedStart = plannerTimeToMinutes(dayStart, false);
  const parsedEnd = plannerTimeToMinutes(dayEnd, true);

  let startMinutes = parsedStart !== null ? parsedStart : 6 * 60;
  let endMinutes = parsedEnd !== null ? parsedEnd : 23 * 60;

  if (endMinutes - startMinutes < 60) {
    startMinutes = 6 * 60;
    endMinutes = 23 * 60;
  }

  return {
    startTime: minutesToPlannerTime(startMinutes, false),
    endTime: minutesToPlannerTime(endMinutes, true),
    startMinutes,
    endMinutes,
    totalMinutes: endMinutes - startMinutes,
  };
}

export function formatPlannerTimeLabel(
  timeStr: string,
  timeFormat: '12h' | '24h'
): string {
  if (timeStr === '24:00') {
    return timeFormat === '12h' ? '12:00 AM' : '24:00';
  }
  return formatTimeShort(timeStr, timeFormat);
}

export function formatPlannerHours(minutes: number): string {
  const safe = Math.max(0, minutes);
  const hours = safe / 60;
  const formatted = hours.toFixed(1).replace(/\.0$/, '');
  return `${formatted}h`;
}

export function formatPlannerDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  return addDaysToDateKey(dateKey, deltaDays);
}

/**
 * Returns true if two same-day blocks overlap in time (touching endpoints e.g. 09:00-10:00 and 10:00-11:00 do NOT overlap).
 */
export function doPlannerBlocksOverlap(
  a: Pick<PlannerBlock, 'startTime' | 'endTime'>,
  b: Pick<PlannerBlock, 'startTime' | 'endTime'>
): boolean {
  const aStart = plannerTimeToMinutes(a.startTime, false);
  const aEnd = plannerTimeToMinutes(a.endTime, true);
  const bStart = plannerTimeToMinutes(b.startTime, false);
  const bEnd = plannerTimeToMinutes(b.endTime, true);
  if (aStart === null || aEnd === null || bStart === null || bEnd === null) return false;
  if (aEnd <= aStart || bEnd <= bStart) return false;
  return aStart < bEnd && bStart < aEnd;
}

export function findOverlappingBlocks<
  T extends Pick<PlannerBlock, 'startTime' | 'endTime'> & { id?: string }
>(
  candidate: Pick<PlannerBlock, 'startTime' | 'endTime'>,
  dayBlocks: ReadonlyArray<T>,
  excludeId?: string
): T[] {
  return dayBlocks
    .filter((block) => {
      if (excludeId && block.id === excludeId) return false;
      return doPlannerBlocksOverlap(candidate, block);
    })
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export interface PlannerPositionedBlock {
  block: PlannerBlock;
  startMinutes: number;
  endMinutes: number;
  lane: number;
  laneCount: number;
  hasOverlap: boolean;
  overlapIds: string[];
}

/**
 * Computes side-by-side column lanes and explicit overlap metadata for a day's blocks
 * so overlapping blocks remain clearly visible and flagged instead of silently hiding one another.
 */
export function computeOverlapLayout(
  dayBlocks: ReadonlyArray<PlannerBlock>
): PlannerPositionedBlock[] {
  const valid = dayBlocks
    .map((block) => {
      const startMinutes = plannerTimeToMinutes(block.startTime, false);
      const endMinutes = plannerTimeToMinutes(block.endTime, true);
      if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
        return null;
      }
      return { block, startMinutes, endMinutes };
    })
    .filter(
      (
        item
      ): item is { block: PlannerBlock; startMinutes: number; endMinutes: number } =>
        item !== null
    )
    .sort((a, b) => {
      if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
      if (a.endMinutes !== b.endMinutes) return a.endMinutes - b.endMinutes;
      return a.block.id.localeCompare(b.block.id);
    });

  if (valid.length === 0) return [];

  const overlapMap = new Map<string, string[]>();
  for (let i = 0; i < valid.length; i += 1) {
    overlapMap.set(valid[i].block.id, []);
  }
  for (let i = 0; i < valid.length; i += 1) {
    for (let j = i + 1; j < valid.length; j += 1) {
      if (valid[j].startMinutes < valid[i].endMinutes) {
        overlapMap.get(valid[i].block.id)!.push(valid[j].block.id);
        overlapMap.get(valid[j].block.id)!.push(valid[i].block.id);
      } else {
        break;
      }
    }
  }

  // Partition into overlapping clusters to assign column lanes
  const result: PlannerPositionedBlock[] = [];
  let clusterStart = 0;
  while (clusterStart < valid.length) {
    let clusterEnd = clusterStart + 1;
    let maxEnd = valid[clusterStart].endMinutes;
    while (clusterEnd < valid.length && valid[clusterEnd].startMinutes < maxEnd) {
      maxEnd = Math.max(maxEnd, valid[clusterEnd].endMinutes);
      clusterEnd += 1;
    }

    const cluster = valid.slice(clusterStart, clusterEnd);
    const laneEndTimes: number[] = [];
    const assignedLanes: number[] = [];

    for (const item of cluster) {
      let laneIdx = laneEndTimes.findIndex((endMin) => endMin <= item.startMinutes);
      if (laneIdx === -1) {
        laneIdx = laneEndTimes.length;
        laneEndTimes.push(item.endMinutes);
      } else {
        laneEndTimes[laneIdx] = item.endMinutes;
      }
      assignedLanes.push(laneIdx);
    }

    const laneCount = Math.max(1, laneEndTimes.length);
    cluster.forEach((item, idx) => {
      const overlapIds = overlapMap.get(item.block.id) ?? [];
      result.push({
        block: item.block,
        startMinutes: item.startMinutes,
        endMinutes: item.endMinutes,
        lane: assignedLanes[idx],
        laneCount,
        hasOverlap: overlapIds.length > 0,
        overlapIds,
      });
    });

    clusterStart = clusterEnd;
  }

  return result;
}

export interface DayPlannerSummary {
  dateKey: string;
  plannedStudyMinutes: number;
  doneStudyBlockMinutes: number;
  focusStudyMinutes: number;
  totalBlocks: number;
  doneBlocks: number;
  overlapBlockCount: number;
  weeklyStudyGoalHours: number;
  weeklyFocusMinutes: number;
  weeklyRemainingHours: number;
  pinnedCountdown: {
    item: CountdownItem;
    meta: CountdownDisplayMeta;
  } | null;
}

export function computeDayPlannerSummary(params: {
  dateKey: string;
  blocks: ReadonlyArray<PlannerBlock>;
  focusSessions: ReadonlyArray<FocusSession>;
  areaSettings: Pick<AreaSettings, 'studyWeeklyGoalHours'>;
  countdowns: ReadonlyArray<CountdownItem>;
  now?: Date;
}): DayPlannerSummary {
  const { dateKey, blocks, focusSessions, areaSettings, countdowns, now = new Date() } = params;
  const dayBlocks = blocks.filter((b) => b.dateKey === dateKey);

  let plannedStudyMinutes = 0;
  let doneStudyBlockMinutes = 0;
  let doneBlocks = 0;

  for (const block of dayBlocks) {
    if (block.done) doneBlocks += 1;
    const startMin = plannerTimeToMinutes(block.startTime, false);
    const endMin = plannerTimeToMinutes(block.endTime, true);
    if (startMin === null || endMin === null || endMin <= startMin) continue;
    const dur = endMin - startMin;
    if (block.type === 'Study') {
      plannedStudyMinutes += dur;
      if (block.done) doneStudyBlockMinutes += dur;
    }
  }

  const overlapLayout = computeOverlapLayout(dayBlocks);
  const overlapBlockCount = overlapLayout.filter((item) => item.hasOverlap).length;

  const focusStudyMinutes = focusSessions
    .filter((s) => isFocusWorkSession(s) && s.dateKey === dateKey)
    .reduce((sum, s) => sum + Math.max(0, s.minutes), 0);

  const anchorDate = parseDateKeyLocal(dateKey) ?? now;
  const weekKeys = new Set(getCurrentWeekDateKeys(anchorDate));
  const weeklyFocusMinutes = focusSessions
    .filter((s) => isFocusWorkSession(s) && weekKeys.has(s.dateKey))
    .reduce((sum, s) => sum + Math.max(0, s.minutes), 0);

  const weeklyStudyGoalHours = Math.max(
    1,
    Math.min(80, Math.round(areaSettings.studyWeeklyGoalHours || 10))
  );
  const weeklyRemainingHours = Math.max(
    0,
    Number((weeklyStudyGoalHours - weeklyFocusMinutes / 60).toFixed(1))
  );

  const pinned = getPinnedCountdown([...countdowns]);

  return {
    dateKey,
    plannedStudyMinutes,
    doneStudyBlockMinutes,
    focusStudyMinutes,
    totalBlocks: dayBlocks.length,
    doneBlocks,
    overlapBlockCount,
    weeklyStudyGoalHours,
    weeklyFocusMinutes,
    weeklyRemainingHours,
    pinnedCountdown: pinned
      ? {
          item: pinned,
          meta: getCountdownDisplay(pinned.targetDate, now),
        }
      : null,
  };
}

export interface PlannerWeekDayItem {
  dateKey: string;
  shortDay: string;
  dayNumber: number;
  isSelected: boolean;
  isToday: boolean;
  plannedStudyMinutes: number;
  focusMinutes: number;
  blockCount: number;
}

export function getPlannerWeekStrip(
  selectedDateKey: string,
  blocks: ReadonlyArray<PlannerBlock>,
  focusSessions: ReadonlyArray<FocusSession>,
  todayKey = getTodayKey()
): { days: PlannerWeekDayItem[]; maxPlannedStudyMinutes: number } {
  const anchor = parseDateKeyLocal(selectedDateKey) ?? new Date();
  const weekKeys = getCurrentWeekDateKeys(anchor);

  const studyMinsByDate = new Map<string, number>();
  const countByDate = new Map<string, number>();
  for (const b of blocks) {
    countByDate.set(b.dateKey, (countByDate.get(b.dateKey) ?? 0) + 1);
    if (b.type !== 'Study') continue;
    const s = plannerTimeToMinutes(b.startTime, false);
    const e = plannerTimeToMinutes(b.endTime, true);
    if (s !== null && e !== null && e > s) {
      studyMinsByDate.set(b.dateKey, (studyMinsByDate.get(b.dateKey) ?? 0) + (e - s));
    }
  }

  const focusByDate = new Map<string, number>();
  for (const session of focusSessions) {
    if (!isFocusWorkSession(session)) continue;
    focusByDate.set(
      session.dateKey,
      (focusByDate.get(session.dateKey) ?? 0) + Math.max(0, session.minutes)
    );
  }

  const days: PlannerWeekDayItem[] = weekKeys.map((dateKey) => {
    const dt = parseDateKeyLocal(dateKey) ?? anchor;
    return {
      dateKey,
      shortDay: dt.toLocaleDateString('en-US', { weekday: 'short' }),
      dayNumber: dt.getDate(),
      isSelected: dateKey === selectedDateKey,
      isToday: dateKey === todayKey,
      plannedStudyMinutes: studyMinsByDate.get(dateKey) ?? 0,
      focusMinutes: focusByDate.get(dateKey) ?? 0,
      blockCount: countByDate.get(dateKey) ?? 0,
    };
  });

  const maxPlannedStudyMinutes = Math.max(
    120,
    ...days.map((d) => d.plannedStudyMinutes)
  );

  return { days, maxPlannedStudyMinutes };
}

export function createTemplateBlocksFromDay(
  dayBlocks: ReadonlyArray<PlannerBlock>
): PlannerTemplateBlock[] {
  return [...dayBlocks]
    .filter((b) => isValidPlannerTimeRange(b.startTime, b.endTime))
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .slice(0, MAX_PLANNER_TEMPLATE_BLOCKS)
    .map((b) => ({
      title: b.title.trim().slice(0, 200) || 'Untitled Block',
      startTime: b.startTime,
      endTime: b.endTime,
      type: b.type,
      ...(b.label && b.label.trim() ? { label: b.label.trim().slice(0, 80) } : {}),
      ...(b.linkedTaskId && b.linkedTaskId.trim()
        ? { linkedTaskId: b.linkedTaskId.trim().slice(0, 128) }
        : {}),
    }));
}

export type PlannerApplyMode = 'replace' | 'merge';

export interface ApplyTemplateResult {
  nextBlocks: PlannerBlock[];
  addedBlocks: PlannerBlock[];
  removedIds: string[];
  overlapCount: number;
}

export function applyTemplateToDayBlocks(
  allBlocks: ReadonlyArray<PlannerBlock>,
  template: Pick<PlannerTemplate, 'blocks'>,
  targetDateKey: string,
  mode: PlannerApplyMode,
  createId: () => string
): ApplyTemplateResult {
  const safeDate = parseDateKeyLocal(targetDateKey) ? targetDateKey : getTodayKey();
  const existingDayBlocks = allBlocks.filter((b) => b.dateKey === safeDate);
  const removedIds = mode === 'replace' ? existingDayBlocks.map((b) => b.id) : [];
  const keptBlocks =
    mode === 'replace'
      ? allBlocks.filter((b) => b.dateKey !== safeDate)
      : [...allBlocks];

  const addedBlocks: PlannerBlock[] = [];
  for (const tplBlock of template.blocks.slice(0, MAX_PLANNER_TEMPLATE_BLOCKS)) {
    if (!isValidPlannerTimeRange(tplBlock.startTime, tplBlock.endTime)) continue;
    addedBlocks.push({
      id: createId(),
      dateKey: safeDate,
      title: tplBlock.title.trim().slice(0, 200) || 'Untitled Block',
      startTime: tplBlock.startTime,
      endTime: tplBlock.endTime,
      type: isValidPlannerBlockType(tplBlock.type) ? tplBlock.type : 'Other',
      ...(tplBlock.label && tplBlock.label.trim()
        ? { label: tplBlock.label.trim().slice(0, 80) }
        : {}),
      ...(tplBlock.linkedTaskId && tplBlock.linkedTaskId.trim()
        ? { linkedTaskId: tplBlock.linkedTaskId.trim().slice(0, 128) }
        : {}),
      done: false,
    });
  }

  const nextBlocks = [...keptBlocks, ...addedBlocks];
  const nextDayBlocks = nextBlocks.filter((b) => b.dateKey === safeDate);
  const overlapCount = computeOverlapLayout(nextDayBlocks).filter(
    (entry) => entry.hasOverlap
  ).length;

  return {
    nextBlocks,
    addedBlocks,
    removedIds,
    overlapCount,
  };
}

export function buildCopiedDayBlocks(
  allBlocks: ReadonlyArray<PlannerBlock>,
  sourceDateKey: string,
  targetDateKeys: ReadonlyArray<string>,
  mode: PlannerApplyMode,
  createId: () => string
): ApplyTemplateResult {
  const sourceBlocks = allBlocks.filter((b) => b.dateKey === sourceDateKey);
  const templateBlocks = createTemplateBlocksFromDay(sourceBlocks);

  const uniqueTargets = Array.from(
    new Set(
      targetDateKeys.filter(
        (key) => key !== sourceDateKey && parseDateKeyLocal(key) !== null
      )
    )
  );

  if (uniqueTargets.length === 0 || templateBlocks.length === 0) {
    return {
      nextBlocks: [...allBlocks],
      addedBlocks: [],
      removedIds: [],
      overlapCount: 0,
    };
  }

  const targetSet = new Set(uniqueTargets);
  const removedIds =
    mode === 'replace'
      ? allBlocks.filter((b) => targetSet.has(b.dateKey)).map((b) => b.id)
      : [];

  let working =
    mode === 'replace'
      ? allBlocks.filter((b) => !targetSet.has(b.dateKey))
      : [...allBlocks];

  const allAdded: PlannerBlock[] = [];
  let totalOverlapCount = 0;

  for (const targetKey of uniqueTargets) {
    const res = applyTemplateToDayBlocks(
      working,
      { blocks: templateBlocks },
      targetKey,
      mode,
      createId
    );
    working = res.nextBlocks;
    allAdded.push(...res.addedBlocks);
    totalOverlapCount += res.overlapCount;
  }

  return {
    nextBlocks: working,
    addedBlocks: allAdded,
    removedIds,
    overlapCount: totalOverlapCount,
  };
}

export interface CurrentAndNextPlannerBlocks {
  current: PlannerBlock | null;
  next: PlannerBlock[];
}

/**
 * Returns the active block covering `now` (if any) plus up to 2 upcoming blocks for today,
 * used on the Home Today card without rendering a timeline.
 */
export function getCurrentAndNextPlannerBlocks(
  blocks: ReadonlyArray<PlannerBlock>,
  todayKey = formatDateKey(new Date()),
  now = new Date()
): CurrentAndNextPlannerBlocks {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const todayValid = blocks
    .filter((b) => b.dateKey === todayKey && isValidPlannerTimeRange(b.startTime, b.endTime))
    .map((block) => ({
      block,
      startMin: plannerTimeToMinutes(block.startTime, false)!,
      endMin: plannerTimeToMinutes(block.endTime, true)!,
    }))
    .sort((a, b) => {
      if (a.startMin !== b.startMin) return a.startMin - b.startMin;
      if (a.endMin !== b.endMin) return a.endMin - b.endMin;
      return a.block.id.localeCompare(b.block.id);
    });

  const activeCandidates = todayValid.filter(
    (item) => item.startMin <= nowMinutes && nowMinutes < item.endMin
  );
  const preferredCurrent =
    activeCandidates.find((item) => !item.block.done) ?? activeCandidates[0] ?? null;

  const currentId = preferredCurrent?.block.id ?? null;
  const next = todayValid
    .filter(
      (item) =>
        item.block.id !== currentId &&
        item.startMin > nowMinutes &&
        !item.block.done
    )
    .slice(0, 2)
    .map((item) => item.block);

  return {
    current: preferredCurrent ? preferredCurrent.block : null,
    next,
  };
}

export function validatePlannerBlock(raw: unknown, fallbackIndex = 0): PlannerBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const dateKey =
    typeof rec.dateKey === 'string' && parseDateKeyLocal(rec.dateKey.trim())
      ? rec.dateKey.trim()
      : null;
  if (!dateKey) return null;

  const startMin = plannerTimeToMinutes(rec.startTime, false);
  const endMin = plannerTimeToMinutes(rec.endTime, true);
  if (startMin === null || endMin === null || endMin <= startMin) return null;

  const startTime = minutesToPlannerTime(startMin, false);
  const endTime = minutesToPlannerTime(endMin, true);
  const title =
    typeof rec.title === 'string' && rec.title.trim()
      ? rec.title.trim().slice(0, 200)
      : 'Untitled Block';
  const type: PlannerBlockType = isValidPlannerBlockType(rec.type) ? rec.type : 'Other';
  const id =
    typeof rec.id === 'string' && rec.id.trim()
      ? rec.id.trim().slice(0, 128)
      : `pblock_m_${fallbackIndex}`;
  const label =
    typeof rec.label === 'string' && rec.label.trim()
      ? rec.label.trim().slice(0, 80)
      : undefined;
  const linkedTaskId =
    typeof rec.linkedTaskId === 'string' && rec.linkedTaskId.trim()
      ? rec.linkedTaskId.trim().slice(0, 128)
      : undefined;

  return {
    id,
    dateKey,
    title,
    startTime,
    endTime,
    type,
    ...(label ? { label } : {}),
    ...(linkedTaskId ? { linkedTaskId } : {}),
    done: Boolean(rec.done),
  };
}

export function validatePlannerBlocks(raw: unknown): PlannerBlock[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PlannerBlock[] = [];
  raw.forEach((item, idx) => {
    const validated = validatePlannerBlock(item, idx);
    if (!validated) return;
    if (seen.has(validated.id)) return;
    seen.add(validated.id);
    out.push(validated);
  });
  return out;
}

export function validatePlannerTemplate(
  raw: unknown,
  fallbackIndex = 0
): PlannerTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const name =
    typeof rec.name === 'string' && rec.name.trim()
      ? rec.name.trim().slice(0, 120)
      : null;
  if (!name) return null;

  const id =
    typeof rec.id === 'string' && rec.id.trim()
      ? rec.id.trim().slice(0, 128)
      : `ptpl_m_${fallbackIndex}`;

  const rawBlocks = Array.isArray(rec.blocks) ? rec.blocks : [];
  const blocks: PlannerTemplateBlock[] = [];
  for (const item of rawBlocks.slice(0, MAX_PLANNER_TEMPLATE_BLOCKS)) {
    if (!item || typeof item !== 'object') continue;
    const bRec = item as Record<string, unknown>;
    const startMin = plannerTimeToMinutes(bRec.startTime, false);
    const endMin = plannerTimeToMinutes(bRec.endTime, true);
    if (startMin === null || endMin === null || endMin <= startMin) continue;
    const title =
      typeof bRec.title === 'string' && bRec.title.trim()
        ? bRec.title.trim().slice(0, 200)
        : 'Untitled Block';
    const type: PlannerBlockType = isValidPlannerBlockType(bRec.type)
      ? bRec.type
      : 'Other';
    const label =
      typeof bRec.label === 'string' && bRec.label.trim()
        ? bRec.label.trim().slice(0, 80)
        : undefined;
    const linkedTaskId =
      typeof bRec.linkedTaskId === 'string' && bRec.linkedTaskId.trim()
        ? bRec.linkedTaskId.trim().slice(0, 128)
        : undefined;

    blocks.push({
      title,
      startTime: minutesToPlannerTime(startMin, false),
      endTime: minutesToPlannerTime(endMin, true),
      type,
      ...(label ? { label } : {}),
      ...(linkedTaskId ? { linkedTaskId } : {}),
    });
  }

  return {
    id,
    name,
    blocks,
  };
}

export function validatePlannerTemplates(raw: unknown): PlannerTemplate[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PlannerTemplate[] = [];
  raw.forEach((item, idx) => {
    const validated = validatePlannerTemplate(item, idx);
    if (!validated) return;
    if (seen.has(validated.id)) return;
    seen.add(validated.id);
    out.push(validated);
  });
  return out;
}
