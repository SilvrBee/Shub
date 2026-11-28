import { DragEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GripVertical,
  Palette,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { getTodayKey } from '../data/initialData';
import { useCadenceStyle } from '../hooks/useCadenceStyle';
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
import {
  CHAPTER_COLOR_OPTIONS,
  getChapterColorVar,
  LIFE_AREA_META,
} from '../utils/lifeUtils';
import { formatShortDateLabel } from '../utils/taskUtils';
import {
  computeVisionGoalProgress,
  computeVisionSummary,
  getVisionYearOptions,
  getYearlyThemeForYear,
  VISION_EMOJI_PRESETS,
  VISION_EXAMPLE_PROMPTS,
  VISION_GOAL_STATUSES,
  VISION_HORIZONS,
  VisionExamplePrompt,
} from '../utils/visionUtils';
import { DoodleConfettiBurst } from './DoodleKit';
import { EmptyStateIllustration } from './EmptyStateIllustration';
import { LifeAreaIcon } from './LifeAreaIcon';

export type VisionGoalInput = Omit<VisionGoal, 'id' | 'order' | 'createdAt' | 'updatedAt'>;

interface VisionViewProps {
  yearlyThemes: YearlyTheme[];
  visionGoals: VisionGoal[];
  onSaveYearlyTheme: (theme: YearlyTheme) => void;
  onDeleteYearlyTheme: (year: number) => void;
  onCreateVisionGoal: (input: VisionGoalInput) => void;
  onUpdateVisionGoal: (id: string, patch: Partial<VisionGoal>) => void;
  onDeleteVisionGoal: (id: string) => void;
  onMoveReorderVisionGoal: (
    draggedId: string,
    targetHorizon: VisionHorizon,
    targetIndex?: number
  ) => void;
  onToggleBucketGoal: (id: string) => void;
  onToggleVisionMilestone: (goalId: string, milestoneId: string) => void;
}

const BOARD_HORIZONS: readonly VisionHorizon[] = ['this-year', '5-years', '10-years'] as const;

function BucketCheckButton({
  checked,
  label,
  accentVar,
  onToggle,
}: {
  checked: boolean;
  label: string;
  accentVar: string;
  onToggle: () => void;
}) {
  const [animating, setAnimating] = useState(false);
  const prevCheckedRef = useRef(checked);
  const activeStyle = useCadenceStyle();

  useEffect(() => {
    if (!prevCheckedRef.current && checked) {
      setAnimating(true);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('cadence:doodle-celebrate', { detail: { source: 'vision-bucket' } })
        );
      }
      const timer = window.setTimeout(() => setAnimating(false), 680);
      prevCheckedRef.current = checked;
      return () => window.clearTimeout(timer);
    }
    prevCheckedRef.current = checked;
  }, [checked]);

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      style={{
        borderRadius: 'var(--cadence-radius-sm)',
        borderWidth: 'var(--cadence-border-width)',
        ...(checked
          ? {
              backgroundColor: accentVar,
              borderColor: accentVar,
            }
          : {}),
      }}
      className={`relative mt-0.5 w-5 h-5 flex items-center justify-center shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
        checked
          ? 'text-white'
          : 'bg-white dark:bg-[#0B0F17] border-slate-300 dark:border-slate-600 hover:border-blue-500 dark:hover:border-blue-400 text-transparent'
      } ${animating ? 'task-check-pop' : ''}`}
    >
      {animating && (
        <span
          aria-hidden="true"
          style={{
            borderRadius: 'var(--cadence-radius-sm)',
            borderColor: accentVar,
          }}
          className="absolute inset-0 border-2 pointer-events-none task-check-ripple"
        />
      )}
      {animating && activeStyle === 'doodle' && <DoodleConfettiBurst />}
      {checked && (
        <svg
          viewBox="0 0 14 14"
          fill="none"
          aria-hidden="true"
          className={`w-3.5 h-3.5 ${animating ? 'task-check-draw' : ''}`}
        >
          <path
            d="M2.5 7.4L5.6 10.4L11.5 3.6"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </button>
  );
}

