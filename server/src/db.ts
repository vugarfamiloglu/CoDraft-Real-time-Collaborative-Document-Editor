import Database from 'better-sqlite3';
import { config } from './config.js';

export const db = new Database(config.databasePath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

// ---- schema ----

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  full_name     TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user',
  color         TEXT NOT NULL DEFAULT '#6366f1',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS documents (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL DEFAULT 'Untitled',
  owner_id     TEXT NOT NULL,
  is_archived  INTEGER NOT NULL DEFAULT 0,
  -- The Yjs CRDT state, encoded by Y.encodeStateAsUpdate(doc).
  -- Updated by the WebSocket layer in debounced batches.
  yjs_state    BLOB,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id);

CREATE TABLE IF NOT EXISTS document_members (
  document_id TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  -- 'owner' | 'editor' | 'commenter' | 'viewer'
  role        TEXT NOT NULL DEFAULT 'editor',
  added_at    TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (document_id, user_id),
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS comments (
  id          TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  author_id   TEXT NOT NULL,
  -- Yjs relative positions, base64 encoded. Survive concurrent edits.
  anchor_from TEXT NOT NULL,
  anchor_to   TEXT NOT NULL,
  -- Plain snippet of the highlighted text — for display when the anchor is stale.
  selected_text TEXT NOT NULL DEFAULT '',
  content     TEXT NOT NULL,
  resolved    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_comments_doc ON comments(document_id, resolved);

CREATE TABLE IF NOT EXISTS comment_replies (
  id         TEXT PRIMARY KEY,
  comment_id TEXT NOT NULL,
  author_id  TEXT NOT NULL,
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS versions (
  id          TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  -- 'auto' for scheduled snapshots, 'manual' for user-triggered.
  kind        TEXT NOT NULL DEFAULT 'auto',
  label       TEXT NOT NULL DEFAULT '',
  created_by  TEXT,
  -- Full Y.encodeStateAsUpdate snapshot.
  state       BLOB NOT NULL,
  byte_size   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by)  REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_versions_doc ON versions(document_id, created_at DESC);
`);

// ---- typed row helpers ----

export interface UserRow {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  role: string;
  color: string;
  created_at: string;
}

export interface DocumentRow {
  id: string;
  title: string;
  owner_id: string;
  is_archived: number;
  yjs_state: Buffer | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentMemberRow {
  document_id: string;
  user_id: string;
  role: string;
  added_at: string;
}

export interface CommentRow {
  id: string;
  document_id: string;
  author_id: string;
  anchor_from: string;
  anchor_to: string;
  selected_text: string;
  content: string;
  resolved: number;
  created_at: string;
  resolved_at: string | null;
}

export interface VersionRow {
  id: string;
  document_id: string;
  kind: string;
  label: string;
  created_by: string | null;
  state: Buffer;
  byte_size: number;
  created_at: string;
}
