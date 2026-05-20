import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db, type UserRow } from '../db.js';
import { hashPassword, issueToken, verifyPassword } from '../auth/jwt.js';
import { requireAuth } from '../auth/middleware.js';
import { config } from '../config.js';

export const authRouter = Router();

const COLORS = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#8b5cf6', '#ef4444', '#14b8a6'];
const randomColor = () => COLORS[Math.floor(Math.random() * COLORS.length)];

function toDto(u: UserRow) {
  return {
    id: u.id,
    email: u.email,
    full_name: u.full_name,
    role: u.role,
    color: u.color,
    created_at: u.created_at,
  };
}

authRouter.post('/register', (req, res) => {
  const { email, password, full_name } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string' || password.length < 6) {
    res.status(400).json({ error: 'email and password (min 6 chars) required' });
    return;
  }
  const normalized = email.trim().toLowerCase();

  const userCount = (db.prepare(`SELECT COUNT(*) as c FROM users`).get() as { c: number }).c;
  const role = userCount === 0 ? 'admin' : 'user';
  if (userCount > 0 && !config.allowOpenRegistration) {
    res.status(403).json({ error: 'registration is closed' });
    return;
  }

  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(normalized);
  if (existing) {
    res.status(409).json({ error: 'email already registered' });
    return;
  }

  const user: UserRow = {
    id: uuid(),
    email: normalized,
    full_name: (typeof full_name === 'string' ? full_name : '').trim(),
    password_hash: hashPassword(password),
    role,
    color: randomColor(),
    created_at: new Date().toISOString(),
  };
  db.prepare(`
    INSERT INTO users (id, email, full_name, password_hash, role, color, created_at)
    VALUES (@id, @email, @full_name, @password_hash, @role, @color, @created_at)
  `).run(user);

  const { token, expiresAt } = issueToken({
    sub: user.id, email: user.email, name: user.full_name, role: user.role,
  });
  res.json({ token, expires_at: expiresAt, user: toDto(user) });
});

authRouter.post('/login', (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'email and password required' });
    return;
  }
  const normalized = email.trim().toLowerCase();
  const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(normalized) as UserRow | undefined;
  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'invalid credentials' });
    return;
  }
  const { token, expiresAt } = issueToken({
    sub: user.id, email: user.email, name: user.full_name, role: user.role,
  });
  res.json({ token, expires_at: expiresAt, user: toDto(user) });
});

authRouter.get('/me', requireAuth, (req, res) => {
  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.userId) as UserRow | undefined;
  if (!user) {
    res.status(404).json({ error: 'user not found' });
    return;
  }
  res.json(toDto(user));
});

// Used by the frontend to render mentions / share dialog.
authRouter.get('/users/search', requireAuth, (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  if (q.length < 2) { res.json([]); return; }
  const rows = db.prepare(`
    SELECT id, email, full_name, color FROM users
    WHERE LOWER(email) LIKE ? OR LOWER(full_name) LIKE ?
    LIMIT 20
  `).all(`%${q}%`, `%${q}%`);
  res.json(rows);
});
