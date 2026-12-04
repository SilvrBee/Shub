import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  CustomSelect,
  CustomSelectListboxPanel,
  CustomSelectOption,
  filterSelectOptions,
  findTypeaheadIndex,
  getEdgeOptionIndex,
  getInitialHighlightIndex,
  getNextOptionIndex,
} from '../ui/CustomSelect';
import {
  DateCalendarPanel,
  DatePickerField,
  TimePickerField,
  TimePickerPanel,
  getCalendarGridCells,
  getNextCalendarDateKey,
  getTimeInputPlaceholder,
  parseFlexibleTimeInput,
} from '../ui/CustomDateTimePicker';
import {
  getFocusablePopoverElements,
  resolveNextTabTarget,
} from '../ui/PortalPopover';

const FOUR_OPTIONS: CustomSelectOption[] = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'blocked', label: 'Blocked', disabled: true },
  { value: 'done', label: 'Done' },
];

const LONG_OPTIONS: CustomSelectOption[] = [
  { value: 'cat-1', label: 'Alpha Work', keywords: 'deep focus' },
  { value: 'cat-2', label: 'Beta Study', description: 'Course notes' },
  { value: 'cat-3', label: 'Bravo Reading' },
  { value: 'cat-4', label: 'Delta Errands' },
  { value: 'cat-5', label: 'Echo Fitness' },
  { value: 'cat-6', label: 'Foxtrot Finance' },
  { value: 'cat-7', label: 'Gamma Admin' },
  { value: 'cat-8', label: 'Hotel Travel' },
];

