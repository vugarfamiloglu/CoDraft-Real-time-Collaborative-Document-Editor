import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, Plus, Search } from 'lucide-react';
import Header from '../components/Header';
import { api } from '../lib/api';
import type { DocumentSummary } from '../lib/types';
import { timeAgo } from '../lib/format';
import clsx from 'clsx';

export default function DocumentList() {
  const nav = useNavigate();
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);

  async function load() {
    try {
      const data = await api.get<DocumentSummary[]>('/api/documents');
      setDocs(data || []);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  async function createDoc() {
    setCreating(true);
    try {
      const d = await api.post<DocumentSummary>('/api/documents', { title: 'Untitled document' });
      nav(`/documents/${d.id}`);
    } finally {
      setCreating(false);
    }
  }

  const filtered = docs.filter((d) => !q || d.title.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <Header />
      <main className="container mx-auto max-w-5xl px-6 py-8">
        <div className="mb-6 flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold">Documents</h1>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className="input pl-9" placeholder="Search..." value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <button onClick={createDoc} disabled={creating} className="btn-primary">
              <Plus className="h-4 w-4" /> {creating ? 'Creating...' : 'New document'}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="card p-10 text-center text-sm text-slate-500">Loading...</div>
        ) : filtered.length === 0 ? (
          <div className="card p-16 text-center">
            <FileText className="mx-auto mb-3 h-10 w-10 text-slate-400" />
            <p className="text-slate-500">No documents yet.</p>
            <button onClick={createDoc} className="btn-primary mt-4">
              <Plus className="h-4 w-4" /> Create your first document
            </button>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((d) => (
              <Link key={d.id} to={`/documents/${d.id}`}
                className="card group p-5 transition-all hover:border-brand-500/50 hover:shadow-lg">
                <div className="flex items-start justify-between">
                  <FileText className="h-8 w-8 text-brand-500" />
                  <RoleBadge role={d.my_role} />
                </div>
                <h3 className="mt-3 truncate text-base font-semibold group-hover:text-brand-500">
                  {d.title}
                </h3>
                <p className="mt-1 text-xs text-slate-500">Updated {timeAgo(d.updated_at)}</p>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function RoleBadge({ role }: { role: string }) {
  const cls = {
    owner: 'bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300',
    editor: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    commenter: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    viewer: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  }[role as 'owner' | 'editor' | 'commenter' | 'viewer'] ?? 'bg-slate-200';
  return <span className={clsx('rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase', cls)}>{role}</span>;
}
