import type { NextFunction, Request, Response } from 'express';
import { verifyToken } from './jwt.js';

declare module 'express-serve-static-core' {
  interface Request {
    userId?: string;
    userRole?: string;
    userEmail?: string;
    userName?: string;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.header('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'missing bearer token' });
    return;
  }
  const claims = verifyToken(header.slice(7));
  if (!claims) {
    res.status(401).json({ error: 'invalid or expired token' });
    return;
  }
  req.userId = claims.sub;
  req.userRole = claims.role;
  req.userEmail = claims.email;
  req.userName = claims.name;
  next();
}
