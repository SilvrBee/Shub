import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { getTodayKey } from '../../data/initialData';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_AREA_SETTINGS,
  DEFAULT_BODY_SETTINGS,
  DEFAULT_LIFE_PROFILE,
  DEFAULT_MONEY_SETTINGS,
  DashboardView,
  FocusSession,
  HabitItem,
  JournalDocConnection,
  LifeAreaId,
  MoneySavingsGoal,
  PlannerBlock,
  TaskItem,
  TaskPriority,
} from '../../types/dashboard';
import { AreaPulseResult } from '../../utils/lifeUtils';
import { CustomCheckbox } from '../ui/CustomCheckbox';
import { AreaDetailView } from '../AreaDetailView';
import { BodyView } from '../BodyView';
import { FocusView } from '../FocusView';
import { HabitsView } from '../HabitsView';
import { HomeView } from '../HomeView';
import { JournalView } from '../JournalView';
import { MoneyView } from '../MoneyView';
import { SettingsView } from '../SettingsView';
import { Sidebar } from '../Sidebar';
import { StatsForest } from '../StatsForest';
import { StatsView } from '../StatsView';
import { TaskModal } from '../TaskModal';
import { TasksView } from '../TasksView';

function readComponentSource(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), 'src/components', relPath), 'utf8');
}

