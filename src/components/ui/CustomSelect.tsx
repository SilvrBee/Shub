import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { PortalPopover } from './PortalPopover';

export interface CustomSelectOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  color?: string;
  description?: string;
  keywords?: string;
  disabled?: boolean;
}

export interface CustomSelectFooterAction {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
}

interface CustomSelectProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: CustomSelectOption<T>[];
  placeholder?: string;
  prefixLabel?: string;
  ariaLabel?: string;
  id?: string;
  size?: 'sm' | 'md';
  searchable?: boolean;
  searchPlaceholder?: string;
  footerAction?: CustomSelectFooterAction;
  disabled?: boolean;
  align?: 'start' | 'end';
  matchTriggerWidth?: boolean;
  minPopoverWidth?: number;
  className?: string;
}

export type InitialHighlightEdge = 'selected-or-first' | 'selected-or-last' | 'first' | 'last';

export function filterSelectOptions<T extends string>(
  options: CustomSelectOption<T>[],
  searchQuery: string
): CustomSelectOption<T>[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return options;
  return options.filter((opt) => {
    const hay = `${opt.label} ${opt.description ?? ''} ${opt.keywords ?? ''}`.toLowerCase();
    return hay.includes(q);
  });
}

export function getEdgeOptionIndex<T extends string>(
  options: CustomSelectOption<T>[],
  edge: 'first' | 'last'
): number {
  if (edge === 'first') {
    return options.findIndex((o) => !o.disabled);
  }
  for (let i = options.length - 1; i >= 0; i -= 1) {
    if (!options[i]?.disabled) return i;
  }
  return -1;
}

export function getInitialHighlightIndex<T extends string>(
  options: CustomSelectOption<T>[],
  value: T,
  edge: InitialHighlightEdge = 'selected-or-first'
): number {
  if (edge === 'first') return Math.max(0, getEdgeOptionIndex(options, 'first'));
  if (edge === 'last') return Math.max(0, getEdgeOptionIndex(options, 'last'));
  const currentIdx = options.findIndex((o) => o.value === value && !o.disabled);
  if (currentIdx >= 0) return currentIdx;
  return Math.max(
    0,
    getEdgeOptionIndex(options, edge === 'selected-or-last' ? 'last' : 'first')
  );
}

export function getNextOptionIndex<T extends string>(
  options: CustomSelectOption<T>[],
  currentIndex: number,
  delta: 1 | -1
): number {
  if (options.length === 0) return -1;
  let next = currentIndex >= 0 && currentIndex < options.length ? currentIndex : delta > 0 ? -1 : 0;
  for (let i = 0; i < options.length; i += 1) {
    next = (next + delta + options.length) % options.length;
    if (!options[next]?.disabled) {
      return next;
    }
  }
  return -1;
}

export function findTypeaheadIndex<T extends string>(
  options: CustomSelectOption<T>[],
  buffer: string,
  currentIndex = -1
): number {
  const query = buffer.trim().toLowerCase();
  if (!query || options.length === 0) return -1;

  const start = currentIndex >= 0 ? currentIndex : 0;
  for (let offset = 0; offset < options.length; offset += 1) {
    const idx = (start + offset) % options.length;
    const opt = options[idx];
    if (!opt?.disabled && opt.label.toLowerCase().startsWith(query)) {
      return idx;
    }
  }

  // Fallback for repeated single character cycling (e.g. pressing "d" twice)
  if (query.length > 1 && new Set(query.split('')).size === 1) {
    const ch = query[0];
    const nextStart = currentIndex >= 0 ? (currentIndex + 1) % options.length : 0;
    for (let offset = 0; offset < options.length; offset += 1) {
      const idx = (nextStart + offset) % options.length;
      const opt = options[idx];
      if (!opt?.disabled && opt.label.toLowerCase().startsWith(ch)) {
        return idx;
      }
    }
  }

  return -1;
}

