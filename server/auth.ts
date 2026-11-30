import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { mutateDb, readDb, type StoredUser } from './db.ts';
import type { UserProfile } from '../src/types/domain.ts';

const COOKIE_NAME = 'edugenius_session';

const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  crypto
    .createHash('sha256')
    .update(`edugenius-ai-session-${process.cwd()}-${process.env.GEMINI_API_KEY || 'local-dev'}`)
    .digest('hex');

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function signToken(payload: { uid: string; exp: number }): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): { uid: string; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      uid: string;
      exp: number;
    };
    if (!payload.uid || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function extractRequestToken(req: Request): string | undefined {
  const cookieToken = req.cookies?.[COOKIE_NAME] as string | undefined;
  if (cookieToken) return cookieToken;
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return undefined;
}

export function sanitizeUser(user: StoredUser): UserProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    institution: user.institution,
    createdAt: user.createdAt,
  };
}

function setSessionCookie(req: Request, res: Response, userId: string): string {
  const token = signToken({
    uid: userId,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
  return token;
}

export function clearSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
  });
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractRequestToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const verified = verifyToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const db = readDb();
  const user = db.users.find((u) => u.id === verified.uid);
  if (!user) {
    res.status(401).json({ error: 'Account not found. Please sign in again.' });
    return;
  }
  req.user = sanitizeUser(user);
  next();
}

export async function handleRegister(req: Request, res: Response) {
  try {
    const { name, email, password, role, institution } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      role?: 'educator' | 'student' | 'researcher';
      institution?: string;
    };

    const cleanName = (name || '').trim();
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanPassword = password || '';

    if (cleanName.length < 2 || cleanName.length > 80) {
      res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (cleanPassword.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }

    const validRole: UserProfile['role'] =
      role === 'student' || role === 'researcher' || role === 'educator' ? role : 'educator';

    const existing = readDb().users.find((u) => u.email === cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const newUser: StoredUser = {
      id: crypto.randomUUID(),
      name: cleanName,
      email: cleanEmail,
      role: validRole,
      institution: (institution || '').trim().slice(0, 120) || undefined,
      passwordSalt: salt,
      passwordHash: hashPassword(cleanPassword, salt),
      createdAt: new Date().toISOString(),
    };

    await mutateDb((db) => {
      db.users.push(newUser);
    });

    const token = setSessionCookie(req, res, newUser.id);
    res.status(201).json({ user: sanitizeUser(newUser), token });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Registration failed.',
    });
  }
}

export async function handleLogin(req: Request, res: Response) {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanPassword = password || '';

    if (!cleanEmail || !cleanPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const db = readDb();
    const user = db.users.find((u) => u.email === cleanEmail);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const computed = hashPassword(cleanPassword, user.passwordSalt);
    const a = Buffer.from(computed, 'hex');
    const b = Buffer.from(user.passwordHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = setSessionCookie(req, res, user.id);
    res.json({ user: sanitizeUser(user), token });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Sign-in failed.',
    });
  }
}

export function handleMe(req: AuthenticatedRequest, res: Response) {
  const token = extractRequestToken(req);
  if (!token) {
    res.json({ user: null });
    return;
  }
  const verified = verifyToken(token);
  if (!verified) {
    res.json({ user: null });
    return;
  }
  const user = readDb().users.find((u) => u.id === verified.uid);
  res.json({ user: user ? sanitizeUser(user) : null });
}

export function handleLogout(req: Request, res: Response) {
  clearSessionCookie(req, res);
  res.json({ ok: true });
}
