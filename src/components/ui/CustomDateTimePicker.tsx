import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { formatDateKey, getTodayKey } from '../../data/initialData';
import { formatShortDateLabel, formatTimeShort } from '../../utils/taskUtils';
import { PortalPopover } from './PortalPopover';

interface DatePickerFieldProps {
  value?: string; // YYYY-MM-DD
  onChange: (value?: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
}

const WEEKDAY_HEADERS: Array<{ short: string; full: string }> = [
  { short: 'Su', full: 'Sunday' },
  { short: 'Mo', full: 'Monday' },
  { short: 'Tu', full: 'Tuesday' },
  { short: 'We', full: 'Wednesday' },
  { short: 'Th', full: 'Thursday' },
  { short: 'Fr', full: 'Friday' },
  { short: 'Sa', full: 'Saturday' },
];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export interface CalendarGridCell {
  key: string;
  day: number;
  inMonth: boolean;
  accessibleLabel: string;
}

export function parseDateValue(dateStr?: string): Date | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return null;
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

export function addMonthsClamped(date: Date, deltaMonths: number): Date {
  const firstOfTarget = new Date(date.getFullYear(), date.getMonth() + deltaMonths, 1);
  const lastDayOfTarget = new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth() + 1,
    0
  ).getDate();
  return new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth(),
    Math.min(date.getDate(), lastDayOfTarget)
  );
}

export function getNextCalendarDateKey(
  currentKey: string,
  key: string,
  shiftKey = false
): string | null {
  const current = parseDateValue(currentKey);
  if (!current) return null;

  let next: Date | null = null;
  switch (key) {
    case 'ArrowRight':
      next = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1);
      break;
    case 'ArrowLeft':
      next = new Date(current.getFullYear(), current.getMonth(), current.getDate() - 1);
      break;
    case 'ArrowDown':
      next = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 7);
      break;
    case 'ArrowUp':
      next = new Date(current.getFullYear(), current.getMonth(), current.getDate() - 7);
      break;
    case 'Home':
      next = new Date(
        current.getFullYear(),
        current.getMonth(),
        current.getDate() - current.getDay()
      );
      break;
    case 'End':
      next = new Date(
        current.getFullYear(),
        current.getMonth(),
        current.getDate() + (6 - current.getDay())
      );
      break;
    case 'PageUp':
      next = addMonthsClamped(current, shiftKey ? -12 : -1);
      break;
    case 'PageDown':
      next = addMonthsClamped(current, shiftKey ? 12 : 1);
      break;
    default:
      return null;
  }

  return formatDateKey(next);
}

export function getCalendarGridCells(viewYear: number, viewMonth: number): CalendarGridCell[] {
  const firstDay = new Date(viewYear, viewMonth, 1);
  const startOffset = firstDay.getDay();
  const startDate = new Date(viewYear, viewMonth, 1 - startOffset);

  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    cells.push({
      key: formatDateKey(d),
      day: d.getDate(),
      inMonth: d.getMonth() === viewMonth,
      accessibleLabel: d.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
    });
  }
  return cells;
}

export interface DateCalendarPanelProps {
  monthHeadingId: string;
  viewYear: number;
  viewMonth: number;
  value?: string;
  todayKey: string;
  activeTabKey: string;
  calendarRows: CalendarGridCell[][];
  onStepMonth: (delta: number) => void;
  onSelectDate: (dateKey?: string) => void;
  onFocusDate: (dateKey: string) => void;
  onDayKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>, cellKey: string) => void;
  dayButtonRefs?: React.MutableRefObject<Record<string, HTMLButtonElement | null>>;
}