export interface CustomSelectListboxPanelProps<T extends string = string> {
  listboxId: string;
  ariaLabel?: string;
  placeholder: string;
  showSearch: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchPlaceholder: string;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  activeDescendantId?: string;
  filteredOptions: CustomSelectOption<T>[];
  value: T;
  highlightedIndex: number;
  onHighlightIndex: (idx: number) => void;
  onSelectOption: (opt: CustomSelectOption<T>) => void;
  optionRefs?: React.MutableRefObject<Array<HTMLButtonElement | null>>;
  footerAction?: CustomSelectFooterAction;
  onFooterActionClick?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
}

export function CustomSelectListboxPanel<T extends string = string>({
  listboxId,
  ariaLabel,
  placeholder,
  showSearch,
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  searchInputRef,
  activeDescendantId,
  filteredOptions,
  value,
  highlightedIndex,
  onHighlightIndex,
  onSelectOption,
  optionRefs,
  footerAction,
  onFooterActionClick,
  onKeyDown,
}: CustomSelectListboxPanelProps<T>) {
  const resolvedSearchAriaLabel =
    searchPlaceholder && searchPlaceholder.trim()
      ? searchPlaceholder
      : `Search ${ariaLabel || 'options'}`;

  return (
    <div onKeyDown={onKeyDown} className="flex flex-col min-h-0 flex-1">
      {showSearch && (
        <div
          className="p-2 border-b shrink-0"
          style={{ borderColor: 'var(--cadence-border-subtle)' }}
        >
          <div className="relative">
            <Search
              aria-hidden="true"
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 cadence-text-muted pointer-events-none"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={resolvedSearchAriaLabel}
              aria-controls={listboxId}
              aria-activedescendant={activeDescendantId}
              className="cadence-control w-full pl-8 pr-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      )}

      <div
        id={listboxId}
        role="listbox"
        aria-label={ariaLabel || placeholder}
        className="overflow-y-auto p-1.5 space-y-0.5 flex-1 min-h-0"
      >
        {filteredOptions.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs cadence-text-muted">
            No matching options
          </p>
        ) : (
          filteredOptions.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightedIndex;
            return (
              <button
                key={opt.value}
                id={`${listboxId}-option-${idx}`}
                ref={(el) => {
                  if (optionRefs) optionRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={isSelected}
                disabled={opt.disabled}
                data-highlighted={isHighlighted ? 'true' : 'false'}
                onMouseEnter={() => onHighlightIndex(idx)}
                onClick={() => onSelectOption(opt)}
                className={`cadence-popover-item w-full flex items-center justify-between gap-2.5 px-2.5 py-2 text-left rounded-[var(--cadence-radius-sm)] text-sm transition-colors ${
                  opt.disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                } ${isSelected ? 'font-semibold' : 'font-normal'}`}
              >
                <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                  {opt.color && (
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: opt.color }}
                    />
                  )}
                  {opt.icon && (
                    <span
                      className="shrink-0 inline-flex items-center"
                      style={opt.color ? { color: opt.color } : undefined}
                    >
                      {opt.icon}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{opt.label}</span>
                    {opt.description && (
                      <span
                        className="block text-[11px] truncate"
                        style={{ color: 'var(--cadence-popover-muted)' }}
                      >
                        {opt.description}
                      </span>
                    )}
                  </span>
                </span>
                {isSelected && (
                  <Check
                    aria-hidden="true"
                    className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400"
                  />
                )}
              </button>
            );
          })
        )}
      </div>

      {footerAction && (
        <div
          className="p-1.5 border-t shrink-0"
          style={{ borderColor: 'var(--cadence-border-subtle)' }}
        >
          <button
            type="button"
            onClick={onFooterActionClick}
            className="cadence-popover-item w-full flex items-center gap-2 px-2.5 py-2 rounded-[var(--cadence-radius-sm)] text-xs font-medium text-blue-600 dark:text-blue-400 transition-colors cursor-pointer"
          >
            {footerAction.icon && <span className="shrink-0">{footerAction.icon}</span>}
            <span className="truncate">{footerAction.label}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export function CustomSelect<T extends string = string>({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  prefixLabel,
  ariaLabel,
  id,
  size = 'md',
  searchable,
  searchPlaceholder = 'Search...',
  footerAction,
  disabled = false,
  align = 'start',
  matchTriggerWidth = true,
  minPopoverWidth = 190,
  className = '',
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const openedViaKeyboardRef = useRef(false);
  const initialEdgeRef = useRef<InitialHighlightEdge>('selected-or-first');
  const prevOpenRef = useRef(false);
  const prevSearchRef = useRef('');
  const typeaheadRef = useRef<{ buffer: string; timer: number | null }>({
    buffer: '',
    timer: null,
  });

  const generatedId = useId();
  const listboxId = `${id || generatedId}-listbox`;

  const showSearch = searchable ?? options.length >= 7;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filteredOptions = useMemo(
    () => filterSelectOptions(options, searchQuery),
    [options, searchQuery]
  );

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;

    if (!open) {
      setSearchQuery('');
      prevSearchRef.current = '';
      initialEdgeRef.current = 'selected-or-first';
      return;
    }

    if (!wasOpen) {
      setHighlightedIndex(
        getInitialHighlightIndex(filteredOptions, value, initialEdgeRef.current)
      );
      prevSearchRef.current = searchQuery;
      return;
    }

    if (prevSearchRef.current !== searchQuery) {
      prevSearchRef.current = searchQuery;
      setHighlightedIndex(getInitialHighlightIndex(filteredOptions, value, 'first'));
      return;
    }

    if (highlightedIndex >= filteredOptions.length) {
      setHighlightedIndex(Math.max(0, getEdgeOptionIndex(filteredOptions, 'first')));
    }
  }, [open, filteredOptions, searchQuery, value, highlightedIndex]);

  useEffect(() => {
    if (!open) return;
    if (showSearch && !openedViaKeyboardRef.current) {
      const idRaf = window.requestAnimationFrame(() => {
        searchInputRef.current?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(idRaf);
    }
    return undefined;
  }, [open, showSearch]);

  useEffect(() => {
    if (!open) return;
    const node = optionRefs.current[highlightedIndex];
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex, open]);

  useEffect(() => {
    return () => {
      if (typeaheadRef.current.timer !== null) {
        window.clearTimeout(typeaheadRef.current.timer);
      }
    };
  }, []);

  const getOptionId = (idx: number) => `${listboxId}-option-${idx}`;
  const highlightedOption = open ? filteredOptions[highlightedIndex] : undefined;
  const activeDescendantId =
    open && highlightedOption && !highlightedOption.disabled
      ? getOptionId(highlightedIndex)
      : undefined;

  const closeAndKeepTriggerFocus = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const selectOption = (opt: CustomSelectOption<T>) => {
    if (opt.disabled) return;
    onChange(opt.value);
    closeAndKeepTriggerFocus();
  };

  const moveHighlight = (delta: 1 | -1) => {
    const next = getNextOptionIndex(filteredOptions, highlightedIndex, delta);
    if (next >= 0) {
      setHighlightedIndex(next);
    }
  };

  const jumpToEdge = (edge: 'first' | 'last') => {
    const targetIdx = getEdgeOptionIndex(filteredOptions, edge);
    if (targetIdx >= 0) {
      setHighlightedIndex(targetIdx);
    }
  };

  const handleTypeahead = (char: string) => {
    const state = typeaheadRef.current;
    if (state.timer !== null) window.clearTimeout(state.timer);
    state.buffer += char.toLowerCase();
    state.timer = window.setTimeout(() => {
      state.buffer = '';
    }, 500);

    const list = open ? filteredOptions : options;
    const closedStart = Math.max(
      0,
      options.findIndex((opt) => opt.value === value && !opt.disabled)
    );
    const matchIdx = findTypeaheadIndex(list, state.buffer, open ? highlightedIndex : closedStart);
    if (matchIdx >= 0) {
      if (open) {
        setHighlightedIndex(matchIdx);
      } else {
        onChange(list[matchIdx].value);
      }
    }
  };

  const openFromKeyboard = (edge: InitialHighlightEdge) => {
    openedViaKeyboardRef.current = true;
    initialEdgeRef.current = edge;
    setOpen(true);
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openFromKeyboard('selected-or-first');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        openFromKeyboard('selected-or-last');
      } else if (e.key === 'Home') {
        e.preventDefault();
        openFromKeyboard('first');
      } else if (e.key === 'End') {
        e.preventDefault();
        openFromKeyboard('last');
      } else if (!showSearch && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleTypeahead(e.key);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveHighlight(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveHighlight(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      jumpToEdge('first');
    } else if (e.key === 'End') {
      e.preventDefault();
      jumpToEdge('last');
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const target = filteredOptions[highlightedIndex];
      if (target && !target.disabled) {
        selectOption(target);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeAndKeepTriggerFocus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    } else if (!showSearch && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      handleTypeahead(e.key);
    }
  };

  const handlePopoverKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const isInSearchInput = e.target === searchInputRef.current;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveHighlight(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveHighlight(-1);
    } else if (e.key === 'Home') {
      if (isInSearchInput) return;
      e.preventDefault();
      jumpToEdge('first');
    } else if (e.key === 'End') {
      if (isInSearchInput) return;
      e.preventDefault();
      jumpToEdge('last');
    } else if (e.key === 'Enter') {
      if (e.target instanceof HTMLButtonElement) return;
      const target = filteredOptions[highlightedIndex];
      if (target && !target.disabled) {
        e.preventDefault();
        selectOption(target);
      }
    } else if (e.key === ' ') {
      if (isInSearchInput || e.target instanceof HTMLButtonElement) return;
      const target = filteredOptions[highlightedIndex];
      if (target && !target.disabled) {
        e.preventDefault();
        selectOption(target);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeAndKeepTriggerFocus();
    } else if (e.key === 'Tab') {
      setOpen(false);
      triggerRef.current?.focus();
    } else if (!showSearch && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      handleTypeahead(e.key);
    }
  };

  const sizeClasses =
    size === 'sm'
      ? 'min-h-[34px] px-2.5 py-1.5 text-xs gap-1.5'
      : 'min-h-[40px] px-3 py-2 text-sm gap-2';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeDescendantId}
        aria-label={ariaLabel}
        disabled={disabled}
        onPointerDown={() => {
          openedViaKeyboardRef.current = false;
        }}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`cadence-control inline-flex items-center justify-between text-left transition-colors ${sizeClasses} ${
          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-blue-400'
        } ${className}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0 flex-1">
          {selectedOption?.color && (
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: selectedOption.color }}
            />
          )}
          {selectedOption?.icon && (
            <span className="shrink-0 inline-flex items-center" style={selectedOption.color ? { color: selectedOption.color } : undefined}>
              {selectedOption.icon}
            </span>
          )}
          {prefixLabel && (
            <span className="text-slate-500 dark:text-slate-400 shrink-0 font-normal">
              {prefixLabel}
            </span>
          )}
          <span className="truncate font-medium">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`w-4 h-4 shrink-0 cadence-text-muted transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <PortalPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorEl={triggerRef.current}
        align={align}
        matchAnchorWidth={matchTriggerWidth}
        minWidth={minPopoverWidth}
        maxWidth={340}
        maxHeight={320}
        trapFocus={false}
        autoFocus={false}
        restoreFocusOnClose={false}
      >
        <CustomSelectListboxPanel
          listboxId={listboxId}
          ariaLabel={ariaLabel}
          placeholder={placeholder}
          showSearch={showSearch}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder={searchPlaceholder}
          searchInputRef={searchInputRef}
          activeDescendantId={activeDescendantId}
          filteredOptions={filteredOptions}
          value={value}
          highlightedIndex={highlightedIndex}
          onHighlightIndex={setHighlightedIndex}
          onSelectOption={selectOption}
          optionRefs={optionRefs}
          footerAction={footerAction}
          onFooterActionClick={() => {
            setOpen(false);
            footerAction?.onClick();
          }}
          onKeyDown={handlePopoverKeyDown}
        />
      </PortalPopover>
    </>
  );
}
