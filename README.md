# CoDraft — Real-time Collaborative Document Editor

> Multi-user collaborative editor with CRDT-based conflict-free sync, live cursors, comments, version history, and offline-first behavior. Like Google Docs, minus the surveillance.

CoDraft is a self-hostable, open-source document editor built around [Yjs](https://yjs.dev) — the gold-standard CRDT for collaborative software. Multiple people edit the same document at the same time, see each other's cursors live, leave comments, browse version history, and keep working even when their internet drops.

No AI involved — just solid real-time and distributed-data engineering.

---

## Highlights

| Feature | How it works |
|---|---|
| **Multi-user editing** | Yjs CRDT — every concurrent edit merges cleanly with no conflicts |
| **Live cursors & selections** | Yjs awareness protocol streams cursor positions in real time |
| **Offline mode** | `y-indexeddb` mirrors the doc in the browser; edits queue and sync on reconnect |
| **Comments** | Anchored to text ranges via Yjs relative positions (survive concurrent edits) |
| **Version history** | Periodic snapshots saved to SQLite; restore any past version |
| **Sharing** | Per-document permissions: owner, editor, commenter, viewer |
| **Rich text** | TipTap (built on ProseMirror) with the `y-prosemirror` binding |
| **Auth** | JWT bearer + bcrypt — first user becomes admin |
| **Self-hosted** | One Docker compose command. Your data, your server. |

---

## Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 18 + TypeScript + Vite + Tailwind CSS |
| **Editor** | TipTap (ProseMirror) + `@tiptap/extension-collaboration` + `@tiptap/extension-collaboration-cursor` |
| **CRDT** | Yjs + `y-websocket` (transport) + `y-indexeddb` (offline) + `y-protocols` (sync/awareness) |
| **Backend** | Node.js 20 + TypeScript + Express + `ws` (WebSocket) |
| **Storage** | SQLite via `better-sqlite3` — synchronous, fast, no setup |
| **Auth** | JWT (`jsonwebtoken`) + BCrypt (`bcryptjs`) |

---

## How the CRDT layer works

When you open a document in CoDraft, the client:

1. Connects to `ws://server/yjs/:documentId?token=...` (auth checked on upgrade).
2. The server loads (or creates) an in-memory `Y.Doc` for that document.
3. The client and server exchange a **sync step 1 / step 2 / step 3** handshake (defined by `y-protocols/sync`), bringing both sides to the same state.
4. Any local edit produces a CRDT **update** which is broadcast to every connected client and applied to the server's `Y.Doc`.
5. **Awareness** (cursor positions, user name, color) is multiplexed on the same socket via `y-protocols/awareness`.
6. The server **persists** the Y.Doc state to SQLite every few seconds (or N updates) as a binary blob. On the next open, it's restored.
7. **Snapshots** for the version history are full encodings of the Y.Doc state at a point in time. Restoring rolls back to that snapshot.
8. **Offline:** `y-indexeddb` mirrors the doc in the browser's IndexedDB. When the WebSocket drops, edits keep applying locally; on reconnect, Yjs syncs the differences automatically.

---

## Project layout

```
CoDraft Editor/
├── server/                          # Node.js + Express + WS
│   ├── src/
│   │   ├── index.ts                 # HTTP + WS entry
│   │   ├── config.ts
│   │   ├── db.ts                    # better-sqlite3 + migrations
│   │   ├── auth/
│   │   │   ├── jwt.ts
│   │   │   └── middleware.ts
│   │   ├── routes/
│   │   │   ├── auth.ts
│   │   │   ├── documents.ts
│   │   │   ├── comments.ts
│   │   │   └── versions.ts
│   │   └── ws/
│   │       ├── server.ts            # WebSocket upgrade + per-doc rooms
│   │       ├── docRoom.ts           # Y.Doc cache + broadcast
│   │       └── persistence.ts       # debounced save to SQLite
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env.example
│   └── Dockerfile
│
├── client/                          # React + Vite + TipTap + Yjs
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── index.css
│   │   ├── lib/
│   │   │   ├── api.ts
│   │   │   ├── auth.ts
│   │   │   ├── yjs.ts               # Y.Doc + providers per document
│   │   │   └── types.ts
│   │   ├── components/
│   │   │   ├── AuthGate.tsx
│   │   │   ├── Sidebar.tsx
│   │   │   ├── Header.tsx
│   │   │   ├── Editor.tsx           # TipTap + collab cursors
│   │   │   ├── PresenceList.tsx
│   │   │   ├── CommentsPanel.tsx
│   │   │   ├── VersionHistory.tsx
│   │   │   ├── ShareDialog.tsx
│   │   │   └── ConnectionBadge.tsx
│   │   └── pages/
│   │       ├── Landing.tsx
│   │       ├── Login.tsx
│   │       ├── Register.tsx
│   │       ├── DocumentList.tsx
│   │       └── DocumentEditor.tsx
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── tailwind.config.ts
│   └── Dockerfile
│
├── docker-compose.yml
├── .gitignore
└── README.md
```

---

## Quick start

### 1. Server

```bash
cd server
cp .env.example .env
npm install
npm run dev
```

Server listens on `http://localhost:4000` (HTTP) and `ws://localhost:4000/yjs/:docId` (WebSocket).

### 2. Client

```bash
cd client
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`. Register the first user (becomes admin), create a document, and start typing. To test multi-user, open the same document in a second browser/incognito window and sign in as a different user.

### 3. Or: one command with Docker

```bash
docker compose up --build
```

Client at `http://localhost:5173`, server at `http://localhost:4000`.

---

## API reference

### Auth
- `POST /api/auth/register` — first user becomes admin
- `POST /api/auth/login`
- `GET  /api/me`

### Documents
- `GET    /api/documents`             — list documents I can access
- `POST   /api/documents`             — create new
- `GET    /api/documents/:id`         — metadata
- `PATCH  /api/documents/:id`         — rename, archive
- `DELETE /api/documents/:id`         — owner only
- `POST   /api/documents/:id/share`   — add a collaborator with role
- `DELETE /api/documents/:id/share/:userId`

### Comments
- `GET    /api/documents/:id/comments`
- `POST   /api/documents/:id/comments`           — body: { anchor_from, anchor_to, content }
- `PATCH  /api/comments/:commentId`              — resolve/edit
- `DELETE /api/comments/:commentId`

### Versions
- `GET  /api/documents/:id/versions`             — list snapshots
- `POST /api/documents/:id/versions`             — create snapshot now
- `POST /api/documents/:id/versions/:vid/restore`

### WebSocket
- `ws://server/yjs/:documentId?token=<jwt>`
- Wire protocol: `y-protocols/sync` + `y-protocols/awareness` (binary)

---

## Configuration

`server/.env`:

```env
PORT=4000
DATABASE_PATH=./codraft.db
JWT_SECRET=please-replace-with-a-long-random-string
JWT_EXPIRATION_DAYS=14
ALLOWED_ORIGINS=http://localhost:5173
PERSISTENCE_INTERVAL_MS=3000
SNAPSHOT_INTERVAL_MINUTES=30
ALLOW_OPEN_REGISTRATION=true
```

`client/.env`:

```env
VITE_API_URL=http://localhost:4000
VITE_WS_URL=ws://localhost:4000
```

---

## Privacy & data model

- The server stores the **CRDT binary state** of each document, plus metadata (title, owner, members). It never inspects the document text — the CRDT is opaque binary.
- Comments are stored separately as their own table, anchored to text ranges via Yjs **relative positions** (so they survive concurrent edits without breaking).
- Awareness data (cursors, names, colors) is **ephemeral** — never persisted.
- Passwords are bcrypt-hashed; JWTs are HS256-signed with the configured secret.

---

## License

MIT — fork it, ship it.