describe('CustomSelect ARIA and keyboard helpers', () => {
  it('renders WAI-ARIA combobox trigger attributes for a 4-option dropdown', () => {
    const html = renderToStaticMarkup(
      <CustomSelect
        id="status-select"
        ariaLabel="Task status"
        value="in_progress"
        onChange={vi.fn()}
        options={FOUR_OPTIONS}
      />
    );

    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="Task status"');
    expect(html).toContain('In Progress');
    expect(html).not.toContain('aria-controls=');
  });

  it('renders listbox, options, aria-selected, and active highlight without search box for < 7 options', () => {
    const html = renderToStaticMarkup(
      <CustomSelectListboxPanel
        listboxId="status-listbox"
        ariaLabel="Task status"
        placeholder="Select..."
        showSearch={false}
        searchQuery=""
        onSearchChange={vi.fn()}
        searchPlaceholder="Search..."
        activeDescendantId="status-listbox-option-3"
        filteredOptions={FOUR_OPTIONS}
        value="in_progress"
        highlightedIndex={3}
        onHighlightIndex={vi.fn()}
        onSelectOption={vi.fn()}
      />
    );

    expect(html).toContain('role="listbox"');
    expect(html).toContain('id="status-listbox"');
    expect(html).not.toContain('<input');
    expect(html.match(/role="option"/g)).toHaveLength(4);
    expect(html).toContain('id="status-listbox-option-1"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('id="status-listbox-option-3"');
    expect(html).toContain('data-highlighted="true"');
  });

  it('navigates 4-option list with ArrowDown/Up, Home/End, and skips disabled options', () => {
    expect(getInitialHighlightIndex(FOUR_OPTIONS, 'in_progress', 'selected-or-first')).toBe(1);
    expect(getInitialHighlightIndex(FOUR_OPTIONS, 'missing', 'selected-or-last')).toBe(3);
    expect(getInitialHighlightIndex(FOUR_OPTIONS, 'in_progress', 'first')).toBe(0);
    expect(getInitialHighlightIndex(FOUR_OPTIONS, 'in_progress', 'last')).toBe(3);

    // Skips disabled index 2 ('blocked') going down and wraps cleanly
    expect(getNextOptionIndex(FOUR_OPTIONS, 1, 1)).toBe(3);
    expect(getNextOptionIndex(FOUR_OPTIONS, 3, 1)).toBe(0);
    expect(getNextOptionIndex(FOUR_OPTIONS, 0, -1)).toBe(3);
    expect(getNextOptionIndex(FOUR_OPTIONS, 3, -1)).toBe(1);

    expect(getEdgeOptionIndex(FOUR_OPTIONS, 'first')).toBe(0);
    expect(getEdgeOptionIndex(FOUR_OPTIONS, 'last')).toBe(3);
  });

  it('supports single-letter and repeated-letter typeahead navigation', () => {
    expect(findTypeaheadIndex(FOUR_OPTIONS, 'd', 0)).toBe(3);
    expect(findTypeaheadIndex(FOUR_OPTIONS, 'i', 0)).toBe(1);
    // Disabled option ('Blocked') is skipped
    expect(findTypeaheadIndex(FOUR_OPTIONS, 'b', 0)).toBe(-1);

    // Repeated single letter cycles among matching options
    expect(findTypeaheadIndex(LONG_OPTIONS, 'b', 0)).toBe(1); // Beta Study
    expect(findTypeaheadIndex(LONG_OPTIONS, 'bb', 1)).toBe(2); // Bravo Reading
    expect(findTypeaheadIndex(LONG_OPTIONS, 'bb', 2)).toBe(1); // wraps back to Beta Study
  });

  it('renders accessible search input linked to listbox and active option for >= 7 options', () => {
    const filtered = filterSelectOptions(LONG_OPTIONS, 'b');
    expect(filtered.map((o) => o.value)).toEqual(['cat-2', 'cat-3']);

    const html = renderToStaticMarkup(
      <CustomSelectListboxPanel
        listboxId="long-listbox"
        ariaLabel="Category"
        placeholder="Pick category"
        showSearch={true}
        searchQuery="b"
        onSearchChange={vi.fn()}
        searchPlaceholder="Search categories..."
        activeDescendantId="long-listbox-option-1"
        filteredOptions={filtered}
        value="cat-2"
        highlightedIndex={1}
        onHighlightIndex={vi.fn()}
        onSelectOption={vi.fn()}
      />
    );

    expect(html).toContain('<input');
    expect(html).toContain('aria-label="Search categories..."');
    expect(html).toContain('aria-controls="long-listbox"');
    expect(html).toContain('aria-activedescendant="long-listbox-option-1"');
    expect(html).toContain('id="long-listbox-option-1"');
    expect(html.match(/role="option"/g)).toHaveLength(2);
  });

  it('filters by keywords and description and resolves empty search safely', () => {
    expect(filterSelectOptions(LONG_OPTIONS, 'deep focus').map((o) => o.value)).toEqual(['cat-1']);
    expect(filterSelectOptions(LONG_OPTIONS, 'course notes').map((o) => o.value)).toEqual(['cat-2']);

    const none = filterSelectOptions(LONG_OPTIONS, 'zzzz');
    expect(none).toHaveLength(0);
    expect(getNextOptionIndex(none, 0, 1)).toBe(-1);
  });
});

describe('PortalPopover focus-trap and Tab wrapping helpers', () => {
  function makeStubEl(attrs: Record<string, string | boolean> = {}): HTMLElement {
    return {
      hasAttribute: (name: string) => Boolean(attrs[name]),
      getAttribute: (name: string) =>
        typeof attrs[name] === 'string' ? (attrs[name] as string) : null,
    } as unknown as HTMLElement;
  }

  function makeStubContainer(items: HTMLElement[]): HTMLElement {
    const set = new Set(items);
    return {
      querySelectorAll: () => items,
      contains: (node: unknown) => set.has(node as HTMLElement),
    } as unknown as HTMLElement;
  }

  it('filters disabled and aria-hidden elements and wraps Tab / Shift+Tab at boundaries', () => {
    const first = makeStubEl();
    const disabledBtn = makeStubEl({ disabled: true });
    const hiddenBtn = makeStubEl({ 'aria-hidden': 'true' });
    const middle = makeStubEl();
    const last = makeStubEl();
    const container = makeStubContainer([first, disabledBtn, hiddenBtn, middle, last]);

    const focusables = getFocusablePopoverElements(container);
    expect(focusables).toEqual([first, middle, last]);

    expect(resolveNextTabTarget(container, last, false)).toBe(first);
    expect(resolveNextTabTarget(container, first, true)).toBe(last);
    expect(resolveNextTabTarget(container, middle, false)).toBeNull();
    expect(resolveNextTabTarget(container, middle, true)).toBeNull();

    const outside = makeStubEl();
    expect(resolveNextTabTarget(container, outside, false)).toBe(first);
    expect(resolveNextTabTarget(container, outside, true)).toBe(last);
  });
});

describe('DatePickerField calendar grid ARIA and keyboard navigation', () => {
  it('renders dialog trigger and clear button labels cleanly', () => {
    const html = renderToStaticMarkup(
      <DatePickerField
        id="due-date"
        ariaLabel="Due date"
        value="2026-04-15"
        onChange={vi.fn()}
      />
    );

    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="Due date"');
    expect(html).toContain('aria-label="Clear date"');
  });

  it('renders semantic calendar grid with roving tabIndex, aria-selected, aria-current, and live heading', () => {
    const cells = getCalendarGridCells(2026, 3); // April 2026
    const rows = Array.from({ length: 6 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
    const noop = vi.fn();

    const html = renderToStaticMarkup(
      <DateCalendarPanel
        monthHeadingId="cal-month-heading"
        viewYear={2026}
        viewMonth={3}
        value="2026-04-15"
        todayKey="2026-04-10"
        activeTabKey="2026-04-15"
        calendarRows={rows}
        onStepMonth={noop}
        onSelectDate={noop}
        onFocusDate={noop}
        onDayKeyDown={noop}
      />
    );

    expect(html).toContain('id="cal-month-heading"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('April 2026');
    expect(html).toContain('role="grid"');
    expect(html).toContain('aria-labelledby="cal-month-heading"');
    expect(html.match(/role="columnheader"/g)).toHaveLength(7);
    expect(html.match(/role="gridcell"/g)).toHaveLength(42);
    expect(html.match(/tabindex="0"/gi)).toHaveLength(1);
    expect(html.match(/tabindex="-1"/gi)).toHaveLength(41);
    expect(html).toContain('data-date="2026-04-15" tabindex="0"');
    expect(html).toContain('data-date="2026-04-10"');
    expect(html).toContain('aria-current="date"');
    expect(html).toContain('aria-selected="true"');
  });

  it('computes next focused date across arrows, Home/End, PageUp/PageDown, and Shift+PageUp/PageDown', () => {
    // April 15, 2026 is a Wednesday
    expect(getNextCalendarDateKey('2026-04-15', 'ArrowRight')).toBe('2026-04-16');
    expect(getNextCalendarDateKey('2026-04-15', 'ArrowLeft')).toBe('2026-04-14');
    expect(getNextCalendarDateKey('2026-04-15', 'ArrowDown')).toBe('2026-04-22');
    expect(getNextCalendarDateKey('2026-04-15', 'ArrowUp')).toBe('2026-04-08');
    expect(getNextCalendarDateKey('2026-04-15', 'Home')).toBe('2026-04-12'); // Sunday
    expect(getNextCalendarDateKey('2026-04-15', 'End')).toBe('2026-04-18'); // Saturday

    // Cross-month and cross-year rollovers
    expect(getNextCalendarDateKey('2026-04-30', 'ArrowRight')).toBe('2026-05-01');
    expect(getNextCalendarDateKey('2026-01-01', 'ArrowLeft')).toBe('2025-12-31');

    // Month & year jumps with end-of-month clamping
    expect(getNextCalendarDateKey('2026-01-31', 'PageDown')).toBe('2026-02-28');
    expect(getNextCalendarDateKey('2024-01-31', 'PageDown')).toBe('2024-02-29');
    expect(getNextCalendarDateKey('2026-03-31', 'PageUp')).toBe('2026-02-28');
    expect(getNextCalendarDateKey('2024-02-29', 'PageDown', true)).toBe('2025-02-28');
    expect(getNextCalendarDateKey('2024-02-29', 'PageUp', true)).toBe('2023-02-28');

    expect(getNextCalendarDateKey('2026-04-15', 'Tab')).toBeNull();
  });
});

describe('TimePickerField flexible input, placeholders, and error states', () => {
  it('parses both 24-hour and 12-hour strings regardless of display timeFormat', () => {
    expect(parseFlexibleTimeInput('14:30')).toEqual({ ok: true, value: '14:30' });
    expect(parseFlexibleTimeInput('9:05')).toEqual({ ok: true, value: '09:05' });
    expect(parseFlexibleTimeInput('00:00')).toEqual({ ok: true, value: '00:00' });
    expect(parseFlexibleTimeInput('23:59')).toEqual({ ok: true, value: '23:59' });

    expect(parseFlexibleTimeInput('2:30 PM')).toEqual({ ok: true, value: '14:30' });
    expect(parseFlexibleTimeInput('2:30pm')).toEqual({ ok: true, value: '14:30' });
    expect(parseFlexibleTimeInput('2:30 p.m.')).toEqual({ ok: true, value: '14:30' });
    expect(parseFlexibleTimeInput('12:00 AM')).toEqual({ ok: true, value: '00:00' });
    expect(parseFlexibleTimeInput('12:00 PM')).toEqual({ ok: true, value: '12:00' });
    expect(parseFlexibleTimeInput('9pm')).toEqual({ ok: true, value: '21:00' });
    expect(parseFlexibleTimeInput('11:15 am')).toEqual({ ok: true, value: '11:15' });

    expect(parseFlexibleTimeInput('   ', true)).toEqual({ ok: true, value: undefined });
    expect(parseFlexibleTimeInput('   ', false).ok).toBe(false);

    expect(parseFlexibleTimeInput('25:00').ok).toBe(false);
    expect(parseFlexibleTimeInput('14:65').ok).toBe(false);
    expect(parseFlexibleTimeInput('13:30 PM').ok).toBe(false);
    expect(parseFlexibleTimeInput('0:30 AM').ok).toBe(false);
    expect(parseFlexibleTimeInput('not a time').ok).toBe(false);
  });

  it('uses format-appropriate placeholders instead of hardcoded HH:MM (24h)', () => {
    expect(getTimeInputPlaceholder('24h')).toBe('HH:MM');
    expect(getTimeInputPlaceholder('12h')).toBe('h:mm AM/PM');

    const html12 = renderToStaticMarkup(
      <TimePickerPanel
        timeFormat="12h"
        value="14:30"
        selectedHour="14"
        selectedMinute="30"
        allowClear={true}
        draftText="2:30 PM"
        inputError={null}
        errorId="time-err"
        onDraftChange={vi.fn()}
        onInputBlur={vi.fn()}
        onInputKeyDown={vi.fn()}
        onApplyTime={vi.fn()}
        onClear={vi.fn()}
        onDone={vi.fn()}
      />
    );
    expect(html12).toContain('placeholder="h:mm AM/PM"');
    expect(html12).not.toContain('HH:MM (24h)');

    const html24 = renderToStaticMarkup(
      <TimePickerPanel
        timeFormat="24h"
        value="14:30"
        selectedHour="14"
        selectedMinute="30"
        allowClear={true}
        draftText="14:30"
        inputError={null}
        errorId="time-err"
        onDraftChange={vi.fn()}
        onInputBlur={vi.fn()}
        onInputKeyDown={vi.fn()}
        onApplyTime={vi.fn()}
        onClear={vi.fn()}
        onDone={vi.fn()}
      />
    );
    expect(html24).toContain('placeholder="HH:MM"');
    expect(html24).not.toContain('HH:MM (24h)');
  });

  it('renders inline alert, aria-invalid, and aria-describedby when time input is invalid', () => {
    const triggerHtml = renderToStaticMarkup(
      <TimePickerField
        id="start-time"
        ariaLabel="Start time"
        timeFormat="12h"
        value="14:30"
        onChange={vi.fn()}
      />
    );
    expect(triggerHtml).toContain('aria-haspopup="dialog"');
    expect(triggerHtml).toContain('aria-expanded="false"');
    expect(triggerHtml).toContain('aria-label="Start time"');
    expect(triggerHtml).toContain('2:30 PM');

    const errorHtml = renderToStaticMarkup(
      <TimePickerPanel
        timeFormat="12h"
        value="14:30"
        selectedHour="14"
        selectedMinute="30"
        allowClear={true}
        draftText="99:99"
        inputError="Enter a valid time (e.g. 14:30 or 2:30 PM)."
        errorId="time-input-err"
        onDraftChange={vi.fn()}
        onInputBlur={vi.fn()}
        onInputKeyDown={vi.fn()}
        onApplyTime={vi.fn()}
        onClear={vi.fn()}
        onDone={vi.fn()}
      />
    );

    expect(errorHtml).toContain('value="99:99"');
    expect(errorHtml).toContain('aria-invalid="true"');
    expect(errorHtml).toContain('aria-describedby="time-input-err"');
    expect(errorHtml).toContain('id="time-input-err"');
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain('Enter a valid time (e.g. 14:30 or 2:30 PM).');
  });
});
