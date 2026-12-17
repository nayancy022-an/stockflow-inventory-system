import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import crypto from 'node:crypto';
import { Prisma, type User } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { HttpError } from '../../utils/httpError';
import type { LoginInput, RegisterInput } from './auth.schema';

const SALT_ROUNDS = 12;

function signAccessToken(user: Pick<User, 'id' | 'role' | 'email'>, sessionId: string) {
  const payload = { sub: String(user.id), role: user.role, email: user.email, sid: sessionId };
  const opts: SignOptions = { expiresIn: env.jwt.accessTtl as SignOptions['expiresIn'] };
  return jwt.sign(payload, env.jwt.accessSecret, { ...opts, algorithm: 'HS256' });
}

function signRefreshToken(userId: number, sessionId: string) {
  const opts: SignOptions = { expiresIn: `${env.jwt.refreshTtlDays}d` as SignOptions['expiresIn'] };
  return jwt.sign({ sub: String(userId), jti: sessionId }, env.jwt.refreshSecret, {
    ...opts,
    algorithm: 'HS256',
  });
}

function verifyRefreshToken(token: string): { sub: number; jti: string } | null {
  try {
    const decoded = jwt.verify(token, env.jwt.refreshSecret, { algorithms: ['HS256'] });
    if (typeof decoded !== 'object' || typeof decoded.jti !== 'string') {
      return null;
    }
    const sub = Number(decoded.sub);
    if (!Number.isSafeInteger(sub) || sub < 1) return null;
    return { sub, jti: decoded.jti };
  } catch {
    return null;
  }
}

function publicUser(user: User) {
  const { passwordHash, ...rest } = user;
  return rest;
}

export const authService = {
  async register(input: RegisterInput) {
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw HttpError.conflict('EMAIL_TAKEN', 'Email is already registered');

    const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);

    let user: User;
    try {
      user = await prisma.user.create({
        data: { name: input.name, email: input.email, passwordHash, role: 'STAFF' },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw HttpError.conflict('EMAIL_TAKEN', 'Email is already registered');
      }
      throw error;
    }
    return this.issueTokens(user);
  },

  async login(input: LoginInput) {
    const user = await prisma.user.findUnique({ where: { email: input.email } });
    // Generic message + always compare to avoid user enumeration & timing leaks.
    const ok = user ? await bcrypt.compare(input.password, user.passwordHash) : false;
    if (!user || !ok) throw HttpError.unauthorized('Invalid email or password');
    if (!user.isActive) throw HttpError.forbidden('Account is deactivated');
    return this.issueTokens(user);
  },

  async issueTokens(user: User) {
    const sessionId = crypto.randomUUID();
    const refreshToken = signRefreshToken(user.id, sessionId);
    const expiresAt = new Date(Date.now() + env.jwt.refreshTtlDays * 24 * 60 * 60 * 1000);
    await prisma.refreshSession.create({
      data: { id: sessionId, userId: user.id, expiresAt },
    });
    return {
      user: publicUser(user),
      accessToken: signAccessToken(user, sessionId),
      refreshToken,
    };
  },

  /** Rotates a persisted refresh session exactly once. */
  async refresh(refreshToken: string | undefined) {
    if (!refreshToken) throw HttpError.unauthorized('Missing refresh token');
    const decoded = verifyRefreshToken(refreshToken);
    if (!decoded) throw HttpError.unauthorized('Invalid or expired refresh token');

    const result = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const claimed = await tx.refreshSession.updateMany({
        where: {
          id: decoded.jti,
          userId: decoded.sub,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now },
      });
      if (claimed.count !== 1) return null;

      const user = await tx.user.findUnique({ where: { id: decoded.sub } });
      if (!user || !user.isActive) return null;

      const sessionId = crypto.randomUUID();
      const refreshToken = signRefreshToken(user.id, sessionId);
      await tx.refreshSession.create({
        data: {
          id: sessionId,
          userId: user.id,
          expiresAt: new Date(now.getTime() + env.jwt.refreshTtlDays * 24 * 60 * 60 * 1000),
        },
      });
      return {
        user: publicUser(user),
        accessToken: signAccessToken(user, sessionId),
        refreshToken,
      };
    });
    if (!result) {
      throw HttpError.unauthorized('Refresh token has already been used, revoked, or is no longer valid');
    }
    return result;
  },

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return;
    const decoded = verifyRefreshToken(refreshToken);
    if (!decoded) return;
    await prisma.refreshSession.updateMany({
      where: { id: decoded.jti, userId: decoded.sub, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  async me(userId: number) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw HttpError.notFound('User not found');
    return publicUser(user);
  },
};
