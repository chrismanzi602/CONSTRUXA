import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Download, FileArchive, FileCode2, ArrowLeft } from 'lucide-react';
import { Panel } from '../../components/ui/Primitives';

interface ArchiveEntry {
  path: string;
  sizeBytes: number;
  category: 'Migration SQL' | 'Runner / Config' | 'Shared Type / Role';
  sqlFile?: string;
}

const ARCHIVE_ENTRIES: ArchiveEntry[] = [
  { path: 'server/migrations/001_identity_companies_rbac.sql', sizeBytes: 17704, category: 'Migration SQL', sqlFile: '001_identity_companies_rbac.sql' },
  { path: 'server/migrations/002_projects_finance_procurement.sql', sizeBytes: 29197, category: 'Migration SQL', sqlFile: '002_projects_finance_procurement.sql' },
  { path: 'server/migrations/003_inventory_workforce_site_qs.sql', sizeBytes: 23122, category: 'Migration SQL', sqlFile: '003_inventory_workforce_site_qs.sql' },
  { path: 'server/migrations/004_documents_approvals_comms_ai_billing_audit.sql', sizeBytes: 37903, category: 'Migration SQL', sqlFile: '004_documents_approvals_comms_ai_billing_audit.sql' },
  { path: 'server/migrations/005_indexes_triggers_and_guards.sql', sizeBytes: 8835, category: 'Migration SQL', sqlFile: '005_indexes_triggers_and_guards.sql' },
  { path: 'server/db/migrate.ts', sizeBytes: 5024, category: 'Runner / Config' },
  { path: 'server/db/pool.ts', sizeBytes: 3193, category: 'Runner / Config' },
  { path: 'server/db/seed.ts', sizeBytes: 17282, category: 'Runner / Config' },
  { path: 'server/db/setup.ts', sizeBytes: 4088, category: 'Runner / Config' },
  { path: 'server/core/logger.ts', sizeBytes: 1803, category: 'Runner / Config' },
  { path: 'src/config/roles.ts', sizeBytes: 21948, category: 'Shared Type / Role' },
  { path: 'src/types/construxa.ts', sizeBytes: 19134, category: 'Shared Type / Role' },
  { path: '.env.example', sizeBytes: 1455, category: 'Runner / Config' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

async function triggerBlobDownload(url: string, filename: string): Promise<void> {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) {
    throw new Error(`Download failed with status ${response.status}.`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

export const MigrationDownloadPage: React.FC = () => {
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const handleDownload = async (key: string, url: string, filename: string) => {
    setDownloadingKey(key);
    setFeedback(null);
    try {
      await triggerBlobDownload(url, filename);
      setFeedback({ kind: 'success', text: `Started download for ${filename}.` });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start download.';
      setFeedback({ kind: 'error', text: `${message} Use the direct link or open this preview in a new tab.` });
    } finally {
      setDownloadingKey(null);
    }
  };

  const sqlFiles = ARCHIVE_ENTRIES.filter((entry) => entry.sqlFile);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="space-y-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to CONSTRUXA
        </Link>
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
          Database Migration Package (001–005)
        </h1>
        <p className="text-sm text-slate-600 max-w-3xl leading-relaxed">
          Download the complete unmodified CONSTRUXA PostgreSQL migration archive containing all five SQL migrations
          (including Migration 001) and the supporting runner, pool, seed, and role configuration files. No{' '}
          <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">.env</code> file or
          credentials are included.
        </p>
      </div>

      <Panel className="p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-md bg-slate-900 text-white shrink-0">
              <FileArchive className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">construxa-migrations.zip</h2>
              <p className="text-sm text-slate-600 mt-0.5">
                13 files &middot; 40.3 KB (40,336 bytes) &middot; Migrations 001–005 + supporting TypeScript files
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() =>
                handleDownload('zip', '/api/v1/downloads/migrations.zip', 'construxa-migrations.zip')
              }
              disabled={downloadingKey === 'zip'}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors"
            >
              <Download className="h-4 w-4" />
              {downloadingKey === 'zip' ? 'Preparing ZIP...' : 'Download construxa-migrations.zip'}
            </button>

            <a
              href="/api/v1/downloads/migrations.zip"
              download="construxa-migrations.zip"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border border-slate-300 text-slate-800 rounded-md hover:bg-slate-50 transition-colors"
            >
              Direct ZIP link
            </a>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-md border px-3.5 py-2.5 text-sm ${
              feedback.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            {feedback.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="border-t border-slate-200 pt-4 text-xs text-slate-600 leading-relaxed">
          <strong className="font-semibold text-slate-800">Note on RLS policies:</strong> The original SQL migrations
          are preserved verbatim as generated and do not contain Row-Level Security (
          <code className="font-mono">CREATE POLICY</code>) statements. If this embedded preview frame blocks file
          saves, open the app preview in a new browser tab and click the download button again.
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Individual SQL Migrations (001–005)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Download each migration file individually if your browser flags ZIP archives.
          </p>
        </div>
        <div className="divide-y divide-slate-200">
          {sqlFiles.map((entry) => {
            const filename = entry.sqlFile!;
            const url = `/api/v1/downloads/migrations/${encodeURIComponent(filename)}`;
            return (
              <div
                key={filename}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileCode2 className="h-4 w-4 text-slate-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-mono text-sm text-slate-900 truncate">{filename}</div>
                    <div className="text-xs text-slate-500">{formatBytes(entry.sizeBytes)}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownload(filename, url, filename)}
                    disabled={downloadingKey === filename}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-60 transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingKey === filename ? 'Downloading...' : 'Download'}
                  </button>
                  <a
                    href={url}
                    download={filename}
                    className="px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 transition-colors"
                  >
                    Direct link
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            All 13 Files Included in the ZIP Archive
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 uppercase tracking-wide">
                <th className="px-6 py-2.5">Path</th>
                <th className="px-6 py-2.5">Type</th>
                <th className="px-6 py-2.5 text-right">Size</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ARCHIVE_ENTRIES.map((entry) => (
                <tr key={entry.path} className="hover:bg-slate-50/60">
                  <td className="px-6 py-2.5 font-mono text-xs text-slate-900 whitespace-nowrap">{entry.path}</td>
                  <td className="px-6 py-2.5 text-xs text-slate-600 whitespace-nowrap">{entry.category}</td>
                  <td className="px-6 py-2.5 text-xs text-slate-600 text-right font-mono whitespace-nowrap">
                    {formatBytes(entry.sizeBytes)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};
