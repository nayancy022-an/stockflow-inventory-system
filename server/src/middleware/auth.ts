import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { HttpError } from '../utils/httpError';
import type { UserRole } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface AuthPayload {
  sub: number;
  role: UserRole;
  email: string;
  sid: string;
}

// Augment Express Request with the authenticated user.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

/** Verifies the token and loads current account state and role. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return next(HttpError.unauthorized('Missing or malformed Authorization header'));
  }
  const token = header.slice('Bearer '.length);
  let subject: number;
  let sessionId: string;
  try {
    const payload = jwt.verify(token, env.jwt.accessSecret, { algorithms: ['HS256'] });
    if (typeof payload !== 'object') {
      return next(HttpError.unauthorized('Invalid or expired access token'));
    }
    subject = Number(payload.sub);
    sessionId = typeof payload.sid === 'string' ? payload.sid : '';
    if (
      !Number.isSafeInteger(subject) ||
      subject < 1 ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
    ) {
      return next(HttpError.unauthorized('Invalid or expired access token'));
    }
  } catch {
    return next(HttpError.unauthorized('Invalid or expired access token'));
  }

  try {
    const user = await prisma.user.findUnique({
      where: {
        id: subject,
        isActive: true,
        refreshSessions: {
          some: {
            id: sessionId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
        },
      },
      select: { id: true, email: true, role: true, isActive: true },
    });
    if (!user || !user.isActive) {
      return next(HttpError.unauthorized('User no longer valid'));
    }
    req.user = { sub: user.id, role: user.role, email: user.email, sid: sessionId };
    return next();
  } catch (error) {
    return next(error);
  }
}
