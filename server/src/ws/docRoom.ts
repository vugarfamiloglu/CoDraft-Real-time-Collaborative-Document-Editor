import * as Y from 'yjs';
import { Awareness } from 'y-protocols/awareness';
import type { WebSocket } from 'ws';
import { db, type DocumentRow } from '../db.js';
import { config } from '../config.js';

// A DocRoom is one Y.Doc shared by every client connected to a single document.
// The server holds it in memory while at least one client is connected, and
// debounces persistence to SQLite.
//
// Lifecycle:
//   - First client triggers `ensureDocRoom`, which loads the persisted state.
//   - Subsequent clients join the same Y.Doc instance.
//   - When the last client leaves, we save once more and release the room
//     after a grace period (so a quick reconnect doesn't thrash the cache).
export interface DocRoom {
  documentId: string;
  ydoc: Y.Doc;
  awareness: Awareness;
  clients: Set<WebSocket>;
  // pending = there's an unpersisted change; saver writes when the timer fires.
  pendingSave: boolean;
  saveTimer: NodeJS.Timeout | null;
  // Grace period before evicting the cached Y.Doc after the last client leaves.
  releaseTimer: NodeJS.Timeout | null;
}

const rooms = new Map<string, DocRoom>();

export async function ensureDocRoom(documentId: string): Promise<DocRoom> {
  const existing = rooms.get(documentId);
  if (existing) {
    if (existing.releaseTimer) {
      clearTimeout(existing.releaseTimer);
      existing.releaseTimer = null;
    }
    return existing;
  }

  const row = db.prepare(`SELECT yjs_state FROM documents WHERE id = ?`).get(documentId) as
    | { yjs_state: Buffer | null }
    | undefined;
  if (!row) throw new Error(`document ${documentId} does not exist`);

  const ydoc = new Y.Doc();
  if (row.yjs_state && row.yjs_state.length > 0) {
    Y.applyUpdate(ydoc, new Uint8Array(row.yjs_state));
  }
  const awareness = new Awareness(ydoc);
  // Awareness includes the local server state by default — we don't want the
  // server to broadcast a fake client, so clear it.
  awareness.setLocalState(null);

  const room: DocRoom = {
    documentId,
    ydoc,
    awareness,
    clients: new Set(),
    pendingSave: false,
    saveTimer: null,
    releaseTimer: null,
  };

  ydoc.on('update', (_update: Uint8Array, origin: any) => {
    if (origin === 'persistence') return; // we triggered it ourselves
    room.pendingSave = true;
    scheduleSave(room);
  });

  rooms.set(documentId, room);
  return room;
}

function scheduleSave(room: DocRoom) {
  if (room.saveTimer) return;
  room.saveTimer = setTimeout(() => {
    room.saveTimer = null;
    if (!room.pendingSave) return;
    persist(room);
  }, config.persistenceIntervalMs);
}

function persist(room: DocRoom) {
  try {
    const state = Buffer.from(Y.encodeStateAsUpdate(room.ydoc));
    db.prepare(`UPDATE documents SET yjs_state = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(state, room.documentId);
    room.pendingSave = false;
  } catch (err) {
    console.error('[docRoom] persist failed', room.documentId, err);
  }
}

export function addClient(room: DocRoom, ws: WebSocket) {
  room.clients.add(ws);
  if (room.releaseTimer) {
    clearTimeout(room.releaseTimer);
    room.releaseTimer = null;
  }
}

export function removeClient(room: DocRoom, ws: WebSocket) {
  room.clients.delete(ws);
  if (room.clients.size === 0) {
    // Save immediately and schedule eviction.
    persist(room);
    if (room.releaseTimer) clearTimeout(room.releaseTimer);
    room.releaseTimer = setTimeout(() => {
      // Double-check nobody re-joined.
      if (room.clients.size === 0) {
        room.ydoc.destroy();
        rooms.delete(room.documentId);
      }
    }, 60_000);
  }
}

export function releaseDocRoom(documentId: string) {
  const room = rooms.get(documentId);
  if (!room) return;
  if (room.saveTimer) clearTimeout(room.saveTimer);
  if (room.releaseTimer) clearTimeout(room.releaseTimer);
  room.ydoc.destroy();
  rooms.delete(documentId);
}

// Apply an update from outside the WS pipeline (used by version restore).
// Broadcasts to currently-connected clients so they see the change live.
export function applyExternalUpdate(documentId: string, update: Uint8Array, origin: string) {
  const room = rooms.get(documentId);
  if (!room) return;
  Y.applyUpdate(room.ydoc, update, origin);
  room.pendingSave = true;
  scheduleSave(room);
}

// ---- snapshot worker (auto-versioning) ----

let snapshotTimer: NodeJS.Timeout | null = null;

export function startSnapshotWorker() {
  if (snapshotTimer) return;
  const intervalMs = Math.max(60_000, config.snapshotIntervalMinutes * 60_000);
  snapshotTimer = setInterval(() => {
    for (const room of rooms.values()) {
      try {
        const state = Buffer.from(Y.encodeStateAsUpdate(room.ydoc));
        if (state.length === 0) continue;
        // Skip if the previous auto-snapshot is identical (no churn).
        const last = db.prepare(
          `SELECT byte_size FROM versions WHERE document_id = ? AND kind = 'auto' ORDER BY created_at DESC LIMIT 1`,
        ).get(room.documentId) as { byte_size: number } | undefined;
        if (last && last.byte_size === state.length) continue;
        db.prepare(`
          INSERT INTO versions (id, document_id, kind, label, state, byte_size)
          VALUES (?, ?, 'auto', ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          room.documentId,
          `Auto snapshot · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
          state,
          state.length,
        );
      } catch (err) {
        console.error('[snapshot] failed', room.documentId, err);
      }
    }
  }, intervalMs);
  console.log(`[snapshot] worker scheduled every ${config.snapshotIntervalMinutes}m`);
}

export function stopSnapshotWorker() {
  if (snapshotTimer) {
    clearInterval(snapshotTimer);
    snapshotTimer = null;
  }
}
