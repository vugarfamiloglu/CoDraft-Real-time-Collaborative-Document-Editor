import { useEffect, useState } from 'react';
import { Check, MessageSquarePlus, X } from 'lucide-react';
import * as Y from 'yjs';
import type { Editor as TipTapEditor } from '@tiptap/react';
import { api } from '../lib/api';
import type { Comment, Role } from '../lib/types';
import { initials, timeAgo } from '../lib/format';

interface Props {
  documentId: string;
  editor: TipTapEditor | null;
  ydoc: Y.Doc;
  role: Role;
}

// Yjs relative positions stay attached to "this character" even when other
// users insert/delete text around it. We encode the position as base64 so it
// can be stored in a SQL TEXT column.
function encodeRel(ydoc: Y.Doc, index: number): string {
  const fragment = ydoc.getXmlFragment('prosemirror');
  const rel = Y.createRelativePositionFromTypeIndex(fragment as any, index);
  const bytes = Y.encodeRelativePosition(rel);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export default function CommentsPanel({ documentId, editor, ydoc, role }: Props) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [draft, setDraft] = useState('');
  const [showResolved, setShowResolved] = useState(false);
  const canComment = role === 'owner' || role === 'editor' || role === 'commenter';

  async function load() {
    try {
      const data = await api.get<Comment[]>(`/api/documents/${documentId}/comments`);
      setComments(data || []);
    } catch { /* ignore */ }
  }
  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [documentId]);

  async function addComment() {
    if (!editor || !draft.trim()) return;
    const { from, to } = editor.state.selection;
    if (from === to) {
      alert('Highlight some text first, then add a comment.');
      return;
    }
    const anchorFrom = encodeRel(ydoc, from);
    const anchorTo   = encodeRel(ydoc, to);
    const selected   = editor.state.doc.textBetween(from, to, ' ');
    await api.post(`/api/documents/${documentId}/comments`, {
      anchor_from: anchorFrom,
      anchor_to: anchorTo,
      selected_text: selected,
      content: draft.trim(),
    });
    setDraft('');
    load();
  }

  async function toggleResolve(c: Comment) {
    await api.patch(`/api/comments/${c.id}`, { resolved: !c.resolved });
    load();
  }

  async function reply(c: Comment, content: string) {
    if (!content.trim()) return;
    await api.post(`/api/comments/${c.id}/replies`, { content: content.trim() });
    load();
  }

  async function remove(c: Comment) {
    if (!confirm('Delete this comment thread?')) return;
    await api.del(`/api/comments/${c.id}`);
    load();
  }

  const visible = comments.filter((c) => showResolved || !c.resolved);

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <h2 className="text-sm font-semibold">Comments</h2>
        <button onClick={() => setShowResolved((v) => !v)} className="text-xs text-brand-500 hover:underline">
          {showResolved ? 'Hide resolved' : 'Show resolved'}
        </button>
      </div>

      {canComment && (
        <div className="border-b border-slate-200 p-3 dark:border-slate-800">
          <textarea
            className="input resize-none"
            rows={2}
            placeholder="Highlight text in the editor, then write your comment..."
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button onClick={addComment} disabled={!draft.trim()}
            className="btn-primary mt-2 w-full text-xs">
            <MessageSquarePlus className="h-3.5 w-3.5" /> Add comment
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">No comments yet.</p>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {visible.map((c) => (
              <CommentItem key={c.id} comment={c} canComment={canComment}
                onResolve={() => toggleResolve(c)}
                onReply={(content) => reply(c, content)}
                onDelete={() => remove(c)} />
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}

function CommentItem({
  comment, canComment, onResolve, onReply, onDelete,
}: {
  comment: Comment;
  canComment: boolean;
  onResolve: () => void;
  onReply: (content: string) => void;
  onDelete: () => void;
}) {
  const [replyText, setReplyText] = useState('');
  return (
    <li className={comment.resolved ? 'p-3 opacity-60' : 'p-3'}>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
          style={{ backgroundColor: comment.author.color }}>
          {initials(comment.author.full_name || comment.author.email)}
        </span>
        <div className="flex-1 text-sm">
          <div className="flex items-center justify-between">
            <span className="font-medium">{comment.author.full_name || comment.author.email}</span>
            <span className="text-xs text-slate-500">{timeAgo(comment.created_at)}</span>
          </div>
          {comment.selected_text && (
            <blockquote className="mt-1 border-l-2 border-brand-500/40 bg-slate-100 px-2 py-1 text-xs italic text-slate-600 dark:bg-slate-800/50 dark:text-slate-400">
              "{comment.selected_text.length > 100 ? comment.selected_text.slice(0, 100) + '...' : comment.selected_text}"
            </blockquote>
          )}
          <p className="mt-1 text-sm">{comment.content}</p>
          {comment.replies.length > 0 && (
            <ul className="mt-2 space-y-2 border-l-2 border-slate-200 pl-3 dark:border-slate-700">
              {comment.replies.map((r) => (
                <li key={r.id} className="text-xs">
                  <div className="flex items-center gap-1">
                    <span className="font-medium" style={{ color: r.author.color }}>{r.author.full_name}</span>
                    <span className="text-slate-500">· {timeAgo(r.created_at)}</span>
                  </div>
                  <p className="mt-0.5">{r.content}</p>
                </li>
              ))}
            </ul>
          )}
          {canComment && !comment.resolved && (
            <div className="mt-2 flex items-center gap-1">
              <input
                className="input flex-1 text-xs"
                placeholder="Reply..."
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && replyText.trim()) {
                    onReply(replyText); setReplyText('');
                  }
                }}
              />
              <button onClick={onResolve} className="btn-ghost p-1.5" title="Resolve">
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              </button>
              <button onClick={onDelete} className="btn-ghost p-1.5" title="Delete">
                <X className="h-3.5 w-3.5 text-red-500" />
              </button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