export function VisionView({
  yearlyThemes,
  visionGoals,
  onSaveYearlyTheme,
  onDeleteYearlyTheme,
  onCreateVisionGoal,
  onUpdateVisionGoal,
  onDeleteVisionGoal,
  onMoveReorderVisionGoal,
  onToggleBucketGoal,
  onToggleVisionMilestone,
}: VisionViewProps) {
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const yearOptions = useMemo(
    () => getVisionYearOptions(yearlyThemes, currentYear),
    [yearlyThemes, currentYear]
  );

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const selectedTheme = useMemo(
    () => getYearlyThemeForYear(yearlyThemes, selectedYear),
    [yearlyThemes, selectedYear]
  );

  // Theme inline editor state
  const [editingTheme, setEditingTheme] = useState(false);
  const [themePhrase, setThemePhrase] = useState('');
  const [themeDesc, setThemeDesc] = useState('');
  const [themeColor, setThemeColor] = useState<ChapterColorId>(DEFAULT_CHAPTER_COLOR);

  useEffect(() => {
    setEditingTheme(false);
  }, [selectedYear]);

  const openThemeEditor = () => {
    setThemePhrase(selectedTheme?.phrase ?? '');
    setThemeDesc(selectedTheme?.description ?? '');
    setThemeColor(selectedTheme?.color ?? DEFAULT_CHAPTER_COLOR);
    setEditingTheme(true);
  };

  const handleThemeSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanPhrase = themePhrase.trim().slice(0, 120);
    if (!cleanPhrase) return;
    onSaveYearlyTheme({
      id: String(selectedYear),
      year: selectedYear,
      phrase: cleanPhrase,
      description: themeDesc.trim().slice(0, 240),
      color: themeColor,
    });
    setEditingTheme(false);
  };

  // Summary strip
  const summary = useMemo(
    () => computeVisionSummary(visionGoals, currentYear),
    [visionGoals, currentYear]
  );

  // Horizon filter & goal editor state
  const [horizonFilter, setHorizonFilter] = useState<'all' | VisionHorizon>('all');
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalNote, setGoalNote] = useState('');
  const [goalAreaId, setGoalAreaId] = useState<LifeAreaId>('projects');
  const [goalEmoji, setGoalEmoji] = useState('🎯');
  const [goalHorizon, setGoalHorizon] = useState<VisionHorizon>('this-year');
  const [goalStatus, setGoalStatus] = useState<VisionGoalStatus>('not-started');
  const [goalMilestones, setGoalMilestones] = useState<VisionMilestone[]>([]);
  const [milestoneDraft, setMilestoneDraft] = useState('');

  // Drag-and-drop state
  const [draggedGoalId, setDraggedGoalId] = useState<string | null>(null);
  const [dragOverHorizon, setDragOverHorizon] = useState<VisionHorizon | null>(null);
  const [dragOverCardId, setDragOverCardId] = useState<string | null>(null);

  const openCreateGoal = (presetHorizon: VisionHorizon = 'this-year') => {
    setEditingGoalId(null);
    setGoalTitle('');
    setGoalNote('');
    setGoalAreaId('projects');
    setGoalEmoji('🎯');
    setGoalHorizon(presetHorizon);
    setGoalStatus('not-started');
    setGoalMilestones([]);
    setMilestoneDraft('');
    setGoalFormOpen(true);
  };

  const openEditGoal = (goal: VisionGoal) => {
    setEditingGoalId(goal.id);
    setGoalTitle(goal.title);
    setGoalNote(goal.note ?? '');
    setGoalAreaId(goal.areaId);
    setGoalEmoji(goal.emoji || '🎯');
    setGoalHorizon(goal.horizon);
    setGoalStatus(goal.status);
    setGoalMilestones(goal.milestones ? [...goal.milestones] : []);
    setMilestoneDraft('');
    setGoalFormOpen(true);
  };

  const handleAddMilestoneDraft = () => {
    const clean = milestoneDraft.trim().slice(0, 200);
    if (!clean || goalMilestones.length >= 25) return;
    setGoalMilestones((prev) => [
      ...prev,
      {
        id: `ms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        title: clean,
        completed: false,
      },
    ]);
    setMilestoneDraft('');
  };

  const handleGoalSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = goalTitle.trim().slice(0, 200);
    if (!cleanTitle) return;

    const cleanMilestones = goalMilestones
      .map((m) => ({ ...m, title: m.title.trim().slice(0, 200) }))
      .filter((m) => m.title.length > 0)
      .slice(0, 25);

    const derivedStatus: VisionGoalStatus =
      cleanMilestones.length > 0
        ? cleanMilestones.every((m) => m.completed)
          ? 'done'
          : cleanMilestones.some((m) => m.completed)
            ? 'in-progress'
            : 'not-started'
        : goalStatus;

    const existingGoal = editingGoalId
      ? visionGoals.find((g) => g.id === editingGoalId)
      : undefined;

    const completedAt =
      derivedStatus === 'done'
        ? existingGoal?.completedAt || getTodayKey()
        : undefined;

    const cleanNote = goalNote.trim().slice(0, 2000);

    if (editingGoalId) {
      onUpdateVisionGoal(editingGoalId, {
        title: cleanTitle,
        note: cleanNote || undefined,
        areaId: goalAreaId,
        emoji: goalEmoji.trim().slice(0, 16) || '🎯',
        horizon: goalHorizon,
        status: derivedStatus,
        milestones: cleanMilestones.length > 0 ? cleanMilestones : undefined,
        completedAt,
      });
    } else {
      onCreateVisionGoal({
        title: cleanTitle,
        ...(cleanNote ? { note: cleanNote } : {}),
        areaId: goalAreaId,
        emoji: goalEmoji.trim().slice(0, 16) || '🎯',
        horizon: goalHorizon,
        status: derivedStatus,
        ...(cleanMilestones.length > 0 ? { milestones: cleanMilestones } : {}),
        ...(completedAt ? { completedAt } : {}),
      });
    }

    setGoalFormOpen(false);
    setEditingGoalId(null);
  };

  const handleUseExamplePrompt = (prompt: VisionExamplePrompt) => {
    onCreateVisionGoal({
      title: prompt.title,
      note: prompt.note,
      areaId: prompt.areaId,
      emoji: prompt.emoji,
      horizon: prompt.horizon,
      status: 'not-started',
      ...(prompt.milestones.length > 0
        ? {
            milestones: prompt.milestones.map((title, idx) => ({
              id: `ms_${Date.now().toString(36)}_${idx}`,
              title,
              completed: false,
            })),
          }
        : {}),
    });
  };

  // Group goals by horizon preserving sequential order
  const goalsByHorizon = useMemo(() => {
    const map: Record<VisionHorizon, VisionGoal[]> = {
      'this-year': [],
      '5-years': [],
      '10-years': [],
      someday: [],
    };
    for (const g of visionGoals) {
      map[g.horizon].push(g);
    }
    for (const h of Object.keys(map) as VisionHorizon[]) {
      map[h].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
    }
    return map;
  }, [visionGoals]);

  const handleDragStart = (e: DragEvent<HTMLElement>, goalId: string) => {
    setDraggedGoalId(goalId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', goalId);
  };

  const handleDragEnd = () => {
    setDraggedGoalId(null);
    setDragOverHorizon(null);
    setDragOverCardId(null);
  };

  const handleDropOnHorizon = (e: DragEvent<HTMLElement>, targetHorizon: VisionHorizon) => {
    e.preventDefault();
    const id = draggedGoalId || e.dataTransfer.getData('text/plain');
    if (id) {
      onMoveReorderVisionGoal(id, targetHorizon);
    }
    handleDragEnd();
  };

  const handleDropOnCard = (
    e: DragEvent<HTMLElement>,
    targetHorizon: VisionHorizon,
    targetIndex: number
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const id = draggedGoalId || e.dataTransfer.getData('text/plain');
    if (id) {
      onMoveReorderVisionGoal(id, targetHorizon, targetIndex);
    }
    handleDragEnd();
  };

  const themeAccentVar = getChapterColorVar(selectedTheme?.color ?? DEFAULT_CHAPTER_COLOR);
  const visibleBoardHorizons =
    horizonFilter === 'all'
      ? BOARD_HORIZONS
      : horizonFilter === 'someday'
        ? []
        : [horizonFilter];
  const showBucketList = horizonFilter === 'all' || horizonFilter === 'someday';

  return (
    <div className="space-y-6">
      {/* 1) Yearly Theme Large Header + Year Selector */}
      <section
        aria-label="Yearly theme"
        className="editorial-rise editorial-rise-2 cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
      >
        <div
          className="px-6 py-5 border-b border-slate-200/80 dark:border-slate-800/80"
          style={{
            background: `linear-gradient(135deg, color-mix(in srgb, ${themeAccentVar} 11%, transparent), transparent 72%)`,
            borderTop: `3px solid ${themeAccentVar}`,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: themeAccentVar }}
                aria-hidden="true"
              />
              <span>Yearly Theme</span>
              {selectedYear === currentYear && (
                <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                  · Current year
                </span>
              )}
            </div>

            {/* Year Selector */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedYear((y) => Math.max(1900, y - 1))}
                aria-label="Previous year"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <label htmlFor="vision-year-select" className="sr-only">
                Select calendar year
              </label>
              <select
                id="vision-year-select"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="cadence-input px-3 py-1.5 rounded-lg text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {yearOptions.map((y) => {
                  const hasTheme = yearlyThemes.some((t) => t.year === y);
                  return (
                    <option key={y} value={y}>
                      {y}
                      {y === currentYear ? ' (Current)' : ''}
                      {hasTheme ? ' ★' : ''}
                    </option>
                  );
                })}
              </select>

              <button
                type="button"
                onClick={() => setSelectedYear((y) => Math.min(2200, y + 1))}
                aria-label="Next year"
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={openThemeEditor}
                className="ml-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/90 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{selectedTheme ? 'Edit theme' : 'Set theme'}</span>
              </button>
            </div>
          </div>

          <div className="mt-4">
            {selectedTheme ? (
              <div className="space-y-1.5">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                  {selectedYear}: {selectedTheme.phrase}
                </h2>
                {selectedTheme.description ? (
                  <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
                    {selectedTheme.description}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    Add a one-line description to anchor {selectedYear}.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-1">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-400 dark:text-slate-500">
                  {selectedYear}: No theme set yet
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Choose a short guiding phrase like “Build the foundation” and an accent color for {selectedYear}.
                </p>
              </div>
            )}
          </div>

          {/* Inline Theme Editor */}
          {editingTheme && (
            <form
              onSubmit={handleThemeSubmit}
              className="mt-5 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0B0F17]/90 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label
                    htmlFor="vision-theme-phrase"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {selectedYear} phrase
                  </label>
                  <input
                    id="vision-theme-phrase"
                    type="text"
                    required
                    maxLength={120}
                    value={themePhrase}
                    onChange={(e) => setThemePhrase(e.target.value)}
                    placeholder="e.g. Build the foundation"
                    className="cadence-input w-full px-3 py-2 rounded-lg text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-7">
                  <label
                    htmlFor="vision-theme-desc"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    One-line description
                  </label>
                  <input
                    id="vision-theme-desc"
                    type="text"
                    maxLength={240}
                    value={themeDesc}
                    onChange={(e) => setThemeDesc(e.target.value)}
                    placeholder="What this year is centered around"
                    className="cadence-input w-full px-3 py-2 rounded-lg text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Yearly theme color">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                    <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Accent:</span>
                  </span>
                  {CHAPTER_COLOR_OPTIONS.map((opt) => {
                    const active = themeColor === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setThemeColor(opt.id)}
                        aria-label={opt.label}
                        aria-pressed={active}
                        title={opt.label}
                        className={`w-6 h-6 rounded-full flex items-center justify-center border-2 transition-transform ${
                          active
                            ? 'border-slate-900 dark:border-slate-100 scale-110'
                            : 'border-transparent hover:scale-105'
                        }`}
                        style={{ backgroundColor: opt.colorVar }}
                      >
                        {active && <Check className="w-3.5 h-3.5 text-white" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  {selectedTheme && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteYearlyTheme(selectedYear);
                        setEditingTheme(false);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      Clear theme
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditingTheme(false)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!themePhrase.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save theme</span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* 2) Summary Strip */}
        <div
          aria-label="Vision summary"
          className="px-6 py-3.5 bg-slate-50/70 dark:bg-slate-900/35 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Done in {currentYear}
              </p>
              <p
                className={`font-mono text-lg font-semibold tabular-nums ${
                  summary.hasData
                    ? 'text-slate-900 dark:text-slate-100'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {summary.hasData ? summary.doneThisYear : '—'}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                In progress
              </p>
              <p
                className={`font-mono text-lg font-semibold tabular-nums ${
                  summary.hasData
                    ? 'text-slate-900 dark:text-slate-100'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {summary.hasData ? summary.inProgressCount : '—'}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Bucket list
              </p>
              <p
                className={`font-mono text-lg font-semibold tabular-nums ${
                  summary.bucketTotal > 0
                    ? 'text-slate-900 dark:text-slate-100'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {summary.bucketTotal > 0 ? `${summary.bucketDone}/${summary.bucketTotal}` : '—'}
              </p>
            </div>
          </div>

          <div
            aria-label="Goals per life area"
            className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs"
          >
            {LIFE_AREA_IDS.map((areaId) => {
              const meta = LIFE_AREA_META[areaId];
              const count = summary.areaCounts[areaId] ?? 0;
              const active = count > 0;
              return (
                <div
                  key={areaId}
                  className={`inline-flex items-center gap-1.5 ${
                    active ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <span
                    style={{
                      color: active ? meta.colorVar : 'var(--cadence-area-muted)',
                    }}
                  >
                    <LifeAreaIcon areaId={areaId} className="w-3.5 h-3.5" />
                  </span>
                  <span className="font-medium">{meta.label}</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {summary.hasData ? count : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3) Goals Board Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter goals by horizon"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={horizonFilter === 'all'}
            onClick={() => setHorizonFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              horizonFilter === 'all'
                ? 'bg-white dark:bg-[#121927] text-slate-900 dark:text-slate-100 shadow-xs border border-slate-200/80 dark:border-slate-700/80'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
            }`}
          >
            All horizons ({visionGoals.length})
          </button>
          {VISION_HORIZONS.map((h) => {
            const count = goalsByHorizon[h.id].length;
            const selected = horizonFilter === h.id;
            return (
              <button
                key={h.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setHorizonFilter(h.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  selected
                    ? 'bg-white dark:bg-[#121927] text-slate-900 dark:text-slate-100 shadow-xs border border-slate-200/80 dark:border-slate-700/80'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                }`}
              >
                {h.label} ({count})
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => openCreateGoal(horizonFilter === 'all' ? 'this-year' : horizonFilter)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Add goal</span>
        </button>
      </div>

      {/* Add / Edit Goal Inline Form */}
      {goalFormOpen && (
        <section
          aria-label={editingGoalId ? 'Edit vision goal' : 'New vision goal'}
          className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingGoalId ? 'Edit goal' : 'New vision goal'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setGoalFormOpen(false);
                setEditingGoalId(null);
              }}
              aria-label="Close goal form"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleGoalSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label
                  htmlFor="vision-goal-title"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Title
                </label>
                <input
                  id="vision-goal-title"
                  type="text"
                  required
                  maxLength={200}
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="e.g. Ship a side project from scratch"
                  className="cadence-input w-full px-3.5 py-2 rounded-lg text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="vision-goal-horizon"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Horizon
                </label>
                <select
                  id="vision-goal-horizon"
                  value={goalHorizon}
                  onChange={(e) => setGoalHorizon(e.target.value as VisionHorizon)}
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm text-slate-900 dark:text-slate-100"
                >
                  {VISION_HORIZONS.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="vision-goal-status"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Status {goalMilestones.length > 0 ? '(from milestones)' : ''}
                </label>
                <select
                  id="vision-goal-status"
                  value={goalStatus}
                  disabled={goalMilestones.length > 0}
                  onChange={(e) => setGoalStatus(e.target.value as VisionGoalStatus)}
                  className="cadence-input w-full px-3 py-2 rounded-lg text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60"
                >
                  {VISION_GOAL_STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="vision-goal-note"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Note (optional)
              </label>
              <textarea
                id="vision-goal-note"
                rows={2}
                maxLength={2000}
                value={goalNote}
                onChange={(e) => setGoalNote(e.target.value)}
                placeholder="Why this matters or what done looks like"
                className="cadence-input w-full px-3.5 py-2 rounded-lg text-sm text-slate-900 dark:text-slate-100 resize-y"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Life Area */}
              <div>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Life area
                </p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Life area">
                  {LIFE_AREA_IDS.map((areaId) => {
                    const meta = LIFE_AREA_META[areaId];
                    const selected = goalAreaId === areaId;
                    return (
                      <button
                        key={areaId}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setGoalAreaId(areaId)}
                        style={
                          selected
                            ? {
                                borderColor: meta.colorVar,
                                backgroundColor: `color-mix(in srgb, ${meta.colorVar} 14%, transparent)`,
                              }
                            : undefined
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                          selected
                            ? 'text-slate-900 dark:text-slate-100'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <span style={{ color: meta.colorVar }}>
                          <LifeAreaIcon areaId={areaId} className="w-3.5 h-3.5" />
                        </span>
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Emoji */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="vision-goal-emoji"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Icon / emoji
                  </label>
                  <input
                    id="vision-goal-emoji"
                    type="text"
                    maxLength={16}
                    value={goalEmoji}
                    onChange={(e) => setGoalEmoji(e.target.value)}
                    aria-label="Custom emoji"
                    className="cadence-input w-16 text-center px-2 py-1 rounded-md text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-1" role="group" aria-label="Preset emojis">
                  {VISION_EMOJI_PRESETS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setGoalEmoji(emoji)}
                      aria-label={`Choose ${emoji}`}
                      aria-pressed={goalEmoji === emoji}
                      className={`w-8 h-8 rounded-lg border text-base flex items-center justify-center transition-colors ${
                        goalEmoji === emoji
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Milestones Checklist Builder */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Milestones (optional checklist)
                </span>
                <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                  {goalMilestones.length}/25
                </span>
              </div>

              {goalMilestones.length > 0 && (
                <ul className="space-y-1.5">
                  {goalMilestones.map((ms) => (
                    <li
                      key={ms.id}
                      className="flex items-center justify-between gap-2 bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 text-xs"
                    >
                      <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ms.completed}
                          onChange={() =>
                            setGoalMilestones((prev) =>
                              prev.map((item) =>
                                item.id === ms.id
                                  ? { ...item, completed: !item.completed }
                                  : item
                              )
                            )
                          }
                          className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                        />
                        <span
                          className={`truncate ${
                            ms.completed
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {ms.title}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setGoalMilestones((prev) => prev.filter((item) => item.id !== ms.id))
                        }
                        aria-label={`Remove milestone ${ms.title}`}
                        className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={200}
                  value={milestoneDraft}
                  onChange={(e) => setMilestoneDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddMilestoneDraft();
                    }
                  }}
                  placeholder="Add a milestone step..."
                  aria-label="New milestone title"
                  className="cadence-input flex-1 px-3 py-1.5 rounded-lg text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddMilestoneDraft}
                  disabled={!milestoneDraft.trim() || goalMilestones.length >= 25}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  Add step
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setGoalFormOpen(false);
                  setEditingGoalId(null);
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!goalTitle.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{editingGoalId ? 'Save changes' : 'Create goal'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* 4) Empty State with Doodle Illustration + Example Goal Prompts */}
      {visionGoals.length === 0 ? (
        <section className="cadence-card bg-white dark:bg-[#121927] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <EmptyStateIllustration
            kind="vision"
            title="No vision goals yet"
            description="Add goals across your 1-year, 5-year, 10-year, or Someday bucket list horizons — or start with a prompt below."
            action={
              <button
                type="button"
                onClick={() => openCreateGoal('this-year')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 transition-colors"
              >
                <Target className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add your first goal</span>
              </button>
            }
          />

          <div className="border-t border-slate-200/80 dark:border-slate-800/80 pt-5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-center">
              Example goal prompts
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {VISION_EXAMPLE_PROMPTS.map((prompt) => {
                const area = LIFE_AREA_META[prompt.areaId];
                const horizonMeta = VISION_HORIZONS.find((h) => h.id === prompt.horizon);
                return (
                  <button
                    key={prompt.id}
                    type="button"
                    onClick={() => handleUseExamplePrompt(prompt)}
                    className="text-left rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-400 bg-slate-50/70 dark:bg-slate-900/40 p-4 space-y-2 transition-colors group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-lg leading-none" aria-hidden="true">
                        {prompt.emoji}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {horizonMeta?.label}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {prompt.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {prompt.note}
                    </p>
                    <div className="flex items-center justify-between pt-1 text-[11px]">
                      <span
                        className="inline-flex items-center gap-1 font-medium"
                        style={{ color: area.colorVar }}
                      >
                        <LifeAreaIcon areaId={prompt.areaId} className="w-3 h-3" />
                        <span>{area.label}</span>
                      </span>
                      <span className="font-medium text-blue-600 dark:text-blue-400">
                        + Add prompt
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Horizon Columns (This year, 5 years, 10 years) */}
          {visibleBoardHorizons.length > 0 && (
            <div
              className={`grid gap-4 items-start ${
                visibleBoardHorizons.length === 1
                  ? 'grid-cols-1'
                  : 'grid-cols-1 lg:grid-cols-3'
              }`}
            >
              {visibleBoardHorizons.map((horizon) => {
                const meta = VISION_HORIZONS.find((h) => h.id === horizon)!;
                const items = goalsByHorizon[horizon];
                const isDropTarget = dragOverHorizon === horizon;
                const horizonIdx = BOARD_HORIZONS.indexOf(horizon);

                return (
                  <section
                    key={horizon}
                    aria-label={`${meta.label} goals`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverHorizon !== horizon) setDragOverHorizon(horizon);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        setDragOverHorizon(null);
                      }
                    }}
                    onDrop={(e) => handleDropOnHorizon(e, horizon)}
                    className={`cadence-card bg-white dark:bg-[#121927] border rounded-xl p-4 space-y-3 transition-colors ${
                      isDropTarget
                        ? 'border-blue-500 ring-2 ring-blue-500/25'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {meta.label}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {meta.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {items.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => openCreateGoal(horizon)}
                          aria-label={`Add goal to ${meta.label}`}
                          title={`Add goal to ${meta.label}`}
                          className="p-1 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {items.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 px-3 py-6 text-center">
                        <p className="text-xs text-slate-400 dark:text-slate-500">
                          Drop a goal here or click + to add one.
                        </p>
                      </div>
                    ) : (
                      <ul className="space-y-3">
                        {items.map((goal, idx) => {
                          const area = LIFE_AREA_META[goal.areaId];
                          const progress = computeVisionGoalProgress(goal);
                          const hasMilestones = Boolean(
                            goal.milestones && goal.milestones.length > 0
                          );
                          const isDragging = draggedGoalId === goal.id;
                          const isCardOver = dragOverCardId === goal.id && draggedGoalId !== goal.id;

                          return (
                            <li
                              key={goal.id}
                              draggable
                              onDragStart={(e) => handleDragStart(e, goal.id)}
                              onDragEnd={handleDragEnd}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (dragOverHorizon !== horizon) setDragOverHorizon(horizon);
                                if (dragOverCardId !== goal.id) setDragOverCardId(goal.id);
                              }}
                              onDrop={(e) => handleDropOnCard(e, horizon, idx)}
                              className={`rounded-xl border bg-slate-50/70 dark:bg-slate-900/40 p-3.5 space-y-2.5 transition-all cursor-grab active:cursor-grabbing ${
                                isDragging
                                  ? 'opacity-50 border-blue-400'
                                  : isCardOver
                                    ? 'border-blue-500 ring-2 ring-blue-500/20'
                                    : 'border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2 min-w-0">
                                  <GripVertical
                                    className="w-3.5 h-3.5 mt-1 text-slate-300 dark:text-slate-600 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span className="text-base leading-none mt-0.5 shrink-0" aria-hidden="true">
                                    {goal.emoji}
                                  </span>
                                  <div className="min-w-0">
                                    <p
                                      className={`text-sm font-semibold leading-snug ${
                                        goal.status === 'done'
                                          ? 'text-slate-500 dark:text-slate-400 line-through'
                                          : 'text-slate-900 dark:text-slate-100'
                                      }`}
                                    >
                                      {goal.title}
                                    </p>
                                    {goal.note && (
                                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                                        {goal.note}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openEditGoal(goal)}
                                    aria-label={`Edit "${goal.title}"`}
                                    className="p-1 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                                  >
                                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteVisionGoal(goal.id)}
                                    aria-label={`Delete "${goal.title}"`}
                                    className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>

                              {/* Area Color Chip + Status Selector */}
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span
                                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium"
                                  style={{
                                    color: area.colorVar,
                                    backgroundColor: `color-mix(in srgb, ${area.colorVar} 12%, transparent)`,
                                  }}
                                >
                                  <LifeAreaIcon areaId={goal.areaId} className="w-3 h-3" />
                                  <span>{area.label}</span>
                                </span>

                                {hasMilestones ? (
                                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                    {progress.completedMilestones}/{progress.totalMilestones} steps
                                  </span>
                                ) : (
                                  <select
                                    aria-label={`Status for "${goal.title}"`}
                                    value={goal.status}
                                    onChange={(e) => {
                                      const nextStatus = e.target.value as VisionGoalStatus;
                                      onUpdateVisionGoal(goal.id, {
                                        status: nextStatus,
                                        completedAt:
                                          nextStatus === 'done'
                                            ? goal.completedAt || getTodayKey()
                                            : undefined,
                                      });
                                    }}
                                    className="cadence-input px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-700 dark:text-slate-200"
                                  >
                                    {VISION_GOAL_STATUSES.map((s) => (
                                      <option key={s.id} value={s.id}>
                                        {s.label}
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>

                              {/* Milestones Checklist */}
                              {hasMilestones && goal.milestones && (
                                <ul className="space-y-1 pt-0.5">
                                  {goal.milestones.map((ms) => (
                                    <li key={ms.id}>
                                      <label className="flex items-start gap-2 text-xs cursor-pointer select-none">
                                        <input
                                          type="checkbox"
                                          checked={ms.completed}
                                          onChange={() =>
                                            onToggleVisionMilestone(goal.id, ms.id)
                                          }
                                          className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-600"
                                        />
                                        <span
                                          className={
                                            ms.completed
                                              ? 'line-through text-slate-400 dark:text-slate-500'
                                              : 'text-slate-700 dark:text-slate-300'
                                          }
                                        >
                                          {ms.title}
                                        </span>
                                      </label>
                                    </li>
                                  ))}
                                </ul>
                              )}

                              {/* Thin Progress Bar */}
                              <div className="space-y-1">
                                <div
                                  className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden"
                                  role="progressbar"
                                  aria-label={`${goal.title} progress`}
                                  aria-valuenow={progress.percent}
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                >
                                  <div
                                    className="h-full rounded-full transition-[width] duration-300"
                                    style={{
                                      width: `${progress.percent}%`,
                                      backgroundColor: area.colorVar,
                                    }}
                                  />
                                </div>

                                {/* Accessible Reorder & Move Controls */}
                                <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 pt-0.5">
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() =>
                                        onMoveReorderVisionGoal(goal.id, horizon, idx - 1)
                                      }
                                      aria-label={`Move "${goal.title}" up`}
                                      className="p-0.5 rounded hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                                    >
                                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === items.length - 1}
                                      onClick={() =>
                                        onMoveReorderVisionGoal(goal.id, horizon, idx + 1)
                                      }
                                      aria-label={`Move "${goal.title}" down`}
                                      className="p-0.5 rounded hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                                    >
                                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                    {horizonIdx > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onMoveReorderVisionGoal(
                                            goal.id,
                                            BOARD_HORIZONS[horizonIdx - 1]
                                          )
                                        }
                                        aria-label={`Move "${goal.title}" to ${
                                          VISION_HORIZONS[horizonIdx - 1].label
                                        }`}
                                        title={`Move to ${VISION_HORIZONS[horizonIdx - 1].label}`}
                                        className="p-0.5 rounded hover:text-slate-700 dark:hover:text-slate-200"
                                      >
                                        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                                      </button>
                                    )}
                                    {horizonIdx < BOARD_HORIZONS.length - 1 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onMoveReorderVisionGoal(
                                            goal.id,
                                            BOARD_HORIZONS[horizonIdx + 1]
                                          )
                                        }
                                        aria-label={`Move "${goal.title}" to ${
                                          VISION_HORIZONS[horizonIdx + 1].label
                                        }`}
                                        title={`Move to ${VISION_HORIZONS[horizonIdx + 1].label}`}
                                        className="p-0.5 rounded hover:text-slate-700 dark:hover:text-slate-200"
                                      >
                                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                                      </button>
                                    )}
                                  </div>
                                  <span className="font-mono tabular-nums">{progress.percent}%</span>
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          )}

          {/* 5) Bucket List ("Someday" Horizon) */}
          {showBucketList && (
            <section
              aria-label="Someday bucket list"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverHorizon !== 'someday') setDragOverHorizon('someday');
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDragOverHorizon(null);
                }
              }}
              onDrop={(e) => handleDropOnHorizon(e, 'someday')}
              className={`cadence-card bg-white dark:bg-[#121927] border rounded-xl p-5 sm:p-6 space-y-4 transition-colors ${
                dragOverHorizon === 'someday'
                  ? 'border-blue-500 ring-2 ring-blue-500/25'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <Sparkles
                    className="w-4 h-4 shrink-0"
                    style={{ color: 'var(--cadence-area-people)' }}
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Someday · Bucket List
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Check items off when you experience them — Cadence stamps the completion date automatically.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                    {summary.bucketDone} / {summary.bucketTotal} completed
                  </span>
                  <button
                    type="button"
                    onClick={() => openCreateGoal('someday')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add bucket item</span>
                  </button>
                </div>
              </div>

              {goalsByHorizon.someday.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-8 text-center">
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    No Someday items yet. Add a bucket-list experience or drag a goal card here.
                  </p>
                </div>
              ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {goalsByHorizon.someday.map((goal, idx) => {
                    const area = LIFE_AREA_META[goal.areaId];
                    const isDone = goal.status === 'done';
                    const isCardOver = dragOverCardId === goal.id && draggedGoalId !== goal.id;

                    return (
                      <li
                        key={goal.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, goal.id)}
                        onDragEnd={handleDragEnd}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (dragOverHorizon !== 'someday') setDragOverHorizon('someday');
                          if (dragOverCardId !== goal.id) setDragOverCardId(goal.id);
                        }}
                        onDrop={(e) => handleDropOnCard(e, 'someday', idx)}
                        className={`rounded-xl border p-3.5 flex items-start gap-3 transition-all cursor-grab active:cursor-grabbing ${
                          isDone
                            ? 'bg-slate-50/90 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800'
                            : 'bg-white dark:bg-[#0B0F17]/40 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        } ${isCardOver ? 'border-blue-500 ring-2 ring-blue-500/20' : ''}`}
                      >
                        <BucketCheckButton
                          checked={isDone}
                          label={
                            isDone
                              ? `Uncheck "${goal.title}"`
                              : `Complete "${goal.title}"`
                          }
                          accentVar={area.colorVar}
                          onToggle={() => onToggleBucketGoal(goal.id)}
                        />

                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-base leading-none shrink-0" aria-hidden="true">
                                {goal.emoji}
                              </span>
                              <p
                                className={`text-sm font-medium leading-snug ${
                                  isDone
                                    ? 'line-through text-slate-400 dark:text-slate-500'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {goal.title}
                              </p>
                            </div>

                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditGoal(goal)}
                                aria-label={`Edit "${goal.title}"`}
                                className="p-1 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteVisionGoal(goal.id)}
                                aria-label={`Delete "${goal.title}"`}
                                className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {goal.note && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                              {goal.note}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium"
                              style={{
                                color: area.colorVar,
                                backgroundColor: `color-mix(in srgb, ${area.colorVar} 12%, transparent)`,
                              }}
                            >
                              <LifeAreaIcon areaId={goal.areaId} className="w-3 h-3" />
                              <span>{area.label}</span>
                            </span>

                            {isDone && goal.completedAt && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                                <Calendar className="w-3 h-3" aria-hidden="true" />
                                <span>{formatShortDateLabel(goal.completedAt)}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
