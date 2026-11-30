import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AppStyleId,
  DEFAULT_APP_SETTINGS,
  DEFAULT_AREA_SETTINGS,
  DEFAULT_BODY_SETTINGS,
  DEFAULT_LIFE_PROFILE,
  DEFAULT_MONEY_SETTINGS,
  DashboardView,
} from '../../types/dashboard';
import { STYLE_DEFINITIONS } from '../../styles/stylesConfig';
import { isDoodleStyle } from '../../hooks/useCadenceStyle';
import { BodyView } from '../BodyView';
import {
  DoodleArrow,
  DoodleCloud,
  DoodleConfettiBurst,
  DoodleEmptyScene,
  DoodleHeaderScene,
  DoodleMascot,
  DoodleSparkle,
  DoodleSquiggle,
  DoodleStar,
} from '../DoodleKit';
import { EmptyIllustrationKind, EmptyStateIllustration } from '../EmptyStateIllustration';
import { FocusTimerCard } from '../FocusTimerCard';
import { FocusView } from '../FocusView';
import { HabitsView } from '../HabitsView';
import { HomeView } from '../HomeView';
import { JournalView } from '../JournalView';
import { LifeView } from '../LifeView';
import { MoneyView } from '../MoneyView';
import { NotesView } from '../NotesView';
import { OverviewView } from '../OverviewView';
import { PlaceholderPageView } from '../PlaceholderPageView';
import { PlannerView } from '../PlannerView';
import { ReportsView } from '../ReportsView';
import { ScheduleView } from '../ScheduleView';
import { SettingsView } from '../SettingsView';
import { StatsView } from '../StatsView';
import { TasksView } from '../TasksView';
import { VisionView } from '../VisionView';
import { WorkspaceView } from '../WorkspaceView';

const ORIGINAL_DOCUMENT = globalThis.document;

function withDomStyle<T>(style: AppStyleId | null, fn: () => T): T {
  globalThis.document = {
    documentElement: {
      getAttribute: (attr: string) => (attr === 'data-style' ? style : null),
    },
  } as unknown as Document;
  try {
    return fn();
  } finally {
    globalThis.document = ORIGINAL_DOCUMENT;
  }
}

afterEach(() => {
  globalThis.document = ORIGINAL_DOCUMENT;
});

const DOODLE_MARKUP_SIGNATURES = [
  'doodle-scene-frame',
  'doodle-wobble',
  'doodle-wave-arm',
  'doodle-celebrate-jump',
  'doodle-sleep-breathe',
  'doodle-focus-bob',
  'doodle-sparkle-twinkle',
  'doodle-eye-blink',
  'doodle-zzz-',
  '--cadence-doodle-',
  '--doodle-',
  'cadence-report-cover-grad',
] as const;

function assertNoDoodleMarkup(html: string, context: string) {
  for (const sig of DOODLE_MARKUP_SIGNATURES) {
    expect(html, `${context} unexpectedly contained "${sig}"`).not.toContain(sig);
  }
}

const NON_DOODLE_STYLES: AppStyleId[] = STYLE_DEFINITIONS.map((s) => s.id).filter(
  (id) => id !== 'doodle'
);
const PRIMARY_NON_DOODLE_STYLES: AppStyleId[] = [
  'classic',
  'editorial',
  'aurora',
  'celestial',
];

const EMPTY_KINDS: EmptyIllustrationKind[] = [
  'tasks',
  'planner',
  'schedule',
  'focus',
  'habits',
  'notes',
  'workspace',
  'journal',
  'body',
  'money',
  'life',
  'vision',
  'stats',
  'reports',
];

const HEADER_TABS: DashboardView[] = [
  DashboardView.Home,
  DashboardView.Overview,
  DashboardView.Tasks,
  DashboardView.Planner,
  DashboardView.Schedule,
  DashboardView.Focus,
  DashboardView.Habits,
  DashboardView.Notes,
  DashboardView.GoogleWorkspace,
  DashboardView.Journal,
  DashboardView.Body,
  DashboardView.Money,
  DashboardView.Life,
  DashboardView.Stats,
  DashboardView.Reports,
  DashboardView.Settings,
];

