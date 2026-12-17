import { beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '../config/env';

const transactionMock = vi.hoisted(() => ({
  refreshSession: { updateMany: vi.fn(), create: vi.fn() },
  user: { findUnique: vi.fn() },
}));

const prismaMock = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), create: vi.fn() },
  refreshSession: { create: vi.fn(), updateMany: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('../config/prisma', () => ({ prisma: prismaMock }));

import { authService } from '../modules/auth/auth.service';

const user = {
  id: 8,
  name: 'Test Staff',
  email: 'staff@example.com',
  passwordHash: 'hashed',
  role: 'STAFF' as const,
  isActive: true,
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
};

function getSessionId(token: string) {
  const decoded = jwt.decode(token) as jwt.JwtPayload;
  return decoded.jti;
}

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.$transaction.mockImplementation(
    (callback: (tx: typeof transactionMock) => Promise<unknown>) => callback(transactionMock),
  );
});

describe('authentication session reliability', () => {
  it('issues tokens for valid credentials without returning the password hash', async () => {
    const password = 'valid-test-password';
    const passwordHash = await bcrypt.hash(password, 4);
    prismaMock.user.findUnique.mockResolvedValue({ ...user, passwordHash });
    prismaMock.refreshSession.create.mockResolvedValue({});

    const result = await authService.login({ email: user.email, password });

    expect(result.accessToken).toEqual(expect.any(String));
    expect(result.refreshToken).toEqual(expect.any(String));
    expect((jwt.decode(result.accessToken) as jwt.JwtPayload).sid).toBe(
      getSessionId(result.refreshToken),
    );
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('rejects invalid credentials with a generic unauthorized error', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    await expect(
      authService.login({ email: 'missing@example.com', password: 'wrong-password' }),
    ).rejects.toMatchObject({
      status: 401,
      message: 'Invalid email or password',
    });
  });

  it('registers new public accounts as Staff', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockResolvedValue(user);
    prismaMock.refreshSession.create.mockResolvedValue({});

    await authService.register({
      name: user.name,
      email: user.email,
      password: 'strong-password-123',
    });

    expect(prismaMock.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ email: user.email, role: 'STAFF' }),
    });
  });

  it('rotates a refresh session once and rejects replay', async () => {
    prismaMock.refreshSession.create.mockResolvedValue({});
    const issued = await authService.issueTokens(user);
    const priorSessionId = getSessionId(issued.refreshToken);
    transactionMock.refreshSession.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    transactionMock.user.findUnique.mockResolvedValue(user);
    transactionMock.refreshSession.create.mockResolvedValue({});

    const rotated = await authService.refresh(issued.refreshToken);
    expect(getSessionId(rotated.refreshToken)).not.toBe(priorSessionId);
    await expect(authService.refresh(issued.refreshToken)).rejects.toMatchObject({ status: 401 });
    expect(transactionMock.refreshSession.updateMany).toHaveBeenCalledTimes(2);
  });

  it('allows only one of two concurrent refresh attempts to claim a session', async () => {
    prismaMock.refreshSession.create.mockResolvedValue({});
    const issued = await authService.issueTokens(user);
    let claimCount = 0;
    transactionMock.refreshSession.updateMany.mockImplementation(async () => ({
      count: claimCount++ === 0 ? 1 : 0,
    }));
    transactionMock.user.findUnique.mockResolvedValue(user);
    transactionMock.refreshSession.create.mockResolvedValue({});

    const attempts = await Promise.allSettled([
      authService.refresh(issued.refreshToken),
      authService.refresh(issued.refreshToken),
    ]);

    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(1);
    expect(transactionMock.refreshSession.updateMany).toHaveBeenCalledTimes(2);
  });

  it('rejects malformed and expired refresh tokens before accessing session storage', async () => {
    const expired = jwt.sign(
      { sub: String(user.id), jti: crypto.randomUUID() },
      env.jwt.refreshSecret,
      { expiresIn: -1, algorithm: 'HS256' },
    );

    await expect(authService.refresh('not-a-token')).rejects.toMatchObject({ status: 401 });
    await expect(authService.refresh(expired)).rejects.toMatchObject({ status: 401 });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('revokes a refresh session on logout', async () => {
    prismaMock.refreshSession.create.mockResolvedValue({});
    prismaMock.refreshSession.updateMany.mockResolvedValue({ count: 1 });
    const issued = await authService.issueTokens(user);

    await authService.logout(issued.refreshToken);

    expect(prismaMock.refreshSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: getSessionId(issued.refreshToken), userId: user.id }),
      }),
    );
  });

  it('rejects a refresh session that is no longer active', async () => {
    prismaMock.refreshSession.create.mockResolvedValue({});
    const issued = await authService.issueTokens(user);
    transactionMock.refreshSession.updateMany.mockResolvedValue({ count: 0 });

    await expect(authService.refresh(issued.refreshToken)).rejects.toMatchObject({
      status: 401,
    });
    expect(transactionMock.refreshSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: getSessionId(issued.refreshToken),
          expiresAt: { gt: expect.any(Date) },
        }),
      }),
    );
  });

  it('revokes an active refresh token when its account is no longer active', async () => {
    prismaMock.refreshSession.create.mockResolvedValue({});
    const issued = await authService.issueTokens(user);
    transactionMock.refreshSession.updateMany.mockResolvedValue({ count: 1 });
    transactionMock.user.findUnique.mockResolvedValue({ ...user, isActive: false });

    await expect(authService.refresh(issued.refreshToken)).rejects.toMatchObject({
      status: 401,
    });

    expect(transactionMock.refreshSession.create).not.toHaveBeenCalled();
    expect(transactionMock.refreshSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { revokedAt: expect.any(Date) },
      }),
    );
  });
});
