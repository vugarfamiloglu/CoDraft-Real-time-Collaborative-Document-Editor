import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { IndexeddbPersistence } from 'y-indexeddb';
import { WS_BASE } from './api';
import { getStoredUser, getToken } from './auth';

// Each document gets exactly one Y.Doc, one WebsocketProvider (server sync),
// and one IndexeddbPersistence (offline mirror). Held in a module cache so
// navigating away and back doesn't tear everything down.
export interface DocConnection {
  documentId: string;
  ydoc: Y.Doc;
  ws: WebsocketProvider;
  idb: IndexeddbPersistence;
  destroy(): void;
}

const connections = new Map<string, DocConnection>();

export function getConnection(documentId: string): DocConnection {
  const existing = connections.get(documentId);
  if (existing) return existing;

  const ydoc = new Y.Doc();
  const idb = new IndexeddbPersistence(`codraft:${documentId}`, ydoc);

  // y-websocket appends `?roomname=<the second arg>` to the URL and joins us
  // to that room on the server. Our server reads the path `/yjs/:documentId`
  // (not the query string), so we encode the doc id into the path and pass
  // a dummy room name. We also pass the JWT as `token` (read by the server).
  const wsParams: Record<string, string> = {};
  const token = getToken();
  if (token) wsParams.token = token;

  const ws = new WebsocketProvider(
    `${WS_BASE}/yjs`,
    documentId,
    ydoc,
    { connect: true, params: wsParams },
  );

  // Set our awareness state so other clients see who we are.
  const user = getStoredUser();
  if (user) {
    ws.awareness.setLocalStateField('user', {
      id: user.id,
      name: user.full_name || user.email,
      color: user.color || '#6366f1',
    });
  }

  const connection: DocConnection = {
    documentId,
    ydoc,
    ws,
    idb,
    destroy() {
      try { ws.disconnect(); } catch {}
      try { ws.destroy(); } catch {}
      try { idb.destroy(); } catch {}
      try { ydoc.destroy(); } catch {}
      connections.delete(documentId);
    },
  };
  connections.set(documentId, connection);
  return connection;
}

export function releaseConnection(documentId: string) {
  const conn = connections.get(documentId);
  if (conn) conn.destroy();
}

// Useful when the user logs out — drop every cached connection.
export function releaseAll() {
  for (const conn of Array.from(connections.values())) conn.destroy();
}