describe('doodle theme gating', () => {
  it('identifies only the doodle style via isDoodleStyle helper', () => {
    expect(isDoodleStyle('doodle')).toBe(true);
    for (const style of NON_DOODLE_STYLES) {
      expect(isDoodleStyle(style)).toBe(false);
    }
    expect(isDoodleStyle(null)).toBe(false);
    expect(isDoodleStyle(undefined)).toBe(false);
  });

  it('renders nothing for every DoodleKit component outside the doodle theme', () => {
    for (const style of [null, ...NON_DOODLE_STYLES]) {
      withDomStyle(style, () => {
        expect(renderToStaticMarkup(<DoodleMascot />)).toBe('');
        expect(renderToStaticMarkup(<DoodleStar />)).toBe('');
        expect(renderToStaticMarkup(<DoodleSparkle />)).toBe('');
        expect(renderToStaticMarkup(<DoodleSquiggle />)).toBe('');
        expect(renderToStaticMarkup(<DoodleCloud />)).toBe('');
        expect(renderToStaticMarkup(<DoodleArrow />)).toBe('');
        expect(renderToStaticMarkup(<DoodleConfettiBurst />)).toBe('');

        for (const tab of HEADER_TABS) {
          expect(renderToStaticMarkup(<DoodleHeaderScene tab={tab} />)).toBe('');
        }
        for (const kind of EMPTY_KINDS) {
          expect(renderToStaticMarkup(<DoodleEmptyScene kind={kind} />)).toBe('');
        }
      });
    }
  });

  it('renders DoodleKit components when the doodle theme is active', () => {
    withDomStyle('doodle', () => {
      expect(renderToStaticMarkup(<DoodleMascot />)).toContain('doodle-wobble');
      expect(renderToStaticMarkup(<DoodleStar />)).toContain('<svg');
      expect(renderToStaticMarkup(<DoodleSparkle />)).toContain('<svg');
      expect(renderToStaticMarkup(<DoodleSquiggle />)).toContain('<svg');
      expect(renderToStaticMarkup(<DoodleCloud />)).toContain('<svg');
      expect(renderToStaticMarkup(<DoodleArrow />)).toContain('<svg');
      expect(renderToStaticMarkup(<DoodleConfettiBurst />)).toContain('confetti-particle');
      expect(renderToStaticMarkup(<DoodleHeaderScene tab={DashboardView.Home} />)).toContain(
        'doodle-scene-frame'
      );
      expect(renderToStaticMarkup(<DoodleEmptyScene kind="planner" />)).toContain(
        '--cadence-doodle-'
      );
    });
  });

  it('renders clean line-icon empty states in non-doodle themes and doodle scenes in doodle theme', () => {
    for (const style of PRIMARY_NON_DOODLE_STYLES) {
      withDomStyle(style, () => {
        for (const kind of EMPTY_KINDS) {
          const html = renderToStaticMarkup(
            <EmptyStateIllustration
              kind={kind}
              title="Empty title"
              description="One line helper text."
              action={<button type="button">Add item</button>}
            />
          );
          assertNoDoodleMarkup(html, `EmptyStateIllustration(${kind}) in ${style}`);
          expect(html).toContain('lucide');
          expect(html).toContain('Empty title');
          expect(html).toContain('One line helper text.');
          expect(html).toContain('Add item');
        }
      });
    }

    withDomStyle('doodle', () => {
      const html = renderToStaticMarkup(
        <EmptyStateIllustration
          kind="tasks"
          title="Empty title"
          description="Helper text."
        />
      );
      expect(html).toContain('doodle-sleep-breathe');
    });
  });

  it('never renders doodle accents, motifs, header scenes, or decorative covers across app views outside doodle theme', () => {
    const noop = vi.fn();
    const baseSettings = { ...DEFAULT_APP_SETTINGS };

    for (const style of PRIMARY_NON_DOODLE_STYLES) {
      const settings = { ...baseSettings, style };

      withDomStyle(style, () => {
        const renderedViews: Array<[string, string]> = [
          [
            'HomeView',
            renderToStaticMarkup(
              <HomeView
                tasks={[]}
                habits={[]}
                focusSessions={[]}
                settings={settings}
                activeChapter={null}
                lifeProfile={DEFAULT_LIFE_PROFILE}
                areaSettings={DEFAULT_AREA_SETTINGS}
                moodRatings={[]}
                countdowns={[]}
                onToggleTask={noop}
                onToggleHabitDay={noop}
                onSetMoodRating={noop}
                onSelectArea={noop}
                onNavigate={noop}
                onOpenLifeChapters={noop}
              />
            ),
          ],
          [
            'OverviewView',
            renderToStaticMarkup(
              <OverviewView
                tasks={[]}
                schedule={[]}
                habits={[]}
                focusSessions={[]}
                scratchpad=""
                settings={settings}
                isSignedIn={false}
                hasWorkspaceToken={false}
                isSigningIn={false}
                onSignIn={noop}
                onUpdateScratchpad={noop}
                onToggleTask={noop}
                onQuickAddTask={noop}
                onOpenMultiAddWithText={noop}
                onCompleteFocusSession={noop}
                onNavigate={noop}
                onOpenNewTaskModal={noop}
              />
            ),
          ],
          [
            'PlannerView',
            renderToStaticMarkup(
              <PlannerView
                plannerBlocks={[]}
                plannerTemplates={[]}
                tasks={[]}
                focusSessions={[]}
                areaSettings={DEFAULT_AREA_SETTINGS}
                countdowns={[]}
                settings={settings}
                onCreateBlock={noop}
                onUpdateBlock={noop}
                onDeleteBlock={noop}
                onApplyBlockBatch={noop}
                onCreateTemplate={noop}
                onUpdateTemplate={noop}
                onDeleteTemplate={noop}
                onStartFocusFromBlock={noop}
              />
            ),
          ],
          [
            'TasksView',
            renderToStaticMarkup(
              <TasksView
                tasks={[]}
                settings={settings}
                onUpdateSettings={noop}
                onToggleTask={noop}
                onUpdateTask={noop}
                onEditTask={noop}
                onDeleteTask={noop}
                onOpenNewTask={noop}
                onOpenMultiAdd={noop}
                onOpenCategoryManager={noop}
              />
            ),
          ],
          [
            'FocusView',
            renderToStaticMarkup(
              <FocusView
                focusSessions={[]}
                style={style}
                onCompleteFocusSession={noop}
              />
            ),
          ],
          [
            'FocusTimerCard',
            renderToStaticMarkup(
              <FocusTimerCard style={style} onCompleteSession={noop} />
            ),
          ],
          [
            'HabitsView',
            renderToStaticMarkup(
              <HabitsView
                habits={[]}
                style={style}
                onToggleHabitDay={noop}
                onToggleHabitDate={noop}
                onAddHabit={noop}
                onDeleteHabit={noop}
              />
            ),
          ],
          [
            'NotesView',
            renderToStaticMarkup(
              <NotesView
                notes={[]}
                onCreateNote={() => 'note-1'}
                onUpdateNote={noop}
                onDeleteNote={noop}
              />
            ),
          ],
          [
            'ScheduleView',
            renderToStaticMarkup(
              <ScheduleView
                schedule={[]}
                categories={settings.categories}
                onOpenCategoryManager={noop}
                onAddBlock={noop}
                onDeleteBlock={noop}
              />
            ),
          ],
          [
            'WorkspaceView',
            renderToStaticMarkup(
              <WorkspaceView
                user={null}
                accessToken={null}
                isSigningIn={false}
                authError={null}
                onSignIn={noop}
                onSignOut={noop}
                onTokenExpired={noop}
                onImportCalendarEvent={noop}
              />
            ),
          ],
          [
            'StatsView',
            renderToStaticMarkup(
              <StatsView
                focusSessions={[]}
                tasks={[]}
                habits={[]}
                bodyLogs={[]}
                moodRatings={[]}
                areaSettings={DEFAULT_AREA_SETTINGS}
              />
            ),
          ],
          [
            'ReportsView',
            renderToStaticMarkup(
              <ReportsView
                tasks={[]}
                habits={[]}
                focusSessions={[
                  {
                    id: 'fs-1',
                    label: 'Study',
                    minutes: 60,
                    dateKey: '2026-11-10',
                    completedAt: '2026-11-10T10:00:00Z',
                  },
                ]}
                moodRatings={[]}
                bodyLogs={[]}
                journalStats={[]}
                chapters={[]}
                areaSettings={DEFAULT_AREA_SETTINGS}
              />
            ),
          ],
          [
            'LifeView',
            renderToStaticMarkup(
              <LifeView
                lifeProfile={DEFAULT_LIFE_PROFILE}
                chapters={[]}
                countdowns={[]}
                moodRatings={[]}
                yearlyThemes={[]}
                visionGoals={[]}
                onSetMoodRating={noop}
                onAddChapter={() => ({})}
                onUpdateChapter={() => ({})}
                onDeleteChapter={noop}
                onAddCountdown={noop}
                onUpdateCountdown={noop}
                onDeleteCountdown={noop}
                onTogglePinCountdown={noop}
                onSaveYearlyTheme={noop}
                onDeleteYearlyTheme={noop}
                onCreateVisionGoal={noop}
                onUpdateVisionGoal={noop}
                onDeleteVisionGoal={noop}
                onMoveReorderVisionGoal={noop}
                onToggleBucketGoal={noop}
                onToggleVisionMilestone={noop}
                onNavigate={noop}
              />
            ),
          ],
          [
            'VisionView',
            renderToStaticMarkup(
              <VisionView
                yearlyThemes={[]}
                visionGoals={[]}
                onSaveYearlyTheme={noop}
                onDeleteYearlyTheme={noop}
                onCreateVisionGoal={noop}
                onUpdateVisionGoal={noop}
                onDeleteVisionGoal={noop}
                onMoveReorderVisionGoal={noop}
                onToggleBucketGoal={noop}
                onToggleVisionMilestone={noop}
              />
            ),
          ],
          [
            'MoneyView',
            renderToStaticMarkup(
              <MoneyView
                moneySettings={DEFAULT_MONEY_SETTINGS}
                transactions={[]}
                savingsGoals={[]}
                savingsEntries={[]}
                dues={[]}
                wishlist={[]}
                onUpdateMoneySettings={noop}
                onCreateTransaction={noop}
                onUpdateTransaction={noop}
                onDeleteTransaction={noop}
                onCreateSavingsGoal={noop}
                onUpdateSavingsGoal={noop}
                onDeleteSavingsGoal={noop}
                onRecordSavingsEntry={noop}
                onCreateDue={noop}
                onUpdateDue={noop}
                onToggleSettleDue={noop}
                onDeleteDue={noop}
                onCreateWishlistItem={noop}
                onUpdateWishlistItem={noop}
                onDeleteWishlistItem={noop}
                onMoveWishlistToSavings={noop}
                onMarkWishlistBought={noop}
              />
            ),
          ],
          [
            'BodyView',
            renderToStaticMarkup(
              <BodyView
                bodyLogs={[]}
                bodySettings={DEFAULT_BODY_SETTINGS}
                onUpsertBodyLog={noop}
                onDeleteBodyLog={noop}
                onUpdateBodySettings={noop}
              />
            ),
          ],
          [
            'JournalView',
            renderToStaticMarkup(
              <JournalView
                connectedDocs={[]}
                journalStats={[]}
                liveEntries={{}}
                monthTabIdsByYear={{}}
                diagnosticsByYear={{}}
                isRefreshing={false}
                syncError={null}
                lastRefreshedAt={null}
                hasGoogleToken={false}
                isSigningIn={false}
                onReconnectGoogle={noop}
                onRefresh={noop}
                onConnectDoc={async () => ({})}
                onDisconnectDoc={noop}
              />
            ),
          ],
          [
            'PlaceholderPageView',
            renderToStaticMarkup(<PlaceholderPageView view={DashboardView.Reports} />),
          ],
          [
            'SettingsView',
            renderToStaticMarkup(
              <SettingsView
                settings={settings}
                tasks={[]}
                schedule={[]}
                notificationPermission="default"
                onRequestNotificationPermission={noop}
                onUpdateSettings={noop}
                onAddCategory={noop}
                onUpdateCategory={noop}
                onReorderCategories={noop}
                onDeleteCategory={noop}
                onResetSettings={noop}
                onResetWorkspace={noop}
                onExportWorkspace={noop}
                lastBackupAt={null}
                onPreviewBackupFile={async () => ({ ok: false, error: 'none' })}
                onImportBackup={async () => ({
                  overwriteDuplicates: false,
                  createdCount: 0,
                  overwrittenCount: 0,
                  keptExistingCount: 0,
                  skippedInvalidCount: 0,
                  collections: [],
                })}
                lifeProfile={DEFAULT_LIFE_PROFILE}
                areaSettings={DEFAULT_AREA_SETTINGS}
                onUpdateLifeProfile={noop}
                onUpdateAreaSettings={noop}
                user={null}
                hasWorkspaceToken={false}
                isSigningIn={false}
                onSignIn={noop}
                onSignOut={noop}
              />
            ),
          ],
        ];

        for (const [viewName, html] of renderedViews) {
          assertNoDoodleMarkup(html, `${viewName} in ${style}`);
        }
      });
    }
  });

  it('renders doodle headers, Stats motifs, Reports cover, and Planner empty doodle in doodle theme', () => {
    const noop = vi.fn();
    const doodleSettings = { ...DEFAULT_APP_SETTINGS, style: 'doodle' as const };

    withDomStyle('doodle', () => {
      const statsHtml = renderToStaticMarkup(
        <StatsView
          focusSessions={[]}
          tasks={[]}
          habits={[]}
          bodyLogs={[]}
          moodRatings={[]}
          areaSettings={DEFAULT_AREA_SETTINGS}
        />
      );
      expect(statsHtml).toContain('doodle-scene-frame');
      expect(statsHtml).toContain('--cadence-doodle-');

      const reportsHtml = renderToStaticMarkup(
        <ReportsView
          tasks={[]}
          habits={[]}
          focusSessions={[
            {
              id: 'fs-1',
              label: 'Study',
              minutes: 60,
              dateKey: '2026-11-10',
              completedAt: '2026-11-10T10:00:00Z',
            },
          ]}
          moodRatings={[]}
          bodyLogs={[]}
          journalStats={[]}
          chapters={[]}
          areaSettings={DEFAULT_AREA_SETTINGS}
        />
      );
      expect(reportsHtml).toContain('doodle-scene-frame');
      expect(reportsHtml).toContain('cadence-report-cover-grad');

      const plannerHtml = renderToStaticMarkup(
        <PlannerView
          plannerBlocks={[]}
          plannerTemplates={[]}
          tasks={[]}
          focusSessions={[]}
          areaSettings={DEFAULT_AREA_SETTINGS}
          countdowns={[]}
          settings={doodleSettings}
          onCreateBlock={noop}
          onUpdateBlock={noop}
          onDeleteBlock={noop}
          onApplyBlockBatch={noop}
          onCreateTemplate={noop}
          onUpdateTemplate={noop}
          onDeleteTemplate={noop}
          onStartFocusFromBlock={noop}
        />
      );
      expect(plannerHtml).toContain('doodle-scene-frame');
      expect(plannerHtml).toContain('--cadence-doodle-');

      const focusHtml = renderToStaticMarkup(
        <FocusView
          focusSessions={[]}
          style="doodle"
          onCompleteFocusSession={noop}
        />
      );
      expect(focusHtml).toContain('doodle-scene-frame');
      expect(focusHtml).not.toContain('>Pause<');
    });
  });

  it('enforces Focus rules: no Pause button in any mode, Focus-only UI, and no timer on Home', () => {
    const noop = vi.fn();
    withDomStyle('classic', () => {
      const runningPomodoroHtml = renderToStaticMarkup(
        <FocusView
          focusSessions={[]}
          style="classic"
          nowMs={1_795_000_050_000}
          focusSettings={{
            pomodoroWorkMinutes: 25,
            pomodoroShortBreakMinutes: 5,
            pomodoroLongBreakMinutes: 15,
            pomodoroLongBreakInterval: 4,
            pomodoroAutoStartNext: false,
            customMinutes: 45,
            chimeVolume: 0.7,
            pomodoroCompletedInCycle: 0,
            activeSession: {
              id: 'run-pomo',
              mode: 'pomodoro',
              phase: 'work',
              startTimestampMs: 1_795_000_000_000,
              targetDurationSeconds: 1500,
              intention: 'Organic chemistry',
            },
          }}
          onCompleteFocusSession={noop}
        />
      );
      expect(runningPomodoroHtml).not.toContain('Pause');
      expect(runningPomodoroHtml).toContain('Give up');
      expect(runningPomodoroHtml).not.toContain('Planner');
      expect(runningPomodoroHtml).not.toContain('Exam');

      const runningStopwatchHtml = renderToStaticMarkup(
        <FocusView
          focusSessions={[]}
          style="classic"
          nowMs={1_795_000_120_000}
          focusSettings={{
            pomodoroWorkMinutes: 25,
            pomodoroShortBreakMinutes: 5,
            pomodoroLongBreakMinutes: 15,
            pomodoroLongBreakInterval: 4,
            pomodoroAutoStartNext: false,
            customMinutes: 45,
            chimeVolume: 0.7,
            pomodoroCompletedInCycle: 0,
            activeSession: {
              id: 'run-sw',
              mode: 'stopwatch',
              phase: 'work',
              startTimestampMs: 1_795_000_000_000,
              targetDurationSeconds: null,
              intention: 'Reading',
            },
          }}
          onCompleteFocusSession={noop}
        />
      );
      expect(runningStopwatchHtml).not.toContain('Pause');
      expect(runningStopwatchHtml).toContain('Stop &amp; Complete');
      expect(runningStopwatchHtml).toContain('Give up');

      const idleClassicHtml = renderToStaticMarkup(
        <FocusView
          focusSessions={[]}
          style="classic"
          onCompleteFocusSession={noop}
        />
      );
      expect(idleClassicHtml).toContain('Start Focus (25m)');
      expect(idleClassicHtml).toContain('Daily Focus Target');
      expect(idleClassicHtml).toContain('Ambient Soundscape');
      expect(idleClassicHtml).toContain('Zen mode');
      expect(idleClassicHtml).toContain('28-Day Rhythm');
      expect(idleClassicHtml).toContain('Session Log');
      expect(idleClassicHtml).toContain('7-Day Stats');
      expect(idleClassicHtml).toContain('Forest');
      expect(idleClassicHtml).not.toContain('Pause');

      const idleCelestialHtml = renderToStaticMarkup(
        <FocusView
          focusSessions={[]}
          style="celestial"
          onCompleteFocusSession={noop}
        />
      );
      expect(idleCelestialHtml).toContain('celestial-orb-stage');
      expect(idleCelestialHtml).not.toContain('Pause');

      const homeHtml = renderToStaticMarkup(
        <HomeView
          tasks={[]}
          habits={[]}
          focusSessions={[]}
          settings={{ ...DEFAULT_APP_SETTINGS, style: 'classic' }}
          activeChapter={null}
          lifeProfile={DEFAULT_LIFE_PROFILE}
          areaSettings={DEFAULT_AREA_SETTINGS}
          moodRatings={[]}
          countdowns={[]}
          onToggleTask={noop}
          onToggleHabitDay={noop}
          onSetMoodRating={noop}
          onSelectArea={noop}
          onNavigate={noop}
          onOpenLifeChapters={noop}
        />
      );
      expect(homeHtml).not.toContain('Start Focus');
      expect(homeHtml).not.toContain('Pomodoro');
      expect(homeHtml).not.toContain('Give up');
    });
  });

  it('renders Stats Forest section cleanly in both non-doodle and doodle modes', () => {
    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const sampleSessions = [
      {
        id: 'forest-ssr-oak-1',
        label: 'Linear algebra review',
        minutes: 45,
        dateKey: `${currentMonthKey}-10`,
        completedAt: `${currentMonthKey}-10T10:00:00.000Z`,
        type: 'work' as const,
        status: 'completed' as const,
      },
      {
        id: 'forest-ssr-wilt-2',
        label: 'Interrupted draft',
        minutes: 18,
        dateKey: `${currentMonthKey}-11`,
        startedAt: `${currentMonthKey}-11T10:00:00.000Z`,
        completedAt: `${currentMonthKey}-11T10:18:00.000Z`,
        type: 'work' as const,
        status: 'cancelled' as const,
      },
    ];

    for (const style of PRIMARY_NON_DOODLE_STYLES) {
      withDomStyle(style, () => {
        const html = renderToStaticMarkup(
          <StatsView
            focusSessions={sampleSessions}
            tasks={[]}
            habits={[]}
            bodyLogs={[]}
            moodRatings={[]}
            areaSettings={DEFAULT_AREA_SETTINGS}
          />
        );
        assertNoDoodleMarkup(html, `StatsView with forest sessions in ${style}`);
        expect(html).toContain('Focus Forest');
        expect(html).toContain('Trees grown');
        expect(html).toContain('Total focus minutes');
        expect(html).toContain('Wilted');
        expect(html).toContain('Most common species');
      });
    }

    withDomStyle('doodle', () => {
      const html = renderToStaticMarkup(
        <StatsView
          focusSessions={sampleSessions}
          tasks={[]}
          habits={[]}
          bodyLogs={[]}
          moodRatings={[]}
          areaSettings={DEFAULT_AREA_SETTINGS}
        />
      );
      expect(html).toContain('Focus Forest');
      expect(html).toContain('doodle-scene-frame');
    });
  });
});


