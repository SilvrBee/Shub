import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Layers,
  Link2,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { getTodayKey } from '../data/initialData';
import {
  AppSettings,
  AreaSettings,
  CountdownItem,
  DashboardView,
  FocusSession,
  PLANNER_BLOCK_TYPES,
  PlannerBlock,
  PlannerBlockType,
  PlannerTemplate,
  PlannerTemplateBlock,
  TaskItem,
} from '../types/dashboard';
import {
  ApplyTemplateResult,
  PLANNER_SNAP_MINUTES,
  PLANNER_TYPE_META,
  PlannerApplyMode,
  applyTemplateToDayBlocks,
  buildCopiedDayBlocks,
  computeDayPlannerSummary,
  computeOverlapLayout,
  createTemplateBlocksFromDay,
  findOverlappingBlocks,
  formatPlannerDuration,
  formatPlannerHours,
  formatPlannerTimeLabel,
  getPlannerWeekStrip,
  minutesToPlannerTime,
  plannerTimeToMinutes,
  resolvePlannerDayWindow,
  shiftDateKey,
  snapMinutesToGrid,
} from '../utils/plannerUtils';
import { useIsDoodleTheme } from '../hooks/useCadenceStyle';
import { parseDateKeyLocal } from '../utils/taskUtils';
import { DoodleEmptyScene, DoodleHeaderScene } from './DoodleKit';
import { EmptyStateLineIcon } from './EmptyStateIllustration';
import { CountdownIcon } from './LifeAreaIcon';
import { DatePickerField } from './ui/CustomDateTimePicker';
import { CustomSelect } from './ui/CustomSelect';
import { useDialogA11y } from '../hooks/useDialogA11y';

const HOUR_HEIGHT_PX = 64;
const PX_PER_MINUTE = HOUR_HEIGHT_PX / 60;
const MIN_BLOCK_MINUTES = 15;

interface PlannerViewProps {
  plannerBlocks: PlannerBlock[];
  plannerTemplates: PlannerTemplate[];
  tasks: TaskItem[];
  focusSessions: FocusSession[];
  areaSettings: AreaSettings;
  countdowns: CountdownItem[];
  settings: AppSettings;
  onCreateBlock: (
    block: Omit<PlannerBlock, 'id'>
  ) => PlannerBlock | void;
  onUpdateBlock: (id: string, patch: Partial<PlannerBlock>) => void;
  onDeleteBlock: (id: string) => void;
  onApplyBlockBatch: (
    removeIds: string[],
    createBlocks: PlannerBlock[]
  ) => Promise<void> | void;
  onCreateTemplate: (name: string, blocks: PlannerTemplateBlock[]) => void;
  onUpdateTemplate: (id: string, patch: Partial<PlannerTemplate>) => void;
  onDeleteTemplate: (id: string) => void;
  onStartFocusFromBlock: (block: PlannerBlock) => void;
}

interface BlockDraft {
  editingId: string | null;
  dateKey: string;
  title: string;
  startTime: string;
  endTime: string;
  type: PlannerBlockType;
  label: string;
  linkedTaskId: string;
  done: boolean;
}

interface ActiveDragState {
  kind: 'create' | 'move' | 'resize-start' | 'resize-end';
  blockId?: string;
  pointerId: number;
  originClientY: number;
  anchorMin: number;
  initialStartMin: number;
  initialEndMin: number;
  currentStartMin: number;
  currentEndMin: number;
  hasMoved: boolean;
}

function makeClientId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatReadableDateHeading(dateKey: string, todayKey: string): string {
  const parsed = parseDateKeyLocal(dateKey);
  if (!parsed) return dateKey;
  const base = parsed.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  if (dateKey === todayKey) return `Today · ${base}`;
  if (dateKey === shiftDateKey(todayKey, -1)) return `Yesterday · ${base}`;
  if (dateKey === shiftDateKey(todayKey, 1)) return `Tomorrow · ${base}`;
  return base;
}

