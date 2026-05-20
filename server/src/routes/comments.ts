import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db, type CommentRow, type UserRow } from '../db.js';
import { requireAuth } from '../auth/middleware.js';
import { getDocAccessForUser } from './documents.js';

export const commentsRouter = Router();

type Role = 'owner' | 'editor' | 'commenter' | 'viewer';
function canComment(role: Role | null) {
  return role === 'owner' || role === 'editor' || role === 'commenter';
}

interface CommentDto {
  id: string;
  document_id: string;
  author: { id: string; full_name: string; email: string; color: string };
  anchor_from: string;
  anchor_to: string;
  selected_text: string;
  content: string;
  resolved: boolean;
  created_at: string;
  resolved_at: string | null;
  replies: { id: string; content: string; created_at: string; author: { id: string; full_name: string; color: string } }[];
}

function attachAuthor(rows: CommentRow[]): CommentDto[] {
  if (rows.length === 0) return [];
  const authorIds = Array.from(new Set(rows.map((r) => r.author_id)));
  const placeholders = authorIds.map(() => '?').join(',');
  const authors = db.prepare(
    `SELECT id, full_name, email, color FROM users WHERE id IN (${placeholders})`,
  ).all(...authorIds) as Pick<UserRow, 'id' | 'full_name' | 'email' | 'color'>[];
  const byId = new Map(authors.map((a) => [a.id, a]));

  const commentIds = rows.map((r) => r.id);
  const replyPh = commentIds.map(() => '?').join(',') || "''";
  const replyRows = commentIds.length === 0 ? [] : db.prepare(
    `SELECT * FROM comment_replies WHERE comment_id IN (${replyPh}) ORDER BY created_at ASC`,
  ).all(...commentIds) as { id: string; comment_id: string; author_id: string; content: string; created_at: string }[];

  const replyAuthors = new Map<string, Pick<UserRow, 'id' | 'full_name' | 'color'>>();
  if (replyRows.length) {
    const ids = Array.from(new Set(replyRows.map((r) => r.author_id)));
    const ph = ids.map(() => '?').join(',');
    const aut = db.prepare(`SELECT id, full_name, color FROM users WHERE id IN (${ph})`).all(...ids) as any[];
    for (const a of aut) replyAuthors.set(a.id, a);
  }

  return rows.map((c) => ({
    id: c.id,
    document_id: c.document_id,
    author: byId.get(c.author_id) ?? { id: c.author_id, full_name: 'Unknown', email: '', color: '#888' },
    anchor_from: c.anchor_from,
    anchor_to: c.anchor_to,
    selected_text: c.selected_text,
    content: c.content,
    resolved: !!c.resolved,
    created_at: c.created_at,
    resolved_at: c.resolved_at,
    replies: replyRows
      .filter((r) => r.comment_id === c.id)
      .map((r) => ({
        id: r.id,
        content: r.content,
        created_at: r.created_at,
        author: replyAuthors.get(r.author_id) ?? { id: r.author_id, full_name: 'Unknown', color: '#888' },
      })),
  }));
}

commentsRouter.get('/documents/:id/comments', requireAuth, (req, res) => {
  const role = getDocAccessForUser(req.userId!, req.params.id);
  if (!role) { res.status(404).json({ error: 'document not found' }); return; }
  const rows = db.prepare(
    `SELECT * FROM comments WHERE document_id = ? ORDER BY created_at ASC`,
  ).all(req.params.id) as CommentRow[];
  res.json(attachAuthor(rows));
});

commentsRouter.post('/documents/:id/comments', requireAuth, (req, res) => {
  const role = getDocAccessForUser(req.userId!, req.params.id);
  if (!canComment(role)) { res.status(403).json({ error: 'forbidden' }); return; }
  const { anchor_from, anchor_to, selected_text, content } = req.body ?? {};
  if (typeof anchor_from !== 'string' || typeof anchor_to !== 'string' || typeof content !== 'string' || !content.trim()) {
    res.status(400).json({ error: 'anchor_from, anchor_to, content required' });
    return;
  }
  const id = uuid();
  db.prepare(`
    INSERT INTO comments (id, document_id, author_id, anchor_from, anchor_to, selected_text, content)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.params.id, req.userId, anchor_from, anchor_to, String(selected_text ?? ''), content.trim());
  const row = db.prepare(`SELECT * FROM comments WHERE id = ?`).get(id) as CommentRow;
  res.status(201).json(attachAuthor([row])[0]);
});

commentsRouter.post('/comments/:commentId/replies', requireAuth, (req, res) => {
  const c = db.prepare(`SELECT * FROM comments WHERE id = ?`).get(req.params.commentId) as CommentRow | undefined;
  if (!c) { res.status(404).json({ error: 'comment not found' }); return; }
  const role = getDocAccessForUser(req.userId!, c.document_id);
  if (!canComment(role)) { res.status(403).json({ error: 'forbidden' }); return; }
  const content = String(req.body?.content ?? '').trim();
  if (!content) { res.status(400).json({ error: 'content required' }); return; }
  const id = uuid();
  db.prepare(`
    INSERT INTO comment_replies (id, comment_id, author_id, content)
    VALUES (?, ?, ?, ?)
  `).run(id, c.id, req.userId, content);
  res.status(201).json({ id });
});

commentsRouter.patch('/comments/:commentId', requireAuth, (req, res) => {
  const c = db.prepare(`SELECT * FROM comments WHERE id = ?`).get(req.params.commentId) as CommentRow | undefined;
  if (!c) { res.status(404).json({ error: 'comment not found' }); return; }
  const role = getDocAccessForUser(req.userId!, c.document_id);
  if (!canComment(role)) { res.status(403).json({ error: 'forbidden' }); return; }
  if (typeof req.body?.resolved === 'boolean') {
    db.prepare(`UPDATE comments SET resolved = ?, resolved_at = CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE id = ?`)
      .run(req.body.resolved ? 1 : 0, req.body.resolved ? 1 : 0, c.id);
  }
  if (typeof req.body?.content === 'string' && req.body.content.trim()) {
    if (c.author_id !== req.userId) { res.status(403).json({ error: 'only author can edit' }); return; }
    db.prepare(`UPDATE comments SET content = ? WHERE id = ?`).run(req.body.content.trim(), c.id);
  }
  res.json({ ok: true });
});

commentsRouter.delete('/comments/:commentId', requireAuth, (req, res) => {
  const c = db.prepare(`SELECT * FROM comments WHERE id = ?`).get(req.params.commentId) as CommentRow | undefined;
  if (!c) { res.status(404).json({ error: 'comment not found' }); return; }
  const role = getDocAccessForUser(req.userId!, c.document_id);
  if (c.author_id !== req.userId && role !== 'owner') {
    res.status(403).json({ error: 'forbidden' });
    return;
  }
  db.prepare(`DELETE FROM comments WHERE id = ?`).run(c.id);
  res.status(204).end();
});
