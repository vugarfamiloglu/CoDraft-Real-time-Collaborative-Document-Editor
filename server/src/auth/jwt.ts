import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';

export interface TokenPayload {
  sub: string;        // user id
  email: string;
  name: string;
  role: string;
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 11);
}

export function verifyPassword(password: string, hash: string): boolean {
  try { return bcrypt.compareSync(password, hash); }
  catch { return false; }
}

export function issueToken(payload: TokenPayload): { token: string; expiresAt: Date } {
  const expiresAt = new Date(Date.now() + config.jwtExpirationDays * 86_400_000);
  const token = jwt.sign(payload, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: `${config.jwtExpirationDays}d`,
    issuer: 'codraft',
  });
  return { token, expiresAt };
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret, { issuer: 'codraft' });
    if (typeof decoded === 'string') return null;
    return decoded as unknown as TokenPayload;
  } catch {
    return null;
  }
}
