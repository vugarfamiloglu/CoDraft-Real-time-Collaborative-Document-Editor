import { useEffect, useState } from 'react';
import { Mail, X } from 'lucide-react';
import { api } from '../lib/api';
import type { DocumentMember, Role } from '../lib/types';
import { initials } from '../lib/format';

interface Props {
  documentId: string;
  myRole: Role;
  onClose: () => void;
}

export default function ShareDialog({ documentId, myRole, onClose }: Props) {
  const [members, setMembers] = useState<DocumentMember[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'editor' | 'commenter' | 'viewer'>('editor');
  const [error, setError] = useState<string | null>(null);
  const isOwner = myRole === 'owner';

  async function load() {
    try {
      const data = await api.get<DocumentMember[]>(`/api/documents/${documentId}/members`);
      setMembers(data || []);
    } catch { /* ignore */ }
  }
  useEffect(() => { load(); }, [documentId]);

  async function share() {
    setError(null);
    try {
      await api.post(`/api/documents/${documentId}/share`, { email, role });
      setEmail('');
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function unshare(userId: string) {
    if (!confirm('Remove this collaborator?')) return;
    await api.del(`/api/documents/${documentId}/share/${userId}`);
    load();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="card w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Share document</h2>
          <button onClick={onClose} className="btn-ghost p-1.5"><X className="h-4 w-4" /></button>
        </div>

        {isOwner && (
          <>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input type="email" className="input pl-9" placeholder="teammate@example.com"
                  value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <select className="input w-32" value={role} onChange={(e) => setRole(e.target.value as any)}>
                <option value="editor">Editor</option>
                <option value="commenter">Commenter</option>
                <option value="viewer">Viewer</option>
              </select>
            </div>
            <button onClick={share} disabled={!email.trim()} className="btn-primary mt-2 w-full">Invite</button>
            {error && <div className="mt-2 text-xs text-red-500">{error}</div>}
            <hr className="my-4 border-slate-200 dark:border-slate-800" />
          </>
        )}

        <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">People with access</h3>
        <ul className="space-y-2">
          {members.map((m) => (
            <li key={m.id} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold text-white"
                  style={{ backgroundColor: m.color }}>{initials(m.full_name || m.email)}</span>
                <div className="text-sm">
                  <div className="font-medium">{m.full_name || m.email}</div>
                  <div className="text-xs text-slate-500">{m.email}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs uppercase dark:bg-slate-800">
                  {m.role}
                </span>
                {isOwner && m.role !== 'owner' && (
                  <button onClick={() => unshare(m.id)} className="btn-ghost p-1 text-xs">
                    <X className="h-3.5 w-3.5 text-red-500" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