export const DateCalendarPanel: React.FC<DateCalendarPanelProps> = ({
  monthHeadingId,
  viewYear,
  viewMonth,
  value,
  todayKey,
  activeTabKey,
  calendarRows,
  onStepMonth,
  onSelectDate,
  onFocusDate,
  onDayKeyDown,
  dayButtonRefs,
}) => (
  <div className="p-3 select-none">
    <div className="flex items-center justify-between mb-2.5">
      <button
        type="button"
        onClick={() => onStepMonth(-1)}
        aria-label="Previous month"
        className="cadence-popover-item p-1.5 rounded-[var(--cadence-radius-sm)] transition-colors cursor-pointer"
      >
        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
      </button>
      <span
        id={monthHeadingId}
        aria-live="polite"
        aria-atomic="true"
        className="text-sm font-semibold"
      >
        {MONTH_NAMES[viewMonth]} {viewYear}
      </span>
      <button
        type="button"
        onClick={() => onStepMonth(1)}
        aria-label="Next month"
        className="cadence-popover-item p-1.5 rounded-[var(--cadence-radius-sm)] transition-colors cursor-pointer"
      >
        <ChevronRight className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>

    <div role="grid" aria-labelledby={monthHeadingId}>
      <div role="row" className="grid grid-cols-7 gap-0.5 mb-1">
        {WEEKDAY_HEADERS.map((wd) => (
          <div
            key={wd.short}
            role="columnheader"
            aria-label={wd.full}
            className="text-center text-[11px] font-semibold py-1"
            style={{ color: 'var(--cadence-popover-muted)' }}
          >
            {wd.short}
          </div>
        ))}
      </div>

      {calendarRows.map((row, rowIdx) => (
        <div
          key={row[0]?.key ?? rowIdx}
          role="row"
          className="grid grid-cols-7 gap-0.5 mb-0.5 last:mb-0"
        >
          {row.map((cell) => {
            const isSelected = value === cell.key;
            const isToday = todayKey === cell.key;
            const isTabTarget = cell.key === activeTabKey;
            return (
              <button
                key={cell.key}
                ref={(el) => {
                  if (!dayButtonRefs) return;
                  if (el) {
                    dayButtonRefs.current[cell.key] = el;
                  } else {
                    delete dayButtonRefs.current[cell.key];
                  }
                }}
                type="button"
                role="gridcell"
                data-date={cell.key}
                tabIndex={isTabTarget ? 0 : -1}
                onFocus={() => onFocusDate(cell.key)}
                onKeyDown={(e) => onDayKeyDown(e, cell.key)}
                onClick={() => onSelectDate(cell.key)}
                aria-label={cell.accessibleLabel}
                aria-selected={isSelected}
                aria-current={isToday ? 'date' : undefined}
                className={`h-8 w-full rounded-[var(--cadence-radius-sm)] text-xs font-mono tabular-nums transition-colors cursor-pointer flex items-center justify-center ${
                  isSelected
                    ? 'bg-blue-600 text-white font-semibold'
                    : isToday
                      ? 'ring-1 ring-inset ring-blue-500 font-semibold cadence-popover-item'
                      : cell.inMonth
                        ? 'cadence-popover-item'
                        : 'cadence-popover-item opacity-40'
                }`}
              >
                {cell.day}
              </button>
            );
          })}
        </div>
      ))}
    </div>

    <div
      className="mt-2.5 pt-2 border-t flex items-center justify-between gap-2"
      style={{ borderColor: 'var(--cadence-border-subtle)' }}
    >
      <button
        type="button"
        onClick={() => onSelectDate(todayKey)}
        className="cadence-popover-item px-2.5 py-1 rounded-[var(--cadence-radius-sm)] text-xs font-medium text-blue-600 dark:text-blue-400 cursor-pointer"
      >
        Today
      </button>
      <button
        type="button"
        onClick={() => onSelectDate(undefined)}
        className="cadence-popover-item px-2.5 py-1 rounded-[var(--cadence-radius-sm)] text-xs font-medium cursor-pointer"
        style={{ color: 'var(--cadence-popover-muted)' }}
      >
        Clear
      </button>
    </div>
  </div>
);


