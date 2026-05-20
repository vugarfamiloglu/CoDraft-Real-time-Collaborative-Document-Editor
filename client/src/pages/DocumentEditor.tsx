import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, GitBranch, MessageSquare, Share2 } from 'lucide-react';
import type { Editor as TipTapEditor } from '@tiptap/react';
import Header from '../components/Header';
import Editor from '../components/Editor';
import PresenceList from '../components/PresenceList';
import ConnectionBadge from '../components/ConnectionBadge';
import CommentsPanel from '../components/CommentsPanel';
import VersionHistory from '../components/VersionHistory';
import ShareDialog from '../components/ShareDialog';
import { api } from '../lib/api';
import { getStoredUser } from '../lib/auth';
import { getConnection, releaseConnection } from '../lib/yjs';
import type { DocumentSummary, User } from '../lib/types';
import clsx from 'clsx';

type Panel = 'comments' | 'history' | null;

export default function DocumentEditor() {
  const { id } = useParams<{ id: string }>();
  const user = useMemo<User | null>(() => getStoredUser(), []);
  const [meta, setMeta] = useState<DocumentSummary | null>(null);
  const [editor, setEditor] = useState<TipTapEditor | null>(null);
  const [panel, setPanel] = useState<Panel>('comments');
  const [sharing, setSharing] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  const conn = useMemo(() => (id ? getConnection(id) : null), [id]);

  useEffect(() => {
    if (!id) return;
    api.get<DocumentSummary>(`/api/documents/${id}`)
      .then((d) => { setMeta(d); setTitleDraft(d.title); })
      .catch(() => { /* not found */ });
    return () => {
      // We *don't* releaseConnection here — `getConnection` caches and we want
      // navigating away/back to be instant. Release happens on logout.
    };
  }, [id]);

  async function renameDoc() {
    if (!meta || !titleDraft.trim() || titleDraft === meta.title) return;
    const updated = await api.patch<DocumentSummary>(`/api/documents/${meta.id}`, { title: titleDraft.trim() });
    setMeta(updated);
  }

  async function deleteDoc() {
    if (!meta) return;
    if (!confirm(`Delete "${meta.title}"? This is permanent.`)) return;
    await api.del(`/api/documents/${meta.id}`);
    releaseConnection(meta.id);
    window.location.href = '/documents';
  }

  if (!id || !user) return null;
  if (!conn || !meta) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <Header />
        <p className="p-6 text-sm text-slate-500">Loading document...</p>
      </div>
    );
  }

  const readOnly = meta.my_role === 'viewer' || meta.my_role === 'commenter';

  return (
    <div className="flex h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <Header>
        <Link to="/documents" className="btn-ghost p-1.5"><ArrowLeft className="h-4 w-4" /></Link>
        <input
          className="border-none bg-transparent text-base font-semibold focus:outline-none focus:ring-0"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={renameDoc}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          disabled={readOnly}
        />
        <span className="hidden text-xs uppercase text-slate-500 md:inline">· {meta.my_role}</span>
      </Header>

      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <ConnectionBadge provider={conn.ws} />
          <PresenceList provider={conn.ws} />
        </div>
        <div className="flex items-center gap-2">
          <PanelButton active={panel === 'comments'} onClick={() => setPanel(panel === 'comments' ? null : 'comments')}>
            <MessageSquare className="h-4 w-4" /> Comments
          </PanelButton>
          <PanelButton active={panel === 'history'} onClick={() => setPanel(panel === 'history' ? null : 'history')}>
            <GitBranch className="h-4 w-4" /> History
          </PanelButton>
          <button onClick={() => setSharing(true)} className="btn-secondary">
            <Share2 className="h-4 w-4" /> Share
          </button>
          {meta.my_role === 'owner' && (
            <button onClick={deleteDoc} className="btn-ghost text-xs text-red-500">Delete</button>
          )}
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <main className="flex-1 overflow-y-auto bg-white dark:bg-slate-900">
          <Editor
            ydoc={conn.ydoc}
            provider={conn.ws}
            user={user}
            readOnly={readOnly}
            onEditor={setEditor}
          />
        </main>
        {panel === 'comments' && (
          <CommentsPanel documentId={meta.id} editor={editor} ydoc={conn.ydoc} role={meta.my_role} />
        )}
        {panel === 'history' && (
          <VersionHistory documentId={meta.id} role={meta.my_role} onClose={() => setPanel(null)} />
        )}
      </div>

      {sharing && (
        <ShareDialog documentId={meta.id} myRole={meta.my_role} onClose={() => setSharing(false)} />
      )}
    </div>
  );
}

function PanelButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={clsx(
      'btn',
      active
        ? 'bg-brand-600 text-white hover:bg-brand-700'
        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
    )}>{children}</button>
  );
}
