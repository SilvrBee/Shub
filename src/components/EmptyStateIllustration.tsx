import { ComponentType, ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  CalendarClock,
  CalendarRange,
  ClipboardList,
  Cloud,
  Compass,
  FileBarChart2,
  FileText,
  HeartPulse,
  Target,
  Timer,
  Wallet,
} from 'lucide-react';
import { useIsDoodleTheme } from '../hooks/useCadenceStyle';
import { DoodleEmptyScene } from './DoodleKit';

export type EmptyIllustrationKind =
  | 'tasks'
  | 'planner'
  | 'schedule'
  | 'focus'
  | 'habits'
  | 'notes'
  | 'workspace'
  | 'journal'
  | 'body'
  | 'money'
  | 'life'
  | 'vision'
  | 'stats'
  | 'reports';

interface EmptyStateIllustrationProps {
  kind: EmptyIllustrationKind;
  title?: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}

const LINE_ICON_BY_KIND: Record<
  EmptyIllustrationKind,
  ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  tasks: ClipboardList,
  planner: CalendarRange,
  schedule: CalendarClock,
  focus: Timer,
  habits: CalendarCheck2,
  notes: FileText,
  workspace: Cloud,
  journal: BookOpen,
  body: HeartPulse,
  money: Wallet,
  life: Compass,
  vision: Target,
  stats: BarChart3,
  reports: FileBarChart2,
};

export function EmptyStateLineIcon({
  kind,
  compact = false,
}: {
  kind: EmptyIllustrationKind;
  compact?: boolean;
}) {
  const Icon = LINE_ICON_BY_KIND[kind] ?? ClipboardList;

  return (
    <div
      aria-hidden="true"
      className={`mx-auto flex items-center justify-center border ${
        compact ? 'w-11 h-11' : 'w-12 h-12'
      }`}
      style={{
        borderRadius: 'var(--cadence-radius-md)',
        borderColor: 'var(--cadence-border-color)',
        backgroundColor: 'var(--cadence-bg-input)',
        color: 'var(--cadence-area-muted)',
      }}
    >
      <Icon className={compact ? 'w-5 h-5' : 'w-6 h-6'} strokeWidth={1.5} />
    </div>
  );
}

export function EmptyStateIllustration({
  kind,
  title,
  description,
  action,
  compact = false,
}: EmptyStateIllustrationProps) {
  const isDoodle = useIsDoodleTheme();

  return (
    <div
      className={`text-center flex flex-col items-center justify-center ${
        compact ? 'px-5 py-8' : 'px-6 py-12'
      }`}
    >
      <div
        className={
          title || description || action
            ? isDoodle
              ? compact
                ? 'mb-3 scale-90'
                : 'mb-4'
              : compact
                ? 'mb-3'
                : 'mb-3.5'
            : ''
        }
      >
        {isDoodle ? (
          <DoodleEmptyScene kind={kind} />
        ) : (
          <EmptyStateLineIcon kind={kind} compact={compact} />
        )}
      </div>
      {title && (
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 text-balance">
          {title}
        </p>
      )}
      {description && (
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
