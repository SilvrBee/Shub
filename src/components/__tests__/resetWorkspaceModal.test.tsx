import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ResetWorkspaceModal } from '../ResetWorkspaceModal';
import { SettingsView } from '../SettingsView';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_AREA_SETTINGS,
  DEFAULT_LIFE_PROFILE,
} from '../../types/dashboard';

describe('ResetWorkspaceModal', () => {
  it('renders nothing when closed', () => {
    const html = renderToStaticMarkup(
      <ResetWorkspaceModal
        isOpen={false}
        isSignedIn={false}
        isResetting={false}
        progress={null}
        errorMessage={null}
        downloadedBackupFilename={null}
        onConfirmReset={() => {}}
        onCancel={() => {}}
      />
    );
    expect(html).toBe('');
  });

  it('renders accessible 3-step confirmation warnings, backup notice, and RESET gate when open (signed in)', () => {
    const html = renderToStaticMarkup(
      <ResetWorkspaceModal
        isOpen={true}
        isSignedIn={true}
        isResetting={false}
        progress={null}
        errorMessage={null}
        downloadedBackupFilename={null}
        onConfirmReset={() => {}}
        onCancel={() => {}}
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('Reset Workspace');
    expect(html).toContain('cannot be undone');
    expect(html).toContain('cadence-pre-reset-YYYY-MM-DD-HHMM.json');
    expect(html).toContain('Type <span class="font-mono font-bold text-rose-600 dark:text-rose-400">RESET</span> to confirm');
    expect(html).toContain('App Settings');
    expect(html).toContain('Google Doc journal files');
    expect(html).toContain('Download backup &amp; Reset');
    expect(html).toMatch(/\sdisabled=""/);
  });

  it('renders progressbar during deletion and partial failure recovery state with Try again button', () => {
    const progressHtml = renderToStaticMarkup(
      <ResetWorkspaceModal
        isOpen={true}
        isSignedIn={true}
        isResetting={true}
        progress={{
          phase: 'deleting',
          collectionName: 'tasks',
          completedOps: 150,
          totalOps: 300,
          percent: 50,
        }}
        errorMessage={null}
        downloadedBackupFilename="cadence-pre-reset-2026-12-02-0500.json"
        onConfirmReset={() => {}}
        onCancel={() => {}}
      />
    );

    expect(progressHtml).toContain('role="progressbar"');
    expect(progressHtml).toContain('aria-valuenow="50"');
    expect(progressHtml).toContain('Deleting cloud data (tasks)');
    expect(progressHtml).toContain('Resetting...');

    const errorHtml = renderToStaticMarkup(
      <ResetWorkspaceModal
        isOpen={true}
        isSignedIn={true}
        isResetting={false}
        progress={null}
        errorMessage="Reset did not finish. Your backup was downloaded. Try again."
        downloadedBackupFilename="cadence-pre-reset-2026-12-02-0500.json"
        onConfirmReset={() => {}}
        onCancel={() => {}}
      />
    );

    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain('Reset did not finish. Your backup was downloaded. Try again.');
    expect(errorHtml).toContain('cadence-pre-reset-2026-12-02-0500.json');
    expect(errorHtml).toContain('>Try again</span>');
  });
});

describe('SettingsView Reset Workspace button label', () => {
  it('renders Reset Workspace separately from Reset Settings and does not show Reset Local Workspace', () => {
    const noop = () => {};
    const html = renderToStaticMarkup(
      <SettingsView
        settings={DEFAULT_APP_SETTINGS}
        tasks={[]}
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
        initialExpandedSections={{ backup: true }}
      />
    );

    expect(html).toContain('Reset Settings');
    expect(html).toContain('Reset Workspace');
    expect(html).not.toContain('Reset Local Workspace');
  });
});
