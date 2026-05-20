import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import * as Y from 'yjs';
import { db, type VersionRow } from '../db.js';
import { requireAuth } from '../auth/middleware.js';
import { getDocAccessForUser } from './documents.js';
import { applyExternalUpdate, ensureDocRoom } from '../ws/docRoom.js';

export const versionsRouter = Router();

versionsRouter.get('/documents/:id/versions', requireAuth, (req, res) => {
  const role = getDocAccessForUser(req.userId!, req.params.id);
  if (!role) { res.status(404).json({ error: 'document not found' }); return; }
  const rows = db.prepare(`
    SELECT v.id, v.document_id, v.kind, v.label, v.created_by, v.byte_size, v.created_at,
           u.full_name AS author_name, u.color AS author_color
    FROM versions v LEFT JOIN users u ON u.id = v.created_by
    WHERE v.document_id = ?
    ORDER BY v.created_at DESC
  `).all(req.params.id);
  res.json(rows);
});

versionsRouter.post('/documents/:id/versions', requireAuth, async (req, res) => {
  const role = getDocAccessForUser(req.userId!, req.params.id);
  if (!role || role === 'viewer') { res.status(403).json({ error: 'forbidden' }); return; }

  const label = (typeof req.body?.label === 'string' ? req.body.label.trim() : '') || 'Snapshot';
  const room = await ensureDocRoom(req.params.id);
  const state = Buffer.from(Y.encodeStateAsUpdate(room.ydoc));

  const id = uuid();
  db.prepare(`
    INSERT INTO versions (id, document_id, kind, label, created_by, state, byte_size)
    VALUES (?, ?, 'manual', ?, ?, ?, ?)
  `).run(id, req.params.id, label, req.userId, state, state.length);
  res.status(201).json({ id, byte_size: state.length });
});

versionsRouter.post('/documents/:id/versions/:vid/restore', requireAuth, async (req, res) => {
  const role = getDocAccessForUser(req.userId!, req.params.id);
  if (!role || role === 'viewer' || role === 'commenter') {
    res.status(403).json({ error: 'forbidden' });
    return;
  }
  const version = db.prepare(`SELECT * FROM versions WHERE id = ? AND document_id = ?`)
    .get(req.params.vid, req.params.id) as VersionRow | undefined;
  if (!version) { res.status(404).json({ error: 'version not found' }); return; }

  // Take a safety snapshot of the current state before overwriting, so the
  // restore itself is undoable.
  const room = await ensureDocRoom(req.params.id);
  const safetyState = Buffer.from(Y.encodeStateAsUpdate(room.ydoc));
  db.prepare(`
    INSERT INTO versions (id, document_id, kind, label, created_by, state, byte_size)
    VALUES (?, ?, 'auto', ?, ?, ?, ?)
  `).run(uuid(), req.params.id, 'Before restore', req.userId, safetyState, safetyState.length);

  // Apply the historical state to the live Y.Doc. Yjs's CRDT semantics will
  // merge it with whatever's currently there — effectively making the historical
  // state the new baseline. Any concurrent unsaved edits from connected clients
  // will then merge on top.
  applyExternalUpdate(req.params.id, new Uint8Array(version.state), 'restore');
  res.json({ ok: true });
});
