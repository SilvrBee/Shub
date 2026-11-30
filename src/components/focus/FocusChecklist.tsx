import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';

export interface FocusMicroStep {
  id: string;
  text: string;
  done: boolean;
}

interface FocusChecklistProps {
  items: FocusMicroStep[];
  onAdd: (text: string) => void;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  onClearDone: () => void;
}

export function FocusChecklist({
  items,
  onAdd,
  onToggle,
  onRemove,
  onClearDone,
}: FocusChecklistProps) {
  const [draft, setDraft] = useState('');
  const doneCount = items.filter((i) => i.done).length;

  const submitDraft = () => {
    const clean = draft.trim();
    if (!clean) return;
    onAdd(clean);
    setDraft('');
  };

  return (
    <div className="pt-3 border-t border-[var(--cadence-border-subtle)] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Session steps
          {items.length > 0 && (
            <span className="ml-1.5 font-mono tabular-nums text-[11px] text-slate-400">
              {doneCount}/{items.length}
            </span>
          )}
        </span>
        {doneCount > 0 && (
          <button
            type="button"
            onClick={onClearDone}
            className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors whitespace-nowrap"
          >
            Clear completed
          </button>
        )}
      </div>

      {items.length > 0 && (
        <ul className="divide-y divide-[var(--cadence-border-subtle)]">
          {items.map((item) => (
            <li
              key={item.id}
              className="group flex items-center justify-between gap-2 py-1.5 text-xs"
            >
              <button
                type="button"
                onClick={() => onToggle(item.id)}
                className="flex items-center gap-2 min-w-0 flex-1 text-left"
              >
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                    item.done
                      ? 'bg-blue-600 dark:bg-blue-500 border-blue-600 dark:border-blue-500 text-white'
                      : 'border-slate-300 dark:border-slate-600 text-transparent group-hover:border-blue-500'
                  }`}
                >
                  <Check className="w-2.5 h-2.5" aria-hidden="true" />
                </span>
                <span
                  className={`truncate transition-colors ${
                    item.done
                      ? 'line-through text-slate-400 dark:text-slate-500'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {item.text}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                aria-label={`Remove step ${item.text}`}
                className="p-0.5 text-slate-400 hover:text-rose-500 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {items.length < 8 && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            maxLength={120}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submitDraft();
              }
            }}
            placeholder="Add a concrete step for this block..."
            aria-label="Add session micro-step"
            className="flex-1 px-2.5 py-1.5 rounded-md text-xs bg-[var(--cadence-bg-input)] border border-[var(--cadence-border-color)] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
          />
          <button
            type="button"
            onClick={submitDraft}
            disabled={!draft.trim()}
            aria-label="Add step"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      )}
    </div>
  );
}
