import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { PublicUser, UserRecord } from './types.ts';

const SCRYPT_KEY_LEN = 64;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
  sessionToken?: string;
}

export const PRIMARY_ADMIN_EMAIL = (
  process.env.PRIMARY_ADMIN_EMAIL?.trim().toLowerCase() || 'tanetyf@gmail.com'
);

export function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL);
}

export function isAuthorizedAdmin(
  user: { role?: string; email?: string } | null | undefined,
): boolean {
  return Boolean(user && user.role === 'admin_principal' && isAuthorizedAdminEmail(user.email));
}

export function toPublicUser(user: UserRecord): PublicUser {
  const effectiveAdmin = isAuthorizedAdmin(user);
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role === 'admin_principal' && !effectiveAdmin ? 'enseignant' : user.role,
    domainIds: user.domainIds,
    active: user.active,
    bio: user.bio,
    authProvider: user.authProvider ?? 'local',
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    canAccessAdminPanel: effectiveAdmin,
  };
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, SCRYPT_KEY_LEN, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`scrypt:${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
      resolve(false);
      return;
    }
    const [, salt, keyHex] = parts;
    const expectedBuffer = Buffer.from(keyHex, 'hex');
    if (expectedBuffer.length !== SCRYPT_KEY_LEN) {
      resolve(false);
      return;
    }
    crypto.scrypt(password, salt, SCRYPT_KEY_LEN, (err, derivedKey) => {
      if (err) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(expectedBuffer, derivedKey));
    });
  });
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function getSessionExpiryIso(): string {
  return new Date(Date.now() + SESSION_TTL_MS).toISOString();
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function createAuthMiddleware(
  resolveUserByTokenHash: (tokenHash: string) => PublicUser | null,
) {
  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        code: 'AUTH_REQUIRED',
        message: 'Authentification requise pour accéder à l’espace enseignants.',
      });
      return;
    }
    const user = resolveUserByTokenHash(hashSessionToken(token));
    if (!user || !user.active) {
      res.status(401).json({
        code: 'SESSION_INVALID',
        message: 'Session expirée, invalide ou compte désactivé. Connecte-toi à nouveau.',
      });
      return;
    }
    req.user = user;
    req.sessionToken = token;
    next();
  };

  const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({
        code: 'AUTH_REQUIRED',
        message: 'Authentification requise.',
      });
      return;
    }
    if (!isAuthorizedAdmin(req.user)) {
      res.status(403).json({
        code: 'ADMIN_ONLY',
        message:
          'Action réservée à l’administrateur principal. Ce compte ne dispose pas de cette permission.',
      });
      return;
    }
    next();
  };

  const requireTeacherOrAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({
        code: 'AUTH_REQUIRED',
        message: 'Authentification requise.',
      });
      return;
    }
    if (!isAuthorizedAdmin(req.user) && req.user.role !== 'enseignant') {
      res.status(403).json({
        code: 'TEACHER_OR_ADMIN_ONLY',
        message: 'Espace réservé aux enseignants et à l’administrateur principal.',
      });
      return;
    }
    next();
  };

  return { requireAuth, requireAdmin, requireTeacherOrAdmin };
}
