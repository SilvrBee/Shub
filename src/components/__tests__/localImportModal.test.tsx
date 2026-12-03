import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocalImportModal } from '../LocalImportModal';

describe('LocalImportModal', () => {
  it('renders nothing when closed', () => {
    const html = renderToStaticMarkup(
      <LocalImportModal
        isOpen={false}
        summaryText="2 tasks"
        breakdown={[{ key: 'tasks', label: 'tasks', count: 2 }]}
        isImporting={false}
        progress={null}
        errorMessage={null}
        onImport={() => {}}
        onDownloadBackup={() => true}
        onNotNow={() => {}}
      />
    );
    expect(html).toBe('');
  });

  it('renders accessible dialog semantics, summary counts, and all three action buttons when open', () => {
    const html = renderToStaticMarkup(
      <LocalImportModal
        isOpen={true}
        summaryText="12 tasks, 3 habits, 40 focus sessions"
        breakdown={[
          { key: 'tasks', label: 'tasks', count: 12 },
          { key: 'habits', label: 'habits', count: 3 },
          { key: 'focusSessions', label: 'focus sessions', count: 40 },
        ]}
        isImporting={false}
        progress={null}
        errorMessage={null}
        onImport={() => {}}
        onDownloadBackup={() => true}
        onNotNow={() => {}}
      />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="local-import-modal-title"');
    expect(html).toContain('aria-describedby="local-import-modal-desc"');
    expect(html).toContain('cadence-card editorial-modal editorial-preserve-pad');
    expect(html).toContain("We found data on this device that isn&#x27;t in your account yet. Import it?");
    expect(html).toContain('12 tasks, 3 habits, 40 focus sessions');
    expect(html).toContain('>Import</button>');
    expect(html).toContain('Download backup');
    expect(html).toContain('>Not now</button>');
  });

  it('shows progressbar and disables action buttons while importing', () => {
    const html = renderToStaticMarkup(
      <LocalImportModal
        isOpen={true}
        summaryText="4 tasks"
        breakdown={[{ key: 'tasks', label: 'tasks', count: 4 }]}
        isImporting={true}
        progress={{ phase: 'writing', completedOps: 2, totalOps: 4, percent: 50 }}
        errorMessage={null}
        onImport={() => {}}
        onDownloadBackup={() => true}
        onNotNow={() => {}}
      />
    );

    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="50"');
    expect(html).toContain('Importing...');
    expect(html).toMatch(/\sdisabled=""/);
  });

  it('displays an alert when an import error occurs', () => {
    const html = renderToStaticMarkup(
      <LocalImportModal
        isOpen={true}
        summaryText="4 tasks"
        breakdown={[{ key: 'tasks', label: 'tasks', count: 4 }]}
        isImporting={false}
        progress={null}
        errorMessage="Import could not complete. Your local data is still saved on this device."
        onImport={() => {}}
        onDownloadBackup={() => true}
        onNotNow={() => {}}
      />
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain(
      'Import could not complete. Your local data is still saved on this device.'
    );
  });
});