export function PlannerView({
  plannerBlocks,
  plannerTemplates,
  tasks,
  focusSessions,
  areaSettings,
  countdowns,
  settings,
  onCreateBlock,
  onUpdateBlock,
  onDeleteBlock,
  onApplyBlockBatch,
  onCreateTemplate,
  onUpdateTemplate,
  onDeleteTemplate,
  onStartFocusFromBlock,
}: PlannerViewProps) {
  const isDoodle = useIsDoodleTheme();
  const [now, setNow] = useState(() => new Date());
  const todayKey = useMemo(() => {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, [now]);

  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => getTodayKey());
  const [notice, setNotice] = useState<string | null>(null);
  const [blockModal, setBlockModal] = useState<BlockDraft | null>(null);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [saveTemplateName, setSaveTemplateName] = useState('');
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateName, setEditingTemplateName] = useState('');
  const [editingTemplateBlocks, setEditingTemplateBlocks] = useState<PlannerTemplateBlock[]>([]);
  const [copyDaysModalOpen, setCopyDaysModalOpen] = useState(false);
  const [copyDaysCount, setCopyDaysCount] = useState<number>(5);
  const [copyDaysMode, setCopyDaysMode] = useState<PlannerApplyMode>('replace');
  const [copyYesterdayModalOpen, setCopyYesterdayModalOpen] = useState(false);

  const [dragState, setDragState] = useState<ActiveDragState | null>(null);
  const dragRef = useRef<ActiveDragState | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const gridTrackRef = useRef<HTMLDivElement | null>(null);
  const hasAutoScrolledRef = useRef(false);

  const blockDialogRef = useRef<HTMLDivElement | null>(null);
  const blockTitleInputRef = useRef<HTMLInputElement | null>(null);
  const templatesDialogRef = useRef<HTMLDivElement | null>(null);
  const copyYesterdayDialogRef = useRef<HTMLDivElement | null>(null);
  const copyDaysDialogRef = useRef<HTMLDivElement | null>(null);
  const copyDaysInputRef = useRef<HTMLInputElement | null>(null);

  const blockModalTitleId = useId();
  const templatesModalTitleId = useId();
  const templatesModalDescId = useId();
  const copyYesterdayTitleId = useId();
  const copyYesterdayDescId = useId();
  const copyDaysTitleId = useId();

  useDialogA11y({
    isOpen: Boolean(blockModal),
    containerRef: blockDialogRef,
    initialFocusRef: blockTitleInputRef,
    onClose: () => setBlockModal(null),
  });

  useDialogA11y({
    isOpen: templatesModalOpen,
    containerRef: templatesDialogRef,
    onClose: () => {
      setTemplatesModalOpen(false);
      setEditingTemplateId(null);
    },
  });

  useDialogA11y({
    isOpen: copyYesterdayModalOpen,
    containerRef: copyYesterdayDialogRef,
    onClose: () => setCopyYesterdayModalOpen(false),
  });

  useDialogA11y({
    isOpen: copyDaysModalOpen,
    containerRef: copyDaysDialogRef,
    initialFocusRef: copyDaysInputRef,
    onClose: () => setCopyDaysModalOpen(false),
  });

  // Minute-aligned live clock for the "now" line
  useEffect(() => {
    let intervalId: number | undefined;
    const tick = () => setNow(new Date());
    const msUntilNextMinute = Math.max(250, 60_000 - (Date.now() % 60_000));
    const timeoutId = window.setTimeout(() => {
      tick();
      intervalId = window.setInterval(tick, 60_000);
    }, msUntilNextMinute);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(id);
  }, [notice]);

  const dayWindow = useMemo(
    () => resolvePlannerDayWindow(settings.plannerDayStart, settings.plannerDayEnd),
    [settings.plannerDayStart, settings.plannerDayEnd]
  );

  const dayBlocks = useMemo(
    () =>
      plannerBlocks
        .filter((b) => b.dateKey === selectedDateKey)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [plannerBlocks, selectedDateKey]
  );

  const yesterdayKey = useMemo(() => shiftDateKey(selectedDateKey, -1), [selectedDateKey]);
  const yesterdayBlocks = useMemo(
    () => plannerBlocks.filter((b) => b.dateKey === yesterdayKey),
    [plannerBlocks, yesterdayKey]
  );

  const positionedBlocks = useMemo(() => {
    // Include live drag preview coordinates when dragging/resizing an existing block
    const adjusted = dayBlocks.map((block) => {
      if (
        dragState &&
        dragState.kind !== 'create' &&
        dragState.blockId === block.id &&
        dragState.hasMoved
      ) {
        return {
          ...block,
          startTime: minutesToPlannerTime(dragState.currentStartMin, false),
          endTime: minutesToPlannerTime(dragState.currentEndMin, true),
        };
      }
      return block;
    });
    return computeOverlapLayout(adjusted);
  }, [dayBlocks, dragState]);

  const summary = useMemo(
    () =>
      computeDayPlannerSummary({
        dateKey: selectedDateKey,
        blocks: plannerBlocks,
        focusSessions,
        areaSettings,
        countdowns,
        now,
      }),
    [selectedDateKey, plannerBlocks, focusSessions, areaSettings, countdowns, now]
  );

  const weekStrip = useMemo(
    () => getPlannerWeekStrip(selectedDateKey, plannerBlocks, focusSessions, todayKey),
    [selectedDateKey, plannerBlocks, focusSessions, todayKey]
  );

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const showNowLine =
    selectedDateKey === todayKey &&
    nowMinutes >= dayWindow.startMinutes &&
    nowMinutes <= dayWindow.endMinutes;
  const nowOffsetPx = (nowMinutes - dayWindow.startMinutes) * PX_PER_MINUTE;

  // Scroll timeline to "now" line once on load (or fallback near 08:00/start)
  useEffect(() => {
    if (hasAutoScrolledRef.current) return;
    const container = timelineScrollRef.current;
    if (!container) return;
    hasAutoScrolledRef.current = true;
    const targetMin =
      nowMinutes >= dayWindow.startMinutes && nowMinutes <= dayWindow.endMinutes
        ? nowMinutes
        : Math.min(dayWindow.endMinutes - 60, Math.max(dayWindow.startMinutes, 8 * 60));
    const targetPx = Math.max(0, (targetMin - dayWindow.startMinutes) * PX_PER_MINUTE - 140);
    window.requestAnimationFrame(() => {
      container.scrollTop = targetPx;
    });
  }, [dayWindow.startMinutes, dayWindow.endMinutes, nowMinutes]);

  const taskMap = useMemo(() => {
    const map = new Map<string, TaskItem>();
    for (const t of tasks) map.set(t.id, t);
    return map;
  }, [tasks]);

  const taskSelectOptions = useMemo(() => {
    const active = tasks.filter((t) => !t.completed);
    const done = tasks.filter((t) => t.completed);
    return [
      { value: '', label: 'No linked task' },
      ...active.map((t) => ({
        value: t.id,
        label: t.title,
        description: t.category ? `${t.category}${t.dueDate ? ` · ${t.dueDate}` : ''}` : undefined,
      })),
      ...done.map((t) => ({
        value: t.id,
        label: `${t.title} (Done)`,
      })),
    ];
  }, [tasks]);

  const startTimeOptions = useMemo(
    () =>
      Array.from({ length: 24 * 4 }, (_, idx) => {
        const mins = idx * PLANNER_SNAP_MINUTES;
        const val = minutesToPlannerTime(mins, false);
        return {
          value: val,
          label: formatPlannerTimeLabel(val, settings.timeFormat),
        };
      }),
    [settings.timeFormat]
  );

  const endTimeOptions = useMemo(
    () =>
      Array.from({ length: 24 * 4 }, (_, idx) => {
        const mins = (idx + 1) * PLANNER_SNAP_MINUTES;
        const val = minutesToPlannerTime(mins, true);
        return {
          value: val,
          label: formatPlannerTimeLabel(val, settings.timeFormat),
        };
      }),
    [settings.timeFormat]
  );

  const modalOverlaps = useMemo(() => {
    if (!blockModal) return [];
    return findOverlappingBlocks(
      { startTime: blockModal.startTime, endTime: blockModal.endTime },
      plannerBlocks.filter((b) => b.dateKey === blockModal.dateKey),
      blockModal.editingId ?? undefined
    );
  }, [blockModal, plannerBlocks]);

  const liveDragOverlaps = useMemo(() => {
    if (!dragState || !dragState.hasMoved) return [];
    const startTime = minutesToPlannerTime(dragState.currentStartMin, false);
    const endTime = minutesToPlannerTime(dragState.currentEndMin, true);
    return findOverlappingBlocks(
      { startTime, endTime },
      dayBlocks,
      dragState.blockId
    );
  }, [dragState, dayBlocks]);

  const hourMarks = useMemo(() => {
    const firstHour = Math.ceil(dayWindow.startMinutes / 60);
    const lastHour = Math.floor(dayWindow.endMinutes / 60);
    const marks: Array<{ hour: number; minutes: number; topPx: number; label: string }> = [];
    for (let h = firstHour; h <= lastHour; h += 1) {
      const mins = h * 60;
      const timeStr = minutesToPlannerTime(mins, true);
      marks.push({
        hour: h,
        minutes: mins,
        topPx: (mins - dayWindow.startMinutes) * PX_PER_MINUTE,
        label: formatPlannerTimeLabel(timeStr, settings.timeFormat),
      });
    }
    return marks;
  }, [dayWindow.startMinutes, dayWindow.endMinutes, settings.timeFormat]);

  const quarterLines = useMemo(() => {
    const lines: Array<{ minutes: number; topPx: number; isHour: boolean; isHalf: boolean }> = [];
    const startSnap = Math.ceil(dayWindow.startMinutes / 15) * 15;
    for (let m = startSnap; m <= dayWindow.endMinutes; m += 15) {
      lines.push({
        minutes: m,
        topPx: (m - dayWindow.startMinutes) * PX_PER_MINUTE,
        isHour: m % 60 === 0,
        isHalf: m % 30 === 0 && m % 60 !== 0,
      });
    }
    return lines;
  }, [dayWindow.startMinutes, dayWindow.endMinutes]);

  const openCreateModalAtMinutes = (startMinRaw: number, endMinRaw?: number) => {
    const clampedStart = Math.max(
      dayWindow.startMinutes,
      Math.min(dayWindow.endMinutes - MIN_BLOCK_MINUTES, snapMinutesToGrid(startMinRaw))
    );
    const defaultEnd =
      endMinRaw !== undefined
        ? Math.max(clampedStart + MIN_BLOCK_MINUTES, Math.min(dayWindow.endMinutes, endMinRaw))
        : Math.min(dayWindow.endMinutes, clampedStart + 60);

    setBlockModal({
      editingId: null,
      dateKey: selectedDateKey,
      title: '',
      startTime: minutesToPlannerTime(clampedStart, false),
      endTime: minutesToPlannerTime(defaultEnd, true),
      type: 'Study',
      label: '',
      linkedTaskId: '',
      done: false,
    });
  };

  const openEditModal = (block: PlannerBlock) => {
    setBlockModal({
      editingId: block.id,
      dateKey: block.dateKey,
      title: block.title,
      startTime: block.startTime,
      endTime: block.endTime,
      type: block.type,
      label: block.label ?? '',
      linkedTaskId: block.linkedTaskId ?? '',
      done: block.done,
    });
  };

  // Global pointer move/up handlers while dragging on timeline
  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current || e.pointerId !== current.pointerId) return;

      const deltaPx = e.clientY - current.originClientY;
      const movedEnough = current.hasMoved || Math.abs(deltaPx) >= 6;
      const deltaMinutes = deltaPx / PX_PER_MINUTE;

      let nextStart = current.currentStartMin;
      let nextEnd = current.currentEndMin;

      if (current.kind === 'create') {
        const trackRect = gridTrackRef.current?.getBoundingClientRect();
        if (trackRect) {
          const offsetPx = Math.max(0, Math.min(trackRect.height, e.clientY - trackRect.top));
          const pointerMin = snapMinutesToGrid(
            dayWindow.startMinutes + offsetPx / PX_PER_MINUTE,
            dayWindow.startMinutes,
            dayWindow.endMinutes
          );
          if (pointerMin >= current.anchorMin) {
            nextStart = current.anchorMin;
            nextEnd = Math.max(current.anchorMin + MIN_BLOCK_MINUTES, pointerMin);
          } else {
            nextStart = pointerMin;
            nextEnd = Math.max(pointerMin + MIN_BLOCK_MINUTES, current.anchorMin);
          }
          nextStart = Math.max(
            dayWindow.startMinutes,
            Math.min(dayWindow.endMinutes - MIN_BLOCK_MINUTES, nextStart)
          );
          nextEnd = Math.min(dayWindow.endMinutes, Math.max(nextStart + MIN_BLOCK_MINUTES, nextEnd));
        }
      } else if (current.kind === 'move') {
        const duration = current.initialEndMin - current.initialStartMin;
        const snappedStart = snapMinutesToGrid(
          current.initialStartMin + deltaMinutes,
          dayWindow.startMinutes,
          dayWindow.endMinutes - duration
        );
        nextStart = snappedStart;
        nextEnd = snappedStart + duration;
      } else if (current.kind === 'resize-start') {
        nextStart = snapMinutesToGrid(
          current.initialStartMin + deltaMinutes,
          dayWindow.startMinutes,
          current.initialEndMin - MIN_BLOCK_MINUTES
        );
        nextEnd = current.initialEndMin;
      } else if (current.kind === 'resize-end') {
        nextStart = current.initialStartMin;
        nextEnd = snapMinutesToGrid(
          current.initialEndMin + deltaMinutes,
          current.initialStartMin + MIN_BLOCK_MINUTES,
          dayWindow.endMinutes
        );
      }

      const updated: ActiveDragState = {
        ...current,
        currentStartMin: nextStart,
        currentEndMin: nextEnd,
        hasMoved: movedEnough,
      };
      dragRef.current = updated;
      setDragState(updated);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current || e.pointerId !== current.pointerId) return;

      dragRef.current = null;
      setDragState(null);

      if (current.kind === 'create') {
        if (current.hasMoved) {
          openCreateModalAtMinutes(current.currentStartMin, current.currentEndMin);
        } else {
          openCreateModalAtMinutes(current.anchorMin);
        }
        return;
      }

      const targetBlock = dayBlocks.find((b) => b.id === current.blockId);
      if (!targetBlock) return;

      if (!current.hasMoved && current.kind === 'move') {
        openEditModal(targetBlock);
        return;
      }

      const nextStartTime = minutesToPlannerTime(current.currentStartMin, false);
      const nextEndTime = minutesToPlannerTime(current.currentEndMin, true);
      if (nextStartTime === targetBlock.startTime && nextEndTime === targetBlock.endTime) {
        return;
      }

      onUpdateBlock(targetBlock.id, {
        startTime: nextStartTime,
        endTime: nextEndTime,
      });

      const overlaps = findOverlappingBlocks(
        { startTime: nextStartTime, endTime: nextEndTime },
        dayBlocks,
        targetBlock.id
      );
      if (overlaps.length > 0) {
        setNotice(
          `Moved "${targetBlock.title}", overlapping with ${overlaps.map((o) => `"${o.title}"`).join(', ')}.`
        );
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [dragState !== null, dayBlocks, dayWindow.startMinutes, dayWindow.endMinutes]);

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (e.target !== e.currentTarget) return;
    const rect = gridTrackRef.current?.getBoundingClientRect();
    if (!rect) return;
    const offsetPx = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    const anchorMin = snapMinutesToGrid(
      dayWindow.startMinutes + offsetPx / PX_PER_MINUTE,
      dayWindow.startMinutes,
      dayWindow.endMinutes - MIN_BLOCK_MINUTES
    );
    const initial: ActiveDragState = {
      kind: 'create',
      pointerId: e.pointerId,
      originClientY: e.clientY,
      anchorMin,
      initialStartMin: anchorMin,
      initialEndMin: Math.min(dayWindow.endMinutes, anchorMin + MIN_BLOCK_MINUTES),
      currentStartMin: anchorMin,
      currentEndMin: Math.min(dayWindow.endMinutes, anchorMin + MIN_BLOCK_MINUTES),
      hasMoved: false,
    };
    dragRef.current = initial;
    setDragState(initial);
  };

  const startBlockDrag = (
    e: React.PointerEvent,
    block: PlannerBlock,
    kind: 'move' | 'resize-start' | 'resize-end'
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const startMin = plannerTimeToMinutes(block.startTime, false);
    const endMin = plannerTimeToMinutes(block.endTime, true);
    if (startMin === null || endMin === null) return;
    const initial: ActiveDragState = {
      kind,
      blockId: block.id,
      pointerId: e.pointerId,
      originClientY: e.clientY,
      anchorMin: startMin,
      initialStartMin: startMin,
      initialEndMin: endMin,
      currentStartMin: startMin,
      currentEndMin: endMin,
      hasMoved: false,
    };
    dragRef.current = initial;
    setDragState(initial);
  };

  const handleSaveBlockModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockModal) return;
    const cleanTitle = blockModal.title.trim().slice(0, 200);
    if (!cleanTitle) return;

    const startMin = plannerTimeToMinutes(blockModal.startTime, false);
    const endMin = plannerTimeToMinutes(blockModal.endTime, true);
    if (startMin === null || endMin === null || endMin <= startMin) return;

    const payload = {
      dateKey: blockModal.dateKey,
      title: cleanTitle,
      startTime: blockModal.startTime,
      endTime: blockModal.endTime,
      type: blockModal.type,
      label: blockModal.label.trim() ? blockModal.label.trim().slice(0, 80) : undefined,
      linkedTaskId: blockModal.linkedTaskId.trim() ? blockModal.linkedTaskId.trim() : undefined,
      done: blockModal.done,
    };

    if (blockModal.editingId) {
      onUpdateBlock(blockModal.editingId, payload);
      setNotice(
        modalOverlaps.length > 0
          ? `Saved "${cleanTitle}" with an overlap warning.`
          : `Updated "${cleanTitle}".`
      );
    } else {
      onCreateBlock(payload);
      setNotice(
        modalOverlaps.length > 0
          ? `Added "${cleanTitle}" (overlaps ${modalOverlaps.length} block${modalOverlaps.length > 1 ? 's' : ''}).`
          : `Added "${cleanTitle}".`
      );
    }
    setBlockModal(null);
  };

  const applyResultToStore = async (result: ApplyTemplateResult, successMessage: string) => {
    if (result.removedIds.length === 0 && result.addedBlocks.length === 0) {
      setNotice('No valid blocks to apply.');
      return;
    }
    await onApplyBlockBatch(result.removedIds, result.addedBlocks);
    if (result.overlapCount > 0) {
      setNotice(`${successMessage} Warning: ${result.overlapCount} overlapping blocks detected.`);
    } else {
      setNotice(successMessage);
    }
  };

  const handleSaveCurrentDayAsTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = saveTemplateName.trim().slice(0, 120);
    if (!cleanName || dayBlocks.length === 0) return;
    const tplBlocks = createTemplateBlocksFromDay(dayBlocks);
    onCreateTemplate(cleanName, tplBlocks);
    setSaveTemplateName('');
    setNotice(`Saved template "${cleanName}" (${tplBlocks.length} blocks).`);
  };

  const handleApplyTemplate = async (template: PlannerTemplate, mode: PlannerApplyMode) => {
    const res = applyTemplateToDayBlocks(
      plannerBlocks,
      template,
      selectedDateKey,
      mode,
      () => makeClientId('pblock')
    );
    await applyResultToStore(
      res,
      `Applied "${template.name}" (${mode === 'replace' ? 'replaced day' : 'merged into day'}).`
    );
    setTemplatesModalOpen(false);
  };

  const handleCopyYesterdayClick = () => {
    if (yesterdayBlocks.length === 0) {
      setNotice('Yesterday has no planner blocks to copy.');
      return;
    }
    if (dayBlocks.length === 0) {
      const res = buildCopiedDayBlocks(
        plannerBlocks,
        yesterdayKey,
        [selectedDateKey],
        'merge',
        () => makeClientId('pblock')
      );
      void applyResultToStore(res, `Copied ${res.addedBlocks.length} blocks from yesterday.`);
      return;
    }
    setCopyYesterdayModalOpen(true);
  };

  const handleCopyNextDaysSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dayBlocks.length === 0) return;
    const safeCount = Math.max(1, Math.min(14, Math.round(copyDaysCount)));
    const targets = Array.from({ length: safeCount }, (_, i) =>
      shiftDateKey(selectedDateKey, i + 1)
    );
    const res = buildCopiedDayBlocks(
      plannerBlocks,
      selectedDateKey,
      targets,
      copyDaysMode,
      () => makeClientId('pblock')
    );
    await applyResultToStore(
      res,
      `Copied ${dayBlocks.length} blocks to the next ${safeCount} day${safeCount > 1 ? 's' : ''}.`
    );
    setCopyDaysModalOpen(false);
  };

  const beginEditTemplate = (tpl: PlannerTemplate) => {
    setEditingTemplateId(tpl.id);
    setEditingTemplateName(tpl.name);
    setEditingTemplateBlocks(tpl.blocks.map((b) => ({ ...b })));
  };

  const saveEditedTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTemplateId) return;
    const cleanName = editingTemplateName.trim().slice(0, 120);
    if (!cleanName) return;
    const validBlocks = editingTemplateBlocks.filter((b) => {
      const s = plannerTimeToMinutes(b.startTime, false);
      const end = plannerTimeToMinutes(b.endTime, true);
      return b.title.trim().length > 0 && s !== null && end !== null && end > s;
    });
    onUpdateTemplate(editingTemplateId, {
      name: cleanName,
      blocks: validBlocks.map((b) => ({
        ...b,
        title: b.title.trim().slice(0, 200),
        ...(b.label && b.label.trim() ? { label: b.label.trim().slice(0, 80) } : { label: undefined }),
      })),
    });
    setEditingTemplateId(null);
    setNotice(`Updated template "${cleanName}".`);
  };

  const timelineHeightPx = Math.max(120, dayWindow.totalMinutes * PX_PER_MINUTE);
  const currentModalStartMin = blockModal ? plannerTimeToMinutes(blockModal.startTime, false) ?? 0 : 0;
  const modalEndOptions = useMemo(() => {
    if (!blockModal) return endTimeOptions;
    return endTimeOptions.map((opt) => {
      const m = plannerTimeToMinutes(opt.value, true) ?? 0;
      return { ...opt, disabled: m <= currentModalStartMin };
    });
  }, [blockModal, endTimeOptions, currentModalStartMin]);

  const overlapClustersSummary = useMemo(() => {
    const items = positionedBlocks.filter((p) => p.hasOverlap);
    return items.length;
  }, [positionedBlocks]);

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="editorial-rise editorial-rise-1 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="min-w-0">
            <span className="editorial-kicker">
              <span className="editorial-marker" aria-hidden="true">02</span>
              <span className="editorial-kicker-text">Time Blocks</span>
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Planner
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {formatReadableDateHeading(selectedDateKey, todayKey)} · Click or drag on the 15-minute timeline
            </p>
          </div>
          {isDoodle && <DoodleHeaderScene tab={DashboardView.Planner} />}
        </div>

        {/* Date Controls & Quick Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121927] p-0.5">
            <button
              type="button"
              onClick={() => setSelectedDateKey((prev) => shiftDateKey(prev, -1))}
              aria-label="Previous day"
              title="Previous day"
              className="p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <div className="w-44 px-1">
              <DatePickerField
                value={selectedDateKey}
                onChange={(val) => {
                  if (val) setSelectedDateKey(val);
                }}
                ariaLabel="Select planner date"
              />
            </div>
            <button
              type="button"
              onClick={() => setSelectedDateKey((prev) => shiftDateKey(prev, 1))}
              aria-label="Next day"
              title="Next day"
              className="p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {selectedDateKey !== todayKey && (
            <button
              type="button"
              onClick={() => setSelectedDateKey(todayKey)}
              className="cadence-control px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121927] hover:border-blue-500 transition-colors"
            >
              Today
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const defaultStart =
                selectedDateKey === todayKey &&
                nowMinutes >= dayWindow.startMinutes &&
                nowMinutes < dayWindow.endMinutes - 30
                  ? snapMinutesToGrid(nowMinutes, dayWindow.startMinutes, dayWindow.endMinutes - 15)
                  : Math.min(dayWindow.endMinutes - 60, Math.max(dayWindow.startMinutes, 9 * 60));
              openCreateModalAtMinutes(defaultStart);
            }}
            className="cadence-primary-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New block</span>
          </button>
        </div>
      </div>

      {/* Notice toast */}
      {notice && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-lg border border-blue-200 dark:border-blue-800/60 bg-blue-50/80 dark:bg-blue-950/40 text-xs font-medium text-blue-900 dark:text-blue-200 flex items-center justify-between gap-3"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="text-blue-700 dark:text-blue-300 hover:opacity-80"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Day Summary Bar */}
      <section
        aria-label="Day study summary"
        className="editorial-rise editorial-rise-2 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-4"
      >
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 items-center">
          <div className="editorial-subtle-box rounded-lg border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/60 dark:bg-[#0B0F17]/50">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Study Planned vs Done
            </p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              <span style={{ color: 'var(--cadence-area-study)' }}>
                {formatPlannerHours(summary.focusStudyMinutes)}
              </span>{' '}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                / {formatPlannerHours(summary.plannedStudyMinutes)} planned
              </span>
            </p>
          </div>

          <div className="editorial-subtle-box rounded-lg border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/60 dark:bg-[#0B0F17]/50">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Blocks Done
            </p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {summary.doneBlocks}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                {' '}
                / {summary.totalBlocks}
              </span>
            </p>
          </div>

          <div className="editorial-subtle-box rounded-lg border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/60 dark:bg-[#0B0F17]/50">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Weekly Study Goal
            </p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {summary.weeklyStudyGoalHours}h{' '}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                · {summary.weeklyRemainingHours}h left
              </span>
            </p>
          </div>

          <div className="editorial-subtle-box rounded-lg border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 bg-slate-50/60 dark:bg-[#0B0F17]/50 col-span-2 lg:col-span-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Pinned Countdown
            </p>
            {summary.pinnedCountdown ? (
              <div className="mt-1 flex items-center gap-1.5 min-w-0">
                <CountdownIcon
                  icon={summary.pinnedCountdown.item.icon}
                  className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                />
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {summary.pinnedCountdown.item.title}
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-300 shrink-0 ml-auto">
                  {summary.pinnedCountdown.meta.shortBadge}
                </span>
              </div>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                No pinned countdown
              </p>
            )}
          </div>

          {/* Template & Copy Action Cluster */}
          <div className="col-span-2 lg:col-span-1 flex flex-wrap lg:justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setTemplatesModalOpen(true)}
              className="cadence-control inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 transition-colors"
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Templates</span>
            </button>
            <button
              type="button"
              onClick={handleCopyYesterdayClick}
              disabled={yesterdayBlocks.length === 0}
              title={
                yesterdayBlocks.length === 0
                  ? 'No blocks yesterday to copy'
                  : `Copy ${yesterdayBlocks.length} blocks from yesterday`
              }
              className="cadence-control inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy yesterday</span>
            </button>
            <button
              type="button"
              onClick={() => setCopyDaysModalOpen(true)}
              disabled={dayBlocks.length === 0}
              title={
                dayBlocks.length === 0
                  ? 'Add at least one block before copying'
                  : 'Copy this day to the next N days'
              }
              className="cadence-control inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy next days</span>
            </button>
          </div>
        </div>
      </section>

      {/* Compact 7-day Week Strip */}
      <section
        aria-label="Week planned study strip"
        className="editorial-rise editorial-rise-2 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-3"
      >
        <div className="grid grid-cols-7 gap-2">
          {weekStrip.days.map((day) => {
            const pct =
              day.plannedStudyMinutes > 0
                ? Math.max(14, Math.min(100, Math.round((day.plannedStudyMinutes / weekStrip.maxPlannedStudyMinutes) * 100)))
                : 0;
            return (
              <button
                key={day.dateKey}
                type="button"
                onClick={() => setSelectedDateKey(day.dateKey)}
                aria-pressed={day.isSelected}
                aria-label={`${day.shortDay} ${day.dayNumber}: ${formatPlannerHours(day.plannedStudyMinutes)} study planned`}
                className={`flex flex-col items-stretch gap-1.5 px-2.5 py-2 rounded-lg border text-left transition-colors ${
                  day.isSelected
                    ? 'border-blue-600 dark:border-blue-400 bg-blue-50/70 dark:bg-blue-950/40'
                    : day.isToday
                      ? 'border-blue-300/80 dark:border-blue-700/60 bg-slate-50/60 dark:bg-slate-900/50 hover:border-blue-400'
                      : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {day.shortDay}
                  </span>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      day.isSelected || day.isToday
                        ? 'text-blue-700 dark:text-blue-300'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {day.dayNumber}
                  </span>
                </div>

                <div className="h-5 flex items-end">
                  <div className="w-full h-full rounded bg-slate-100 dark:bg-slate-800/80 flex items-end overflow-hidden">
                    {pct > 0 && (
                      <div
                        className="w-full rounded-t transition-all"
                        style={{
                          height: `${pct}%`,
                          backgroundColor: 'var(--cadence-area-study)',
                        }}
                      />
                    )}
                  </div>
                </div>

                <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400 truncate">
                  {day.plannedStudyMinutes > 0
                    ? formatPlannerHours(day.plannedStudyMinutes)
                    : '—'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Overlap Warning Banner */}
      {(overlapClustersSummary > 0 || liveDragOverlaps.length > 0) && (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
          <span>
            {liveDragOverlaps.length > 0
              ? `Overlap detected with ${liveDragOverlaps.map((o) => `"${o.title}" (${o.startTime}–${o.endTime})`).join(', ')}.`
              : `${overlapClustersSummary} blocks overlap on this day. Side-by-side blocks are highlighted so you can adjust them.`}
          </span>
        </div>
      )}

      {/* Main Timeline Card */}
      <section
        aria-label="Day planner timeline"
        className="editorial-rise editorial-rise-3 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              {formatPlannerTimeLabel(dayWindow.startTime, settings.timeFormat)} –{' '}
              {formatPlannerTimeLabel(dayWindow.endTime, settings.timeFormat)}
            </span>
            <span className="hidden sm:inline">·</span>
            <span>Drag empty slots to create · Drag blocks to move or resize</span>
          </div>

          {/* Type Legend */}
          <div className="flex flex-wrap items-center gap-2.5">
            {PLANNER_BLOCK_TYPES.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: PLANNER_TYPE_META[t].colorVar }}
                />
                <span>{t}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="relative">
          {/* Empty-state overlay banner when no blocks exist for this day */}
          {dayBlocks.length === 0 && !dragState && (
            <div className="px-6 py-8 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-[#0B0F17]/40 flex flex-col sm:flex-row items-center justify-center gap-6">
              <div className="shrink-0">
                {isDoodle ? (
                  <DoodleEmptyScene kind="planner" />
                ) : (
                  <EmptyStateLineIcon kind="planner" />
                )}
              </div>
              <div className="text-center sm:text-left max-w-sm space-y-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Nothing planned for this day yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Click or drag anywhere on the timeline below to block out Study, Breaks, Meals, or Walks—or apply a saved routine template.
                </p>
                <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      openCreateModalAtMinutes(
                        Math.min(dayWindow.endMinutes - 60, Math.max(dayWindow.startMinutes, 9 * 60))
                      )
                    }
                    className="cadence-primary-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add first block</span>
                  </button>
                  {plannerTemplates.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTemplatesModalOpen(true)}
                      className="cadence-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 transition-colors"
                    >
                      <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Apply template</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Scrollable vertical timeline */}
          <div
            ref={timelineScrollRef}
            className="relative max-h-[640px] overflow-y-auto select-none"
          >
            <div
              className="relative flex min-w-0"
              style={{ height: `${timelineHeightPx}px` }}
            >
              {/* Hour gutter */}
              <div className="w-16 sm:w-20 shrink-0 border-r border-slate-200 dark:border-slate-800 relative bg-slate-50/40 dark:bg-[#0B0F17]/30">
                {hourMarks.map((mark) => (
                  <div
                    key={mark.hour}
                    className="absolute left-0 right-1.5 -translate-y-1/2 text-right font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500 pointer-events-none"
                    style={{ top: `${mark.topPx}px` }}
                  >
                    {mark.label}
                  </div>
                ))}
              </div>

              {/* Interactive Day Grid Track */}
              <div
                ref={gridTrackRef}
                onPointerDown={handleTrackPointerDown}
                role="region"
                aria-label="Timeline slots"
                className="relative flex-1 min-w-0 cursor-crosshair"
              >
                {/* 15-minute & hour grid lines */}
                {quarterLines.map((line) => (
                  <div
                    key={line.minutes}
                    className={`absolute left-0 right-0 pointer-events-none ${
                      line.isHour
                        ? 'border-t border-slate-200/90 dark:border-slate-800'
                        : line.isHalf
                          ? 'border-t border-dashed border-slate-200/55 dark:border-slate-800/60'
                          : 'border-t border-dotted border-slate-200/35 dark:border-slate-800/35'
                    }`}
                    style={{ top: `${line.topPx}px` }}
                  />
                ))}

                {/* Current time "now" line */}
                {showNowLine && (
                  <div
                    aria-hidden="true"
                    className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                    style={{ top: `${nowOffsetPx}px` }}
                  >
                    <span className="w-2.5 h-2.5 -ml-1.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#121927]" />
                    <div className="flex-1 h-[1.5px] bg-rose-500" />
                    <span className="mr-2 px-1.5 py-0.5 rounded bg-rose-500 text-white font-mono text-[10px] font-semibold tabular-nums">
                      {formatPlannerTimeLabel(
                        minutesToPlannerTime(nowMinutes, false),
                        settings.timeFormat
                      )}
                    </span>
                  </div>
                )}

                {/* Drag-to-create Ghost Selection */}
                {dragState && dragState.kind === 'create' && dragState.hasMoved && (
                  <div
                    className="absolute left-2 right-2 z-30 rounded-lg border-2 border-dashed border-blue-500 bg-blue-500/15 px-3 py-1.5 pointer-events-none"
                    style={{
                      top: `${(dragState.currentStartMin - dayWindow.startMinutes) * PX_PER_MINUTE}px`,
                      height: `${Math.max(
                        16,
                        (dragState.currentEndMin - dragState.currentStartMin) * PX_PER_MINUTE
                      )}px`,
                    }}
                  >
                    <span className="font-mono text-xs font-semibold tabular-nums text-blue-700 dark:text-blue-200">
                      {formatPlannerTimeLabel(
                        minutesToPlannerTime(dragState.currentStartMin, false),
                        settings.timeFormat
                      )}{' '}
                      –{' '}
                      {formatPlannerTimeLabel(
                        minutesToPlannerTime(dragState.currentEndMin, true),
                        settings.timeFormat
                      )}{' '}
                      ({formatPlannerDuration(dragState.currentEndMin - dragState.currentStartMin)})
                    </span>
                  </div>
                )}

                {/* Rendered Planner Blocks */}
                {positionedBlocks.map((entry) => {
                  const { block, startMinutes, endMinutes, lane, laneCount, hasOverlap } = entry;
                  const visibleStart = Math.max(dayWindow.startMinutes, startMinutes);
                  const visibleEnd = Math.min(dayWindow.endMinutes, endMinutes);
                  if (visibleEnd <= visibleStart) return null;

                  const topPx = (visibleStart - dayWindow.startMinutes) * PX_PER_MINUTE;
                  const heightPx = Math.max(22, (visibleEnd - visibleStart) * PX_PER_MINUTE);
                  const isCompact = heightPx < 48;
                  const isMedium = heightPx >= 48 && heightPx < 74;
                  const accentVar = PLANNER_TYPE_META[block.type]?.colorVar ?? 'var(--cadence-area-muted)';
                  const linkedTask = block.linkedTaskId ? taskMap.get(block.linkedTaskId) : undefined;
                  const isDraggingThis = dragState?.blockId === block.id && dragState.hasMoved;

                  const widthPct = 100 / laneCount;
                  const leftPct = lane * widthPct;

                  return (
                    <div
                      key={block.id}
                      onPointerDown={(e) => startBlockDrag(e, block, 'move')}
                      style={{
                        top: `${topPx}px`,
                        height: `${heightPx}px`,
                        left: `calc(${leftPct}% + 6px)`,
                        width: `calc(${widthPct}% - 12px)`,
                        borderLeftColor: accentVar,
                        backgroundColor: block.done
                          ? 'color-mix(in srgb, var(--cadence-bg-card) 88%, var(--cadence-area-muted) 12%)'
                          : `color-mix(in srgb, var(--cadence-bg-card) 84%, ${accentVar} 16%)`,
                      }}
                      className={`group absolute z-10 rounded-lg border border-l-4 px-2.5 py-1 flex flex-col justify-between overflow-hidden cursor-grab active:cursor-grabbing transition-shadow ${
                        hasOverlap
                          ? 'border-amber-400 dark:border-amber-500 ring-1 ring-amber-400/50'
                          : 'border-slate-200/90 dark:border-slate-700/80'
                      } ${block.done ? 'opacity-60' : 'shadow-xs hover:shadow-md'} ${
                        isDraggingThis ? 'z-30 shadow-lg ring-2 ring-blue-500/60' : ''
                      }`}
                    >
                      {/* Top Resize Handle */}
                      <div
                        onPointerDown={(e) => startBlockDrag(e, block, 'resize-start')}
                        title="Drag top edge to resize start time"
                        className="absolute top-0 left-0 right-0 h-2 cursor-ns-resize z-20"
                      />

                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="flex items-start gap-1.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateBlock(block.id, { done: !block.done });
                            }}
                            aria-label={block.done ? `Mark "${block.title}" not done` : `Mark "${block.title}" done`}
                            aria-pressed={block.done}
                            className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                              block.done
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-400/70 dark:border-slate-500 bg-white/80 dark:bg-slate-900/80 hover:border-blue-500'
                            }`}
                          >
                            {block.done && <Check className="w-2.5 h-2.5" aria-hidden="true" />}
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`text-xs font-semibold truncate ${
                                  block.done
                                    ? 'line-through text-slate-500 dark:text-slate-400'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {block.title}
                              </span>
                              {isCompact && (
                                <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                  {formatPlannerTimeLabel(block.startTime, settings.timeFormat)}–
                                  {formatPlannerTimeLabel(block.endTime, settings.timeFormat)}
                                </span>
                              )}
                            </div>

                            {!isCompact && (
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                                <span className="font-mono tabular-nums">
                                  {formatPlannerTimeLabel(block.startTime, settings.timeFormat)} –{' '}
                                  {formatPlannerTimeLabel(block.endTime, settings.timeFormat)}
                                </span>
                                <span className="font-medium" style={{ color: accentVar }}>
                                  {block.type}
                                </span>
                                {block.label && (
                                  <span className="truncate max-w-[140px] text-slate-500 dark:text-slate-400">
                                    · {block.label}
                                  </span>
                                )}
                                {linkedTask && !isMedium && (
                                  <span className="inline-flex items-center gap-0.5 text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                                    <Link2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    <span className="truncate">{linkedTask.title}</span>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {hasOverlap && (
                            <span
                              title="Overlaps another block"
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 text-[10px] font-semibold"
                            >
                              <AlertTriangle className="w-2.5 h-2.5" aria-hidden="true" />
                              {!isCompact && <span>Overlap</span>}
                            </span>
                          )}

                          {block.type === 'Study' && !block.done && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onStartFocusFromBlock(block);
                              }}
                              title={`Start focus timer for "${block.title}"`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                            >
                              <Play className="w-2.5 h-2.5" aria-hidden="true" />
                              <span>{isCompact ? 'Focus' : 'Start focus'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Bottom Resize Handle */}
                      <div
                        onPointerDown={(e) => startBlockDrag(e, block, 'resize-end')}
                        title="Drag bottom edge to resize end time"
                        className="absolute bottom-0 left-0 right-0 h-2 cursor-ns-resize z-20"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Block Create / Edit Modal */}
      {blockModal && (
        <div
          ref={blockDialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={blockModalTitleId}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2
                id={blockModalTitleId}
                className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {blockModal.editingId ? 'Edit Block' : 'New Planner Block'}
              </h2>
              <button
                type="button"
                onClick={() => setBlockModal(null)}
                aria-label="Close block editor"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveBlockModal} className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="planner-block-title"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Title
                </label>
                <input
                  ref={blockTitleInputRef}
                  id="planner-block-title"
                  type="text"
                  required
                  maxLength={200}
                  autoFocus
                  value={blockModal.title}
                  onChange={(e) =>
                    setBlockModal((prev) => (prev ? { ...prev, title: e.target.value } : null))
                  }
                  placeholder="e.g. Organic Chemistry Ch. 4"
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="planner-block-start"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Start
                  </label>
                  <CustomSelect
                    id="planner-block-start"
                    ariaLabel="Block start time"
                    value={blockModal.startTime}
                    onChange={(val) => {
                      const nextStart = plannerTimeToMinutes(val, false) ?? 0;
                      const prevEnd = plannerTimeToMinutes(blockModal.endTime, true) ?? 0;
                      const nextEnd =
                        prevEnd > nextStart
                          ? blockModal.endTime
                          : minutesToPlannerTime(Math.min(24 * 60, nextStart + 30), true);
                      setBlockModal((prev) =>
                        prev ? { ...prev, startTime: val, endTime: nextEnd } : null
                      );
                    }}
                    size="sm"
                    className="w-full"
                    options={startTimeOptions}
                  />
                </div>

                <div>
                  <label
                    htmlFor="planner-block-end"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    End
                  </label>
                  <CustomSelect
                    id="planner-block-end"
                    ariaLabel="Block end time"
                    value={blockModal.endTime}
                    onChange={(val) =>
                      setBlockModal((prev) => (prev ? { ...prev, endTime: val } : null))
                    }
                    size="sm"
                    className="w-full"
                    options={modalEndOptions}
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Type
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {PLANNER_BLOCK_TYPES.map((t) => {
                    const active = blockModal.type === t;
                    const colorVar = PLANNER_TYPE_META[t].colorVar;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() =>
                          setBlockModal((prev) => (prev ? { ...prev, type: t } : null))
                        }
                        aria-pressed={active}
                        style={
                          active
                            ? {
                                borderColor: colorVar,
                                backgroundColor: `color-mix(in srgb, var(--cadence-bg-card) 82%, ${colorVar} 18%)`,
                              }
                            : undefined
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                          active
                            ? 'text-slate-900 dark:text-slate-100'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: colorVar }}
                        />
                        <span className="truncate">{t}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="planner-block-label"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Optional Label
                  </label>
                  <input
                    id="planner-block-label"
                    type="text"
                    maxLength={80}
                    value={blockModal.label}
                    onChange={(e) =>
                      setBlockModal((prev) => (prev ? { ...prev, label: e.target.value } : null))
                    }
                    placeholder="e.g. Physics, Deep Work"
                    className="cadence-input w-full px-3 py-1.5 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="planner-block-task"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Link Task (Optional)
                  </label>
                  <CustomSelect
                    id="planner-block-task"
                    ariaLabel="Link existing task"
                    value={blockModal.linkedTaskId}
                    onChange={(val) =>
                      setBlockModal((prev) => (prev ? { ...prev, linkedTaskId: val } : null))
                    }
                    size="sm"
                    className="w-full"
                    options={taskSelectOptions}
                  />
                </div>
              </div>

              {/* Overlap warning inside editor */}
              {modalOverlaps.length > 0 && (
                <div
                  role="alert"
                  className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">This time overlaps existing blocks:</p>
                    <ul className="mt-0.5 space-y-0.5">
                      {modalOverlaps.map((o) => (
                        <li key={o.id} className="font-mono text-[11px] tabular-nums">
                          · {o.title} ({formatPlannerTimeLabel(o.startTime, settings.timeFormat)}–
                          {formatPlannerTimeLabel(o.endTime, settings.timeFormat)})
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Done + Start Focus row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={blockModal.done}
                    onChange={(e) =>
                      setBlockModal((prev) => (prev ? { ...prev, done: e.target.checked } : null))
                    }
                    className="rounded border-slate-300 accent-emerald-600"
                  />
                  <span>Mark block done</span>
                </label>

                {blockModal.editingId && blockModal.type === 'Study' && (
                  <button
                    type="button"
                    onClick={() => {
                      const found = plannerBlocks.find((b) => b.id === blockModal.editingId);
                      if (found) {
                        setBlockModal(null);
                        onStartFocusFromBlock({
                          ...found,
                          title: blockModal.title.trim() || found.title,
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                  >
                    <Play className="w-3 h-3" aria-hidden="true" />
                    <span>Start focus</span>
                  </button>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                {blockModal.editingId ? (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteBlock(blockModal.editingId!);
                      setNotice(`Deleted "${blockModal.title || 'block'}".`);
                      setBlockModal(null);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBlockModal(null)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="cadence-primary-btn px-4 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                  >
                    {blockModal.editingId ? 'Save changes' : 'Create block'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Templates Modal */}
      {templatesModalOpen && (
        <div
          ref={templatesDialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={templatesModalTitleId}
          aria-describedby={templatesModalDescId}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div>
                <h2
                  id={templatesModalTitleId}
                  className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Day Templates
                </h2>
                <p
                  id={templatesModalDescId}
                  className="text-xs text-slate-500 dark:text-slate-400"
                >
                  Save routines from any day and apply them by replacing or merging
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTemplatesModalOpen(false);
                  setEditingTemplateId(null);
                }}
                aria-label="Close templates modal"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Save current day as template */}
              <form
                onSubmit={handleSaveCurrentDayAsTemplate}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17]/50 space-y-2.5"
              >
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Save {selectedDateKey === todayKey ? 'today' : selectedDateKey} as a template ({dayBlocks.length} blocks)
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    value={saveTemplateName}
                    onChange={(e) => setSaveTemplateName(e.target.value)}
                    placeholder="Template name (e.g. Weekday routine)"
                    className="cadence-input flex-1 px-3 py-1.5 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={!saveTemplateName.trim() || dayBlocks.length === 0}
                    className="cadence-primary-btn inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save template</span>
                  </button>
                </div>
              </form>

              {/* Saved Templates List */}
              {plannerTemplates.length === 0 ? (
                <p className="text-xs text-center text-slate-500 dark:text-slate-400 py-6">
                  No saved templates yet. Add blocks to a day and save it above.
                </p>
              ) : (
                <div className="space-y-3">
                  {plannerTemplates.map((tpl) => {
                    const isEditing = editingTemplateId === tpl.id;
                    const totalStudyMin = tpl.blocks.reduce((sum, b) => {
                      if (b.type !== 'Study') return sum;
                      const s = plannerTimeToMinutes(b.startTime, false);
                      const e = plannerTimeToMinutes(b.endTime, true);
                      return s !== null && e !== null && e > s ? sum + (e - s) : sum;
                    }, 0);

                    if (isEditing) {
                      return (
                        <form
                          key={tpl.id}
                          onSubmit={saveEditedTemplate}
                          className="p-4 rounded-xl border border-blue-300 dark:border-blue-700 bg-blue-50/30 dark:bg-blue-950/20 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <input
                              type="text"
                              required
                              maxLength={120}
                              value={editingTemplateName}
                              onChange={(e) => setEditingTemplateName(e.target.value)}
                              className="cadence-input flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-900 dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setEditingTemplateBlocks((prev) => [
                                  ...prev,
                                  {
                                    title: 'New Block',
                                    startTime: '09:00',
                                    endTime: '10:00',
                                    type: 'Study',
                                  },
                                ])
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                            >
                              + Block
                            </button>
                          </div>

                          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                            {editingTemplateBlocks.map((tb, idx) => (
                              <div
                                key={idx}
                                className="grid grid-cols-12 gap-1.5 items-center bg-white dark:bg-[#121927] p-2 rounded-lg border border-slate-200 dark:border-slate-800"
                              >
                                <input
                                  type="text"
                                  maxLength={200}
                                  value={tb.title}
                                  onChange={(e) =>
                                    setEditingTemplateBlocks((prev) =>
                                      prev.map((item, i) =>
                                        i === idx ? { ...item, title: e.target.value } : item
                                      )
                                    )
                                  }
                                  className="cadence-input col-span-4 px-2 py-1 rounded text-xs text-slate-900 dark:text-slate-100"
                                  placeholder="Title"
                                />
                                <input
                                  type="text"
                                  maxLength={5}
                                  value={tb.startTime}
                                  onChange={(e) =>
                                    setEditingTemplateBlocks((prev) =>
                                      prev.map((item, i) =>
                                        i === idx ? { ...item, startTime: e.target.value } : item
                                      )
                                    )
                                  }
                                  className="cadence-input col-span-2 px-2 py-1 rounded font-mono text-xs text-slate-900 dark:text-slate-100"
                                  placeholder="09:00"
                                />
                                <input
                                  type="text"
                                  maxLength={5}
                                  value={tb.endTime}
                                  onChange={(e) =>
                                    setEditingTemplateBlocks((prev) =>
                                      prev.map((item, i) =>
                                        i === idx ? { ...item, endTime: e.target.value } : item
                                      )
                                    )
                                  }
                                  className="cadence-input col-span-2 px-2 py-1 rounded font-mono text-xs text-slate-900 dark:text-slate-100"
                                  placeholder="10:00"
                                />
                                <select
                                  value={tb.type}
                                  onChange={(e) =>
                                    setEditingTemplateBlocks((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, type: e.target.value as PlannerBlockType }
                                          : item
                                      )
                                    )
                                  }
                                  className="cadence-input col-span-3 px-1.5 py-1 rounded text-xs text-slate-900 dark:text-slate-100"
                                >
                                  {PLANNER_BLOCK_TYPES.map((t) => (
                                    <option key={t} value={t}>
                                      {t}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingTemplateBlocks((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                  aria-label="Remove template block"
                                  className="col-span-1 text-rose-500 hover:text-rose-600 flex justify-center"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            ))}
                          </div>

                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingTemplateId(null)}
                              className="px-3 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="px-3 py-1 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700"
                            >
                              Save template
                            </button>
                          </div>
                        </form>
                      );
                    }

                    return (
                      <div
                        key={tpl.id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {tpl.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                            {tpl.blocks.length} blocks · {formatPlannerHours(totalStudyMin)} study
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleApplyTemplate(tpl, 'replace')}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                          >
                            Apply (Replace)
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleApplyTemplate(tpl, 'merge')}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 transition-colors"
                          >
                            Merge
                          </button>
                          <button
                            type="button"
                            onClick={() => beginEditTemplate(tpl)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 transition-colors"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteTemplate(tpl.id);
                              setNotice(`Deleted template "${tpl.name}".`);
                            }}
                            aria-label={`Delete template ${tpl.name}`}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Copy Yesterday Conflict Choice Modal (when target day already has blocks) */}
      {copyYesterdayModalOpen && (
        <div
          ref={copyYesterdayDialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={copyYesterdayTitleId}
          aria-describedby={copyYesterdayDescId}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-sm p-5 space-y-4 shadow-xl">
            <h2
              id={copyYesterdayTitleId}
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Copy yesterday ({yesterdayBlocks.length} blocks)
            </h2>
            <p
              id={copyYesterdayDescId}
              className="text-xs text-slate-500 dark:text-slate-400"
            >
              This day already has {dayBlocks.length} blocks. Replace existing blocks or merge yesterday&apos;s blocks alongside them?
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setCopyYesterdayModalOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = buildCopiedDayBlocks(
                    plannerBlocks,
                    yesterdayKey,
                    [selectedDateKey],
                    'merge',
                    () => makeClientId('pblock')
                  );
                  void applyResultToStore(res, `Merged ${res.addedBlocks.length} blocks from yesterday.`);
                  setCopyYesterdayModalOpen(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Merge
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = buildCopiedDayBlocks(
                    plannerBlocks,
                    yesterdayKey,
                    [selectedDateKey],
                    'replace',
                    () => makeClientId('pblock')
                  );
                  void applyResultToStore(res, `Replaced day with ${res.addedBlocks.length} blocks from yesterday.`);
                  setCopyYesterdayModalOpen(false);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700"
              >
                Replace
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Copy Next N Days Modal */}
      {copyDaysModalOpen && (
        <div
          ref={copyDaysDialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={copyDaysTitleId}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCopyNextDaysSubmit}
            className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-sm p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2
                id={copyDaysTitleId}
                className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Copy day forward
              </h2>
              <button
                type="button"
                onClick={() => setCopyDaysModalOpen(false)}
                aria-label="Close copy days modal"
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div>
              <label
                htmlFor="planner-copy-days-count"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Number of following days (1–14)
              </label>
              <input
                ref={copyDaysInputRef}
                id="planner-copy-days-count"
                type="number"
                min={1}
                max={14}
                value={copyDaysCount}
                onChange={(e) => setCopyDaysCount(Number(e.target.value) || 1)}
                className="cadence-input w-full px-3 py-1.5 rounded-lg font-mono text-sm text-slate-900 dark:text-slate-100"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                {shiftDateKey(selectedDateKey, 1)} →{' '}
                {shiftDateKey(selectedDateKey, Math.max(1, Math.min(14, Math.round(copyDaysCount))))}
              </p>
            </div>

            <div className="flex gap-2">
              {(['replace', 'merge'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setCopyDaysMode(mode)}
                  className={`flex-1 px-3 py-1.5 rounded-lg border text-xs font-medium capitalize transition-colors ${
                    copyDaysMode === mode
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {mode} existing
                </button>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCopyDaysModalOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="cadence-primary-btn px-4 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"
              >
                Copy {dayBlocks.length} blocks
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
