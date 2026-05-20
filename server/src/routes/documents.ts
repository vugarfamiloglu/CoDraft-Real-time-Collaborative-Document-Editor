import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import * as Y from 'yjs';
import { db, type DocumentRow, type UserRow } from '../db.js';
import { requireAuth } from '../auth/middleware.js';
import { ensureDocRoom, releaseDocRoom } from '../ws/docRoom.js';

export const documentsRouter = Router();

type Role = 'owner' | 'editor' | 'commenter' | 'viewer';

function userRoleOnDoc(userId: string, docId: string): Role | null {
  const doc = db.prepare(`SELECT owner_id FROM documents WHERE id = ?`).get(docId) as { owner_id: string } | undefined;
  if (!doc) return null;
  if (doc.owner_id === userId) return 'owner';
  const m = db.prepare(`SELECT role FROM document_members WHERE document_id = ? AND user_id = ?`)
              .get(docId, userId) as { role: Role } | undefined;
  return m?.role ?? null;
}

function canEdit(role: Role | null) {
  return role === 'owner' || role === 'editor';
}

function toDocDto(doc: DocumentRow, currentRole: Role) {
  return {
    id: doc.id,
    title: doc.title,
    owner_id: doc.owner_id,
    is_archived: !!doc.is_archived,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
    my_role: currentRole,
  };
}

documentsRouter.get('/', requireAuth, (req, res) => {
  const uid = req.userId!;
  const rows = db.prepare(`
    SELECT d.*, COALESCE(m.role, 'owner') AS my_role
    FROM documents d
    LEFT JOIN document_members m
      ON m.document_id = d.id AND m.user_id = @uid
    WHERE d.owner_id = @uid OR m.user_id = @uid
    ORDER BY d.updated_at DESC
  `).all({ uid }) as (DocumentRow & { my_role: Role })[];

  res.json(rows.map((r) => toDocDto(r, r.my_role)));
});

documentsRouter.post('/', requireAuth, (req, res) => {
  const title = (typeof req.body?.title === 'string' && req.body.title.trim()) || 'Untitled';
  const id = uuid();

  // Initialize an empty Y.Doc so the editor sees a valid state right away.
  const ydoc = new Y.Doc();
  const initialState = Buffer.from(Y.encodeStateAsUpdate(ydoc));
  ydoc.destroy();

  db.prepare(`
    INSERT INTO documents (id, title, owner_id, yjs_state)
    VALUES (?, ?, ?, ?)
  `).run(id, title, req.userId, initialState);

  const row = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(id) as DocumentRow;
  res.status(201).json(toDocDto(row, 'owner'));
});

documentsRouter.get('/:id', requireAuth, (req, res) => {
  const role = userRoleOnDoc(req.userId!, req.params.id);
  if (!role) { res.status(404).json({ error: 'document not found' }); return; }
  const row = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id) as DocumentRow;
  res.json(toDocDto(row, role));
});

documentsRouter.patch('/:id', requireAuth, (req, res) => {
  const role = userRoleOnDoc(req.userId!, req.params.id);
  if (!role) { res.status(404).json({ error: 'document not found' }); return; }
  if (!canEdit(role)) { res.status(403).json({ error: 'forbidden' }); return; }

  const updates: string[] = [];
  const params: any = { id: req.params.id };
  if (typeof req.body?.title === 'string') { updates.push('title = @title'); params.title = req.body.title.trim() || 'Untitled'; }
  if (typeof req.body?.is_archived === 'boolean') { updates.push('is_archived = @is_archived'); params.is_archived = req.body.is_archived ? 1 : 0; }
  if (!updates.length) { res.status(400).json({ error: 'nothing to update' }); return; }
  updates.push("updated_at = datetime('now')");
  db.prepare(`UPDATE documents SET ${updates.join(', ')} WHERE id = @id`).run(params);
  const row = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id) as DocumentRow;
  res.json(toDocDto(row, role));
});

documentsRouter.delete('/:id', requireAuth, (req, res) => {
  const role = userRoleOnDoc(req.userId!, req.params.id);
  if (!role) { res.status(404).json({ error: 'document not found' }); return; }
  if (role !== 'owner') { res.status(403).json({ error: 'only the owner can delete' }); return; }
  db.prepare(`DELETE FROM documents WHERE id = ?`).run(req.params.id);
  releaseDocRoom(req.params.id);
  res.status(204).end();
});

documentsRouter.get('/:id/members', requireAuth, (req, res) => {
  const role = userRoleOnDoc(req.userId!, req.params.id);
  if (!role) { res.status(404).json({ error: 'document not found' }); return; }
  const doc = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id) as DocumentRow;
  const owner = db.prepare(`SELECT id, email, full_name, color FROM users WHERE id = ?`).get(doc.owner_id);
  const members = db.prepare(`
    SELECT u.id, u.email, u.full_name, u.color, m.role
    FROM document_members m JOIN users u ON u.id = m.user_id
    WHERE m.document_id = ?
  `).all(req.params.id);
  res.json([{ ...owner, role: 'owner' }, ...members]);
});

documentsRouter.post('/:id/share', requireAuth, (req, res) => {
  const role = userRoleOnDoc(req.userId!, req.params.id);
  if (!role) { res.status(404).json({ error: 'document not found' }); return; }
  if (role !== 'owner') { res.status(403).json({ error: 'only the owner can share' }); return; }
  const { email, role: newRole } = req.body ?? {};
  if (typeof email !== 'string' || !['editor', 'commenter', 'viewer'].includes(newRole)) {
    res.status(400).json({ error: 'email and role (editor|commenter|viewer) required' });
    return;
  }
  const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email.toLowerCase().trim()) as UserRow | undefined;
  if (!user) { res.status(404).json({ error: 'no user with that email' }); return; }
  if (user.id === req.userId) { res.status(400).json({ error: 'cannot share with yourself' }); return; }
  db.prepare(`
    INSERT INTO document_members (document_id, user_id, role)
    VALUES (?, ?, ?)
    ON CONFLICT(document_id, user_id) DO UPDATE SET role = excluded.role
  `).run(req.params.id, user.id, newRole);
  res.json({ ok: true });
});

documentsRouter.delete('/:id/share/:userId', requireAuth, (req, res) => {
  const role = userRoleOnDoc(req.userId!, req.params.id);
  if (role !== 'owner') { res.status(403).json({ error: 'only the owner can unshare' }); return; }
  db.prepare(`DELETE FROM document_members WHERE document_id = ? AND user_id = ?`)
    .run(req.params.id, req.params.userId);
  res.status(204).end();
});

// Helper used by the WebSocket layer to bypass the HTTP DTO mapping.
export function getDocAccessForUser(userId: string, docId: string): Role | null {
  return userRoleOnDoc(userId, docId);
}

// Re-export so other modules can warm up a Y.Doc cache lazily.
export { ensureDocRoom };