export const DatePickerField: React.FC<DatePickerFieldProps> = ({
  value,
  onChange,
  placeholder = 'Pick date',
  ariaLabel = 'Choose date',
  id,
  disabled = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dayButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const pendingFocusSyncRef = useRef(false);
  const monthHeadingId = useId();
  const todayKey = getTodayKey();

  const initialCursor = useMemo(() => {
    const parsed = parseDateValue(value);
    return parsed ?? new Date();
  }, [value]);

  const [viewYear, setViewYear] = useState(initialCursor.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialCursor.getMonth());
  const [focusedDateKey, setFocusedDateKey] = useState(() =>
    parseDateValue(value) ? (value as string) : todayKey
  );

  useLayoutEffect(() => {
    if (open) {
      const target = parseDateValue(value) ?? new Date();
      setViewYear(target.getFullYear());
      setViewMonth(target.getMonth());
      setFocusedDateKey(formatDateKey(target));
    }
  }, [open, value]);

  useEffect(() => {
    if (!open || !pendingFocusSyncRef.current) return;
    pendingFocusSyncRef.current = false;
    dayButtonRefs.current[focusedDateKey]?.focus({ preventScroll: true });
  }, [open, focusedDateKey, viewYear, viewMonth]);

  const calendarCells = useMemo(
    () => getCalendarGridCells(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const calendarRows = useMemo(() => {
    const rows: CalendarGridCell[][] = [];
    for (let i = 0; i < calendarCells.length; i += 7) {
      rows.push(calendarCells.slice(i, i + 7));
    }
    return rows;
  }, [calendarCells]);

  const activeTabKey = useMemo(() => {
    if (calendarCells.some((c) => c.key === focusedDateKey)) {
      return focusedDateKey;
    }
    const firstInMonth = calendarCells.find((c) => c.inMonth);
    return firstInMonth?.key ?? calendarCells[0]?.key ?? '';
  }, [calendarCells, focusedDateKey]);

  const stepMonth = (delta: number) => {
    const base = parseDateValue(focusedDateKey) ?? new Date(viewYear, viewMonth, 1);
    const nextMonthFirst = new Date(viewYear, viewMonth + delta, 1);
    const lastDay = new Date(
      nextMonthFirst.getFullYear(),
      nextMonthFirst.getMonth() + 1,
      0
    ).getDate();
    const clampedFocused = new Date(
      nextMonthFirst.getFullYear(),
      nextMonthFirst.getMonth(),
      Math.min(base.getDate(), lastDay)
    );
    setViewYear(nextMonthFirst.getFullYear());
    setViewMonth(nextMonthFirst.getMonth());
    setFocusedDateKey(formatDateKey(clampedFocused));
  };

  const handleDayKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    cellKey: string
  ) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onChange(cellKey);
      setOpen(false);
      return;
    }

    const nextKey = getNextCalendarDateKey(cellKey, e.key, e.shiftKey);
    if (!nextKey) return;

    e.preventDefault();
    const nextDate = parseDateValue(nextKey);
    if (nextDate) {
      setViewYear(nextDate.getFullYear());
      setViewMonth(nextDate.getMonth());
    }
    pendingFocusSyncRef.current = true;
    setFocusedDateKey(nextKey);
  };

  const formattedLabel = useMemo(() => {
    if (!value) return '';
    const short = formatShortDateLabel(value, todayKey);
    const parsed = parseDateValue(value);
    if (!parsed) return value;
    if (short === 'Today' || short === 'Tomorrow' || short === 'Yesterday') {
      return `${short} · ${parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
    }
    return parsed.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: parsed.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });
  }, [value, todayKey]);

  return (
    <>
      <div className={`relative inline-flex items-center w-full ${className}`}>
        <button
          ref={triggerRef}
          id={id}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={ariaLabel}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          className={`cadence-control w-full min-h-[40px] pl-3 ${
            value ? 'pr-8' : 'pr-3'
          } py-2 text-sm inline-flex items-center gap-2 text-left transition-colors ${
            disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-blue-400'
          }`}
        >
          <Calendar
            aria-hidden="true"
            className="w-4 h-4 shrink-0 text-slate-400"
          />
          <span
            className={`truncate flex-1 ${
              value ? 'font-medium' : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            {formattedLabel || placeholder}
          </span>
        </button>

        {value && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange(undefined);
              triggerRef.current?.focus();
            }}
            aria-label="Clear date"
            className="absolute right-2 p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700/70 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <PortalPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorEl={triggerRef.current}
        minWidth={280}
        maxWidth={310}
        maxHeight={360}
        role="dialog"
        ariaLabel={ariaLabel}
        trapFocus
        restoreFocusOnClose
        autoFocus={() => dayButtonRefs.current[activeTabKey] ?? null}
      >
        <DateCalendarPanel
          monthHeadingId={monthHeadingId}
          viewYear={viewYear}
          viewMonth={viewMonth}
          value={value}
          todayKey={todayKey}
          activeTabKey={activeTabKey}
          calendarRows={calendarRows}
          onStepMonth={stepMonth}
          onSelectDate={(nextDate) => {
            onChange(nextDate);
            setOpen(false);
          }}
          onFocusDate={setFocusedDateKey}
          onDayKeyDown={handleDayKeyDown}
          dayButtonRefs={dayButtonRefs}
        />
      </PortalPopover>
    </>
  );
};

interface TimePickerFieldProps {
  value?: string; // HH:MM
  onChange: (value?: string) => void;
  timeFormat?: '24h' | '12h';
  placeholder?: string;
  ariaLabel?: string;
  id?: string;
  allowClear?: boolean;
  disabled?: boolean;
  className?: string;
}

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_STEP_5 = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

function formatHourLabel(hour24: string, timeFormat: '24h' | '12h'): string {
  if (timeFormat === '24h') return hour24;
  const h = Number(hour24);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${period}`;
}

export type ParsedTimeInputResult =
  | { ok: true; value: string | undefined }
  | { ok: false; error: string };

export function parseFlexibleTimeInput(
  raw: string,
  allowClear = true
): ParsedTimeInputResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    if (allowClear) {
      return { ok: true, value: undefined };
    }
    return {
      ok: false,
      error: 'Enter a time (e.g. 14:30 or 2:30 PM).',
    };
  }

  const match24 = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(trimmed);
  if (match24) {
    return {
      ok: true,
      value: `${match24[1].padStart(2, '0')}:${match24[2]}`,
    };
  }

  const match12 = /^(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])\.?m\.?$/i.exec(trimmed);
  if (match12) {
    const rawHour = Number(match12[1]);
    const minute = match12[2] ?? '00';
    const isPm = match12[3].toLowerCase() === 'p';
    let hour24 = rawHour % 12;
    if (isPm) hour24 += 12;
    return {
      ok: true,
      value: `${String(hour24).padStart(2, '0')}:${minute}`,
    };
  }

  return {
    ok: false,
    error: 'Enter a valid time (e.g. 14:30 or 2:30 PM).',
  };
}

export function getTimeInputPlaceholder(timeFormat: '24h' | '12h'): string {
  return timeFormat === '12h' ? 'h:mm AM/PM' : 'HH:MM';
}

export interface TimePickerPanelProps {
  timeFormat: '24h' | '12h';
  value?: string;
  selectedHour: string;
  selectedMinute: string;
  allowClear: boolean;
  draftText: string;
  inputError: string | null;
  errorId: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  doneButtonRef?: React.RefObject<HTMLButtonElement | null>;
  onDraftChange: (text: string) => void;
  onInputBlur: (e: React.FocusEvent<HTMLInputElement>) => void;
  onInputKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onApplyTime: (h: string, m: string, closeAfter?: boolean) => void;
  onClear: () => void;
  onDone: () => void;
}

export const TimePickerPanel: React.FC<TimePickerPanelProps> = ({
  timeFormat,
  value,
  selectedHour,
  selectedMinute,
  allowClear,
  draftText,
  inputError,
  errorId,
  inputRef,
  doneButtonRef,
  onDraftChange,
  onInputBlur,
  onInputKeyDown,
  onApplyTime,
  onClear,
  onDone,
}) => (
  <div className="p-2.5 flex flex-col gap-2 min-h-0 flex-1">
    <div className="space-y-1">
      <div className="flex items-center gap-1.5">
        <input
          ref={inputRef}
          type="text"
          value={draftText}
          onChange={(e) => onDraftChange(e.target.value)}
          onBlur={onInputBlur}
          onKeyDown={onInputKeyDown}
          placeholder={getTimeInputPlaceholder(timeFormat)}
          aria-label={
            timeFormat === '12h'
              ? 'Enter time (e.g. 2:30 PM or 14:30)'
              : 'Enter time (e.g. 14:30 or 2:30 PM)'
          }
          aria-invalid={inputError ? true : undefined}
          aria-describedby={inputError ? errorId : undefined}
          className={`cadence-control flex-1 px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none focus:ring-2 ${
            inputError
              ? 'border-rose-500 dark:border-rose-400 focus:ring-rose-500'
              : 'focus:ring-blue-600'
          }`}
        />
        {(['09:00', '14:00', '17:00'] as const).map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => {
              const [ph, pm] = preset.split(':');
              onApplyTime(ph, pm, true);
            }}
            className="cadence-popover-item px-2 py-1.5 rounded-[var(--cadence-radius-sm)] text-[11px] font-mono tabular-nums cursor-pointer"
          >
            {timeFormat === '24h' ? preset : formatTimeShort(preset, '12h').replace(':00 ', '')}
          </button>
        ))}
      </div>
      {inputError && (
        <p
          id={errorId}
          role="alert"
          className="text-[11px] text-rose-600 dark:text-rose-400 leading-snug"
        >
          {inputError}
        </p>
      )}
    </div>

    <div className="grid grid-cols-2 gap-1.5 min-h-0 flex-1">
      <div className="flex flex-col min-h-0">
        <span
          className="text-[10px] font-semibold uppercase tracking-wider px-1.5 pb-1"
          style={{ color: 'var(--cadence-popover-muted)' }}
        >
          Hour
        </span>
        <div className="overflow-y-auto max-h-44 space-y-0.5 pr-0.5">
          {HOURS_24.map((hr) => {
            const active = value ? selectedHour === hr : false;
            return (
              <button
                key={hr}
                type="button"
                onClick={() => onApplyTime(hr, selectedMinute)}
                className={`w-full px-2 py-1.5 rounded-[var(--cadence-radius-sm)] text-xs font-mono tabular-nums text-left cursor-pointer transition-colors ${
                  active ? 'bg-blue-600 text-white font-semibold' : 'cadence-popover-item'
                }`}
              >
                {formatHourLabel(hr, timeFormat)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col min-h-0">
        <span
          className="text-[10px] font-semibold uppercase tracking-wider px-1.5 pb-1"
          style={{ color: 'var(--cadence-popover-muted)' }}
        >
          Min
        </span>
        <div className="overflow-y-auto max-h-44 space-y-0.5 pr-0.5">
          {MINUTES_STEP_5.map((min) => {
            const active = value ? selectedMinute === min : false;
            return (
              <button
                key={min}
                type="button"
                onClick={() => onApplyTime(selectedHour, min, true)}
                className={`w-full px-2 py-1.5 rounded-[var(--cadence-radius-sm)] text-xs font-mono tabular-nums text-left cursor-pointer transition-colors ${
                  active ? 'bg-blue-600 text-white font-semibold' : 'cadence-popover-item'
                }`}
              >
                :{min}
              </button>
            );
          })}
        </div>
      </div>
    </div>

    <div
      className="pt-1.5 border-t flex items-center justify-between gap-2 shrink-0"
      style={{ borderColor: 'var(--cadence-border-subtle)' }}
    >
      {allowClear ? (
        <button
          type="button"
          onClick={onClear}
          className="cadence-popover-item px-2.5 py-1 rounded-[var(--cadence-radius-sm)] text-xs font-medium cursor-pointer"
          style={{ color: 'var(--cadence-popover-muted)' }}
        >
          Clear
        </button>
      ) : (
        <span />
      )}
      <button
        ref={doneButtonRef}
        type="button"
        onClick={onDone}
        className="px-2.5 py-1 rounded-[var(--cadence-radius-sm)] text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
      >
        Done
      </button>
    </div>
  </div>
);

export const TimePickerField: React.FC<TimePickerFieldProps> = ({
  value,
  onChange,
  timeFormat = '24h',
  placeholder = 'Pick time',
  ariaLabel = 'Choose time',
  id,
  allowClear = true,
  disabled = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const doneButtonRef = useRef<HTMLButtonElement>(null);
  const errorId = useId();

  const [selectedHour, selectedMinute] = useMemo(() => {
    if (value && /^\d{2}:\d{2}$/.test(value)) {
      return value.split(':');
    }
    return ['09', '00'];
  }, [value]);

  useEffect(() => {
    if (open) {
      setInputError(null);
      setDraftText(
        value ? (timeFormat === '12h' ? formatTimeShort(value, '12h') : value) : ''
      );
    } else {
      setInputError(null);
    }
  }, [open, value, timeFormat]);

  const applyTime = (h: string, m: string, closeAfter = false) => {
    const next = `${h}:${m}`;
    setInputError(null);
    setDraftText(timeFormat === '12h' ? formatTimeShort(next, '12h') : next);
    onChange(next);
    if (closeAfter) {
      setOpen(false);
    }
  };

  const commitDraftText = (): boolean => {
    const parsed = parseFlexibleTimeInput(draftText, allowClear);
    if (!parsed.ok) {
      setInputError(parsed.error);
      return false;
    }
    setInputError(null);
    onChange(parsed.value);
    return true;
  };

  const displayLabel = value ? formatTimeShort(value, timeFormat) : '';

  return (
    <>
      <div className={`relative inline-flex items-center w-full ${className}`}>
        <button
          ref={triggerRef}
          id={id}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={ariaLabel}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          className={`cadence-control w-full min-h-[40px] pl-3 ${
            value && allowClear ? 'pr-8' : 'pr-3'
          } py-2 text-sm inline-flex items-center gap-2 text-left transition-colors ${
            disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-blue-400'
          }`}
        >
          <Clock aria-hidden="true" className="w-4 h-4 shrink-0 text-slate-400" />
          <span
            className={`truncate flex-1 font-mono tabular-nums ${
              displayLabel ? 'font-medium' : 'font-sans text-slate-400 dark:text-slate-500'
            }`}
          >
            {displayLabel || placeholder}
          </span>
        </button>

        {value && allowClear && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange(undefined);
              triggerRef.current?.focus();
            }}
            aria-label="Clear time"
            className="absolute right-2 p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700/70 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <PortalPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorEl={triggerRef.current}
        minWidth={256}
        maxWidth={290}
        maxHeight={340}
        role="dialog"
        ariaLabel={ariaLabel}
        trapFocus
        restoreFocusOnClose
        autoFocus={() => inputRef.current}
      >
        <TimePickerPanel
          timeFormat={timeFormat}
          value={value}
          selectedHour={selectedHour}
          selectedMinute={selectedMinute}
          allowClear={allowClear}
          draftText={draftText}
          inputError={inputError}
          errorId={errorId}
          inputRef={inputRef}
          doneButtonRef={doneButtonRef}
          onDraftChange={(nextText) => {
            setDraftText(nextText);
            if (inputError) setInputError(null);
          }}
          onInputBlur={(e) => {
            const parsed = parseFlexibleTimeInput(draftText, allowClear);
            if (parsed.ok) {
              setInputError(null);
              onChange(parsed.value);
              return;
            }
            const nextTarget = e.relatedTarget as Node | null;
            const popoverEl = inputRef.current?.closest('[data-portal-popover="true"]');
            if (
              nextTarget &&
              popoverEl?.contains(nextTarget) &&
              nextTarget !== doneButtonRef.current
            ) {
              return;
            }
            setInputError(parsed.error);
          }}
          onInputKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (commitDraftText()) {
                setOpen(false);
              }
            }
          }}
          onApplyTime={applyTime}
          onClear={() => {
            setInputError(null);
            setDraftText('');
            onChange(undefined);
            setOpen(false);
          }}
          onDone={() => {
            if (commitDraftText()) {
              setOpen(false);
            } else {
              inputRef.current?.focus();
            }
          }}
        />
      </PortalPopover>
    </>
  );
};
