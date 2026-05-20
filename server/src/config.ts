import 'dotenv/config';

function num(key: string, def: number): number {
  const v = process.env[key];
  return v ? Number.parseInt(v, 10) : def;
}

function bool(key: string, def: boolean): boolean {
  const v = process.env[key];
  if (v === undefined) return def;
  return v.toLowerCase() === 'true' || v === '1';
}

function list(key: string, def: string[]): string[] {
  const v = process.env[key];
  if (!v) return def;
  return v.split(',').map((s) => s.trim()).filter(Boolean);
}

export const config = {
  port: num('PORT', 4000),
  databasePath: process.env.DATABASE_PATH || './codraft.db',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-please-change-me-now-32chars',
  jwtExpirationDays: num('JWT_EXPIRATION_DAYS', 14),
  allowOpenRegistration: bool('ALLOW_OPEN_REGISTRATION', true),
  allowedOrigins: list('ALLOWED_ORIGINS', ['http://localhost:5173']),
  persistenceIntervalMs: num('PERSISTENCE_INTERVAL_MS', 3000),
  snapshotIntervalMinutes: num('SNAPSHOT_INTERVAL_MINUTES', 30),
};

if (config.jwtSecret.length < 32) {
  console.warn('[config] JWT_SECRET is shorter than 32 chars — use a longer secret in production');
}