describe('CustomCheckbox accessible names and descriptions', () => {
  it('links visible label via aria-labelledby and description via aria-describedby while keeping ariaLabel', () => {
    const html = renderToStaticMarkup(
      <CustomCheckbox
        id="weekly-sync"
        checked={true}
        onChange={vi.fn()}
        label="Enable weekly digest"
        description="Sends a summary every Sunday evening"
        ariaLabel="Weekly digest toggle"
      />
    );

    expect(html).toContain('role="checkbox"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-labelledby="weekly-sync-label"');
    expect(html).toContain('id="weekly-sync-label"');
    expect(html).toContain('aria-describedby="weekly-sync-description"');
    expect(html).toContain('id="weekly-sync-description"');
    expect(html).toContain('aria-label="Weekly digest toggle"');
  });

  it('uses ariaLabel fallback without emitting aria-labelledby when no visible label is present', () => {
    const html = renderToStaticMarkup(
      <CustomCheckbox
        id="external-label-check"
        checked={false}
        onChange={vi.fn()}
        ariaLabel="Auto-focus next Pomodoro phase"
      />
    );

    expect(html).toContain('role="checkbox"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('aria-label="Auto-focus next Pomodoro phase"');
    expect(html).not.toContain('aria-labelledby=');
  });

  it('does not double accessible name when paired inside a <label htmlFor> element', () => {
    const html = renderToStaticMarkup(
      <label htmlFor="desktop-notif-toggle">
        <span>Browser notifications</span>
        <CustomCheckbox
          id="desktop-notif-toggle"
          checked={true}
          onChange={vi.fn()}
          ariaLabel="Desktop notifications"
        />
      </label>
    );

    expect(html).toContain('id="desktop-notif-toggle"');
    expect(html).toContain('aria-label="Desktop notifications"');
    expect(html).not.toContain('aria-labelledby=');
  });
});

describe('Toggle groups and aria-pressed semantics across views', () => {
  it('HabitsView renders aria-pressed and full weekday + habit + state labels in weekly matrix', () => {
    const habits: HabitItem[] = [
      {
        id: 'hab-1',
        name: 'Meditate',
        category: 'Mind',
        targetDaysPerWeek: 5,
        completedDays: [true, false, false, false, false, false, false],
        completedDates: [],
      },
    ];

    const html = renderToStaticMarkup(
      <HabitsView
        habits={habits}
        onToggleHabitDay={vi.fn()}
        onToggleHabitDate={vi.fn()}
        onAddHabit={vi.fn()}
        onDeleteHabit={vi.fn()}
      />
    );

    expect(html).toContain('aria-label="Monday, Meditate, done"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-label="Tuesday, Meditate, not done"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-hidden="true"');
  });

  it('TasksView exposes status filter group with aria-pressed and accessible pin label', () => {
    const tasks: TaskItem[] = [
      {
        id: 't-1',
        title: 'Write release notes',
        category: 'Study',
        priority: TaskPriority.High,
        completed: false,
        pinned: true,
        createdAt: '2026-12-01T09:00:00.000Z',
      },
    ];

    const html = renderToStaticMarkup(
      <TasksView
        tasks={tasks}
        settings={DEFAULT_APP_SETTINGS}
        onUpdateSettings={vi.fn()}
        onToggleTask={vi.fn()}
        onUpdateTask={vi.fn()}
        onEditTask={vi.fn()}
        onDeleteTask={vi.fn()}
        onOpenNewTask={vi.fn()}
        onOpenMultiAdd={vi.fn()}
        onOpenCategoryManager={vi.fn()}
      />
    );

    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Task status filter"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');

    const source = readComponentSource('TasksView.tsx');
    expect(source).toContain('aria-label="Pinned task"');
  });

  it('TaskModal groups estimated duration presets with aria-pressed and labels repeat weekdays', () => {
    const html = renderToStaticMarkup(
      <TaskModal
        isOpen={true}
        categories={DEFAULT_APP_SETTINGS.categories}
        onOpenCategoryManager={vi.fn()}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    );

    expect(html).toContain('aria-label="Estimated duration presets"');
    expect(html).toContain('aria-pressed=');

    const source = readComponentSource('TaskModal.tsx');
    expect(source).toContain('aria-label="Custom repeat weekdays"');
  });

  it('StatsView and StatsForest expose grouped toggle buttons and Breeze motion state', () => {
    const today = getTodayKey();
    const sessions: FocusSession[] = [
      {
        id: 'fs-1',
        label: 'Deep reading',
        minutes: 25,
        mode: 'pomodoro',
        type: 'work',
        status: 'completed',
        dateKey: today,
        completedAt: `${today}T10:00:00.000Z`,
      },
    ];

    const statsHtml = renderToStaticMarkup(
      <StatsView
        focusSessions={sessions}
        tasks={[]}
        habits={[]}
        bodyLogs={[]}
        moodRatings={[]}
        areaSettings={DEFAULT_AREA_SETTINGS}
      />
    );

    expect(statsHtml).toContain('aria-label="Study hours grouping"');
    expect(statsHtml).toContain('aria-pressed="true"');
    expect(statsHtml).toContain('aria-pressed="false"');

    const forestHtml = renderToStaticMarkup(
      <StatsForest focusSessions={sessions} embedded={true} />
    );
    expect(forestHtml).toContain('aria-label="Forest time grouping"');
    expect(forestHtml).toContain('aria-label="Breeze motion"');
    expect(forestHtml).toContain('aria-pressed="true"');
  });

  it('BodyView renders aria-pressed on 7d/30d chart range toggles', () => {
    const html = renderToStaticMarkup(
      <BodyView
        bodyLogs={[]}
        bodySettings={DEFAULT_BODY_SETTINGS}
        onUpsertBodyLog={vi.fn()}
        onDeleteBodyLog={vi.fn()}
        onUpdateBodySettings={vi.fn()}
      />
    );

    expect(html).toContain('aria-label="Chart timeframe"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
  });

  it('JournalView exposes aria-pressed on year tabs and links formError with alert + aria-invalid', () => {
    const connectedDocs: JournalDocConnection[] = [
      {
        id: '2025',
        year: 2025,
        docId: 'doc-2025',
        docUrl: 'https://docs.google.com/document/d/doc-2025/edit',
        docTitle: 'Journal 2025',
      },
      {
        id: '2026',
        year: 2026,
        docId: 'doc-2026',
        docUrl: 'https://docs.google.com/document/d/doc-2026/edit',
        docTitle: 'Journal 2026',
      },
    ];

    const html = renderToStaticMarkup(
      <JournalView
        connectedDocs={connectedDocs}
        journalStats={[]}
        liveEntries={{}}
        monthTabIdsByYear={{}}
        isRefreshing={false}
        syncError={null}
        lastRefreshedAt={null}
        hasGoogleToken={true}
        isSigningIn={false}
        onReconnectGoogle={vi.fn()}
        onRefresh={vi.fn()}
        onConnectDoc={vi.fn().mockResolvedValue({})}
        onDisconnectDoc={vi.fn()}
      />
    );

    expect(html).toContain('aria-label="Select journal year"');
    expect(html).toContain('aria-pressed="true"');

    const source = readComponentSource('JournalView.tsx');
    expect(source).toContain('id="journal-connect-error"');
    expect(source).toContain('role="alert"');
    expect(source).toContain("aria-describedby={formError ? 'journal-connect-error' : undefined}");
    expect(source).toContain('aria-invalid={formError ? true : undefined}');
  });
});

describe('Progress bars, live regions, landmarks, decorative icons, and tooltips', () => {
  it('AreaDetailView renders semantic 7-day pulse progressbar', () => {
    const pulses: AreaPulseResult[] = [
      {
        id: 'study' as LifeAreaId,
        label: 'Study',
        description: 'Courses & learning',
        icon: 'BookOpen',
        colorVar: 'var(--cadence-area-study)',
        textColorVar: 'var(--cadence-area-study-text)',
        score: 72,
        previousScore: 65,
        delta: 7,
        trend: 'up',
        hasData: true,
        summaryLabel: '4 tasks done',
      },
    ];

    const html = renderToStaticMarkup(
      <AreaDetailView
        areaId="study"
        pulses={pulses}
        tasks={[]}
        habits={[]}
        focusSessions={[]}
        moodRatings={[]}
        settings={DEFAULT_APP_SETTINGS}
        areaSettings={DEFAULT_AREA_SETTINGS}
        onSelectArea={vi.fn()}
        onBackHome={vi.fn()}
        onToggleTask={vi.fn()}
        onEditTask={vi.fn()}
        onToggleHabitDay={vi.fn()}
        onNavigate={vi.fn()}
      />
    );

    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Study 7-day pulse"');
    expect(html).toContain('aria-valuenow="72"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="100"');
  });

  it('FocusView removes nested <header>, exposes toggle groups, progressbar, and live banners', () => {
    const html = renderToStaticMarkup(
      <FocusView
        focusSessions={[]}
        tasks={[
          {
            id: 'ft-1',
            title: 'Finish quarterly review',
            priority: TaskPriority.High,
            completed: false,
            createdAt: '2026-12-01T08:00:00.000Z',
          },
        ]}
      />
    );

    expect(html).not.toContain('<header');
    expect(html).toContain('aria-label="Pomodoro phase"');
    expect(html).toContain('aria-label="Quick pick session intentions"');
    expect(html).toContain('aria-label="Ambient soundscape"');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Today&#x27;s focus goal progress"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="100"');

    const source = readComponentSource('FocusView.tsx');
    expect(source).toContain('aria-label="Daily focus target presets"');
    expect(source).toContain('aria-label="Custom focus duration presets"');
    expect(source).toContain('aria-label="Filter focus session log"');
    expect(source).toContain('role="alert"');
    expect(source).toContain('role="status"');
    expect(source).toContain('aria-live="polite"');
  });

  it('MoneyView exposes savings progressbar on overview and accessible controls/disclosure across subtabs', () => {
    const savingsGoals: MoneySavingsGoal[] = [
      {
        id: 'goal-1',
        title: 'Emergency Fund',
        targetAmount: 1000,
        savedAmount: 450,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];

    const html = renderToStaticMarkup(
      <MoneyView
        transactions={[]}
        savingsGoals={savingsGoals}
        savingsEntries={[]}
        dues={[]}
        wishlist={[]}
        moneySettings={DEFAULT_MONEY_SETTINGS}
        onUpdateMoneySettings={vi.fn()}
        onCreateTransaction={vi.fn()}
        onUpdateTransaction={vi.fn()}
        onDeleteTransaction={vi.fn()}
        onCreateSavingsGoal={vi.fn()}
        onUpdateSavingsGoal={vi.fn()}
        onDeleteSavingsGoal={vi.fn()}
        onRecordSavingsEntry={vi.fn()}
        onCreateDue={vi.fn()}
        onUpdateDue={vi.fn()}
        onToggleSettleDue={vi.fn()}
        onDeleteDue={vi.fn()}
        onCreateWishlistItem={vi.fn()}
        onUpdateWishlistItem={vi.fn()}
        onDeleteWishlistItem={vi.fn()}
        onMoveWishlistToSavings={vi.fn()}
        onMarkWishlistBought={vi.fn()}
      />
    );

    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Emergency Fund savings progress"');
    expect(html).toContain('aria-valuenow="45"');

    const source = readComponentSource('MoneyView.tsx');
    expect(source).toContain('role="status"');
    expect(source).toContain('aria-live="polite"');
    expect(source).toContain('aria-label="Transaction type"');
    expect(source).toContain("aria-label={txType === 'expense' ? 'Add expense' : 'Add income'}");
    expect(source).toContain('aria-expanded={categoryPanelOpen}');
    expect(source).toContain('aria-label="Filter transactions by type"');
    expect(source).toContain('aria-label="Due direction"');
    expect(source).toContain('aria-label="Filter dues"');
    expect(source).toContain('aria-label="Filter wishlist items"');
    expect(source).toContain('aria-expanded={isAffordOpen}');
    expect(source).toContain('aria-describedby={affordDetailId}');
    expect(source).toContain('<span id={affordDetailId} className="sr-only">');
    expect(source).toContain('{afford.detail}');
  });

  it('SettingsView exposes appearance toggle groups, accessible checkboxes, and live status announcements', () => {
    const html = renderToStaticMarkup(
      <SettingsView
        settings={DEFAULT_APP_SETTINGS}
        tasks={[]}
        notificationPermission="default"
        onRequestNotificationPermission={vi.fn()}
        onUpdateSettings={vi.fn()}
        onAddCategory={vi.fn()}
        onUpdateCategory={vi.fn()}
        onReorderCategories={vi.fn()}
        onDeleteCategory={vi.fn()}
        onResetSettings={vi.fn()}
        onResetWorkspace={vi.fn()}
        onExportWorkspace={vi.fn()}
        lastBackupAt={null}
        onPreviewBackupFile={vi.fn()}
        onImportBackup={vi.fn()}
        lifeProfile={DEFAULT_LIFE_PROFILE}
        areaSettings={DEFAULT_AREA_SETTINGS}
        onUpdateLifeProfile={vi.fn()}
        onUpdateAreaSettings={vi.fn()}
        user={null}
        hasWorkspaceToken={false}
        isSigningIn={false}
        onSignIn={vi.fn()}
        onSignOut={vi.fn()}
        initialExpandedSections={{ appearance: true }}
      />
    );

    expect(html).toContain('aria-label="Color mode"');
    expect(html).toContain('aria-label="Visual style"');
    expect(html).toContain('aria-label="Color theme"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');

    const source = readComponentSource('SettingsView.tsx');
    expect(source).toContain('aria-label="Backup import progress"');
    expect(source).toContain('role="status"');
    expect(source).toContain('aria-live="polite"');
  });

  it('HomeView hides decorative Now/Next status dots from screen readers', () => {
    const today = getTodayKey();
    const blocks: PlannerBlock[] = [
      {
        id: 'pb-1',
        dateKey: today,
        title: 'Deep build',
        type: 'Study',
        startTime: '00:00',
        endTime: '23:45',
        done: false,
      },
      {
        id: 'pb-2',
        dateKey: today,
        title: 'Wrap-up',
        type: 'Other',
        startTime: '23:45',
        endTime: '24:00',
        done: false,
      },
    ];

    const html = renderToStaticMarkup(
      <HomeView
        tasks={[]}
        habits={[]}
        focusSessions={[]}
        settings={DEFAULT_APP_SETTINGS}
        activeChapter={null}
        lifeProfile={DEFAULT_LIFE_PROFILE}
        areaSettings={DEFAULT_AREA_SETTINGS}
        moodRatings={[]}
        countdowns={[]}
        plannerBlocks={blocks}
        onToggleTask={vi.fn()}
        onToggleHabitDay={vi.fn()}
        onSetMoodRating={vi.fn()}
        onSelectArea={vi.fn()}
        onNavigate={vi.fn()}
        onOpenLifeChapters={vi.fn()}
      />
    );

    expect(html).toContain('Now');
    expect(html).toContain('aria-hidden="true"');
  });

  it('Sidebar marks active item with aria-current="page" and connects collapsed tooltip via aria-describedby', () => {
    const html = renderToStaticMarkup(
      <Sidebar
        activeView={DashboardView.Focus}
        onSelectView={vi.fn()}
        isDark={false}
        onToggleTheme={vi.fn()}
        pendingCount={0}
        mobileOpen={false}
        onCloseMobile={vi.fn()}
        collapsed={true}
        onToggleCollapse={vi.fn()}
        user={null}
        isSigningIn={false}
        onSignIn={vi.fn()}
        onSignOut={vi.fn()}
      />
    );

    expect(html).toContain('aria-current="page"');

    const source = readComponentSource('Sidebar.tsx');
    expect(source).toContain('id="sidebar-collapsed-tooltip"');
    expect(source).toContain('role="tooltip"');
    expect(source).toContain("'aria-describedby':");
    expect(source).toContain("tooltip?.key === key ? 'sidebar-collapsed-tooltip' : undefined");
  });
});
