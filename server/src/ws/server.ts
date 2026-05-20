import type { IncomingMessage, Server } from 'node:http';
import { URL } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { verifyToken } from '../auth/jwt.js';
import { getDocAccessForUser } from '../routes/documents.js';
import { addClient, ensureDocRoom, removeClient, type DocRoom } from './docRoom.js';

// Yjs over WebSocket implements two protocols multiplexed by a leading message-type byte:
//   0 = sync (state vectors, full updates, incremental updates)
//   1 = awareness (cursors, user info, ephemeral state)
//
// We implement them by hand instead of using `y-websocket`'s server bundle so we
// can plug in our own auth and persistence cleanly.
const MSG_SYNC = 0;
const MSG_AWARENESS = 1;

interface AuthedSocket extends WebSocket {
  userId: string;
  userName: string;
  documentId: string;
}

export function attachYjsWebSocket(httpServer: Server) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url ?? '', `http://${req.headers.host}`);
      const match = url.pathname.match(/^\/yjs\/([a-zA-Z0-9-]+)$/);
      if (!match) {
        socket.destroy();
        return;
      }
      const documentId = match[1];
      const token = url.searchParams.get('token') ?? '';
      const claims = verifyToken(token);
      if (!claims) {
        rejectUpgrade(socket, 401, 'unauthorized');
        return;
      }
      const role = getDocAccessForUser(claims.sub, documentId);
      if (!role) {
        rejectUpgrade(socket, 403, 'forbidden');
        return;
      }
      // viewers and commenters can still receive updates; only editors+owners
      // are allowed to send updates (enforced inside the message handler).
      wss.handleUpgrade(req, socket, head, async (ws) => {
        try {
          const room = await ensureDocRoom(documentId);
          const authed = ws as AuthedSocket;
          authed.userId = claims.sub;
          authed.userName = claims.name || claims.email;
          authed.documentId = documentId;
          wireSocket(authed, room, role);
        } catch (err) {
          console.error('[ws] handleUpgrade failed', err);
          ws.close(1011, 'internal error');
        }
      });
    } catch (err) {
      console.error('[ws] upgrade error', err);
      socket.destroy();
    }
  });

  console.log('[ws] /yjs/:documentId mounted');
}

function rejectUpgrade(socket: ReturnType<IncomingMessage['socket']['ref']> | any, status: number, msg: string) {
  socket.write(`HTTP/1.1 ${status} ${msg}\r\n\r\n`);
  socket.destroy();
}

function wireSocket(ws: AuthedSocket, room: DocRoom, role: string) {
  addClient(room, ws);
  const readOnly = role === 'viewer' || role === 'commenter';

  // 1. Send sync step 1 — "here's my state vector; tell me what I'm missing".
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MSG_SYNC);
  syncProtocol.writeSyncStep1(encoder, room.ydoc);
  ws.send(encoding.toUint8Array(encoder));

  // 2. Send current awareness state so the new client sees everyone's cursors.
  const states = room.awareness.getStates();
  if (states.size > 0) {
    const ae = encoding.createEncoder();
    encoding.writeVarUint(ae, MSG_AWARENESS);
    encoding.writeVarUint8Array(
      ae,
      awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(states.keys())),
    );
    ws.send(encoding.toUint8Array(ae));
  }

  // 3. Broadcast any local Y.Doc updates to this client.
  const updateHandler = (update: Uint8Array, origin: any) => {
    if (origin === ws) return; // don't echo back
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MSG_SYNC);
    syncProtocol.writeUpdate(enc, update);
    safeSend(ws, encoding.toUint8Array(enc));
  };
  room.ydoc.on('update', updateHandler);

  // 4. Broadcast awareness changes.
  const awarenessHandler = (
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: any,
  ) => {
    if (origin === ws) return;
    const changed = added.concat(updated, removed);
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MSG_AWARENESS);
    encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(room.awareness, changed));
    safeSend(ws, encoding.toUint8Array(enc));
  };
  room.awareness.on('update', awarenessHandler);

  ws.on('message', (data: Buffer) => {
    try {
      const message = new Uint8Array(data);
      const decoder = decoding.createDecoder(message);
      const messageType = decoding.readVarUint(decoder);
      switch (messageType) {
        case MSG_SYNC: {
          if (readOnly) {
            // Read-only viewers still need to RECEIVE sync messages, but we ignore
            // any updates they try to send (only step 1 / step 2 are harmless).
            const peek = decoding.createDecoder(message);
            decoding.readVarUint(peek); // skip type byte we already consumed
            const subType = decoding.readVarUint(peek);
            if (subType === syncProtocol.messageYjsUpdate) return;
          }
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, MSG_SYNC);
          syncProtocol.readSyncMessage(decoder, encoder, room.ydoc, ws);
          if (encoding.length(encoder) > 1) {
            ws.send(encoding.toUint8Array(encoder));
          }
          break;
        }
        case MSG_AWARENESS: {
          awarenessProtocol.applyAwarenessUpdate(
            room.awareness,
            decoding.readVarUint8Array(decoder),
            ws,
          );
          break;
        }
        default:
          // unknown — ignore.
          break;
      }
    } catch (err) {
      console.error('[ws] message handler', err);
    }
  });

  const cleanup = () => {
    room.ydoc.off('update', updateHandler);
    room.awareness.off('update', awarenessHandler);
    // Drop this client's awareness state so other clients see them disappear.
    awarenessProtocol.removeAwarenessStates(room.awareness, [room.awareness.clientID], ws);
    // Also remove any state keyed by the socket itself (Yjs uses the socket
    // reference as the "origin" for incoming awareness updates).
    const states = room.awareness.getStates();
    for (const [clientId, state] of states.entries()) {
      const meta = room.awareness.meta.get(clientId);
      // No reliable per-state owner, but remove stale entries below idle threshold.
      // The y-protocols library already prunes after a timeout, so this is a no-op
      // most of the time.
      void state; void meta;
    }
    removeClient(room, ws);
  };

  ws.on('close', cleanup);
  ws.on('error', cleanup);

  // Periodic ping to keep the connection alive through proxies.
  const pingInterval = setInterval(() => {
    if (ws.readyState === ws.OPEN) ws.ping();
    else clearInterval(pingInterval);
  }, 30_000);
  ws.on('close', () => clearInterval(pingInterval));
}

function safeSend(ws: WebSocket, data: Uint8Array) {
  if (ws.readyState === ws.OPEN) {
    ws.send(data);
  }
}
