import { useEffect, useState } from 'react';
import { GitBranch, RotateCcw, Save } from 'lucide-react';
import { api } from '../lib/api';
import type { Role, Version } from '../lib/types';
import { formatBytes, formatTime, timeAgo } from '../lib/format';
import clsx from 'clsx';

interface Props {
  documentId: string;
  role: Role;
  onClose: () => void;
}

export default function VersionHistory({ documentId, role, onClose }: Props) {
  const [versions, setVersions] = useState<Version[]>([]);
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const canRestore = role === 'owner' || role === 'editor';

  async function load() {
    const data = await api.get<Version[]>(`/api/documents/${documentId}/versions`);
    setVersions(data || []);
  }
  useEffect(() => { load(); }, [documentId]);

  async function snapshot() {
    setSaving(true);
    try {
      await api.post(`/api/documents/${documentId}/versions`, { label: label || 'Snapshot' });
      setLabel('');
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function restore(v: Version) {
    if (!confirm(`Restore "${v.label}" from ${timeAgo(v.created_at)}? A safety snapshot of the current state will be saved first.`)) return;
    await api.post(`/api/documents/${documentId}/versions/${v.id}/restore`);
    await load();
  }

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <GitBranch className="h-4 w-4 text-brand-500" /> Version history
        </h2>
        <button onClick={onClose} className="btn-ghost text-xs">Close</button>
      </div>

      {canRestore && (
        <div className="border-b border-slate-200 p-3 dark:border-slate-800">
          <input className="input mb-2 text-xs" placeholder="Label (optional)" value={label}
            onChange={(e) => setLabel(e.target.value)} />
          <button onClick={snapshot} disabled={saving} className="btn-primary w-full text-xs">
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save current snapshot'}
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {versions.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">No snapshots yet.</p>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {versions.map((v) => (
              <li key={v.id} className="p-3">
                <div className="flex items-start justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className={clsx('rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase',
                        v.kind === 'manual'
                          ? 'bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>
                        {v.kind}
                      </span>
                      <span className="truncate text-sm font-medium">{v.label}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500" title={formatTime(v.created_at)}>
                      {timeAgo(v.created_at)} · {formatBytes(v.byte_size)}
                    </p>
                    {v.author_name && (
                      <p className="text-xs" style={{ color: v.author_color ?? undefined }}>
                        by {v.author_name}
                      </p>
                    )}
                  </div>
                  {canRestore && (
                    <button onClick={() => restore(v)} className="btn-ghost p-1.5" title="Restore">
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
