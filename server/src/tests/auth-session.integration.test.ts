import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { createApp } from '../app';
import { prisma } from '../config/prisma';
import { env } from '../config/env';

const enabled = process.env.RUN_DB_INTEGRATION_TESTS === '1';
const dbDescribe = describe.skipIf(!enabled);
const app = createApp();
const password = 'Stage4-test-password-2026';
const suffix = crypto.randomUUID();
const createdEmails: string[] = [];

function cookieFrom(response: request.Response): string {
  const header = response.headers['set-cookie'];
  const cookies = Array.isArray(header) ? header : header ? [header] : [];
  const cookie = cookies?.find((value) => value.startsWith('refreshToken='));
  if (!cookie) throw new Error('Refresh cookie was not set');
  return cookie.split(';', 1)[0];
}

function refreshSessionId(cookie: string): string {
  const token = cookie.slice('refreshToken='.length);
  const payload = jwt.decode(token);
  if (!payload || typeof payload === 'string' || typeof payload.jti !== 'string') {
    throw new Error('Refresh token did not contain a session ID');
  }
  return payload.jti;
}

function testEmail(name: string) {
  const email = `stage4-${name}-${suffix}@example.test`;
  createdEmails.push(email);
  return email;
}

beforeAll(() => {
  if (!enabled) return;
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required for the local DB integration test');
  const parsed = new URL(databaseUrl);
  if (
    !['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname) ||
    !parsed.pathname.toLowerCase().includes('test')
  ) {
    throw new Error('DB integration tests are allowed only against a loopback test database');
  }
});

afterAll(async () => {
  if (!enabled || createdEmails.length === 0) return;
  await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  await prisma.$disconnect();
});

dbDescribe('refresh-session PostgreSQL integration', () => {
  it('covers login, rotation, replay, logout, account revocation, and expiry', async () => {
    const registered = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Rotation Test', email: testEmail('rotation'), password });
    expect(registered.status).toBe(201);

    const loggedIn = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: registered.body.user.email, password });
    expect(loggedIn.status).toBe(200);
    const originalCookie = cookieFrom(loggedIn);
    const originalSessionId = refreshSessionId(originalCookie);

    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.clientOrigins[0])
      .set('Cookie', originalCookie);
    expect(rotated.status).toBe(200);
    const rotatedCookie = cookieFrom(rotated);
    expect(refreshSessionId(rotatedCookie)).not.toBe(originalSessionId);

    const originalAccess = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loggedIn.body.accessToken}`);
    expect(originalAccess.status).toBe(401);

    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.clientOrigins[0])
      .set('Cookie', originalCookie);
    expect(replay.status).toBe(401);

    const loggedOut = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', env.clientOrigins[0])
      .set('Cookie', rotatedCookie);
    expect(loggedOut.status).toBe(204);
    const afterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.clientOrigins[0])
      .set('Cookie', rotatedCookie);
    expect(afterLogout.status).toBe(401);
    const accessAfterLogout = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rotated.body.accessToken}`);
    expect(accessAfterLogout.status).toBe(401);

    const inactiveRegistration = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Revocation Test', email: testEmail('revocation'), password });
    const inactiveCookie = cookieFrom(inactiveRegistration);
    const inactiveUserId = inactiveRegistration.body.user.id;

    const adminEmail = testEmail('admin');
    const admin = await prisma.user.create({
      data: {
        name: 'Integration Admin',
        email: adminEmail,
        passwordHash: await bcrypt.hash(password, 4),
        role: 'ADMIN',
      },
    });
    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: admin.email, password });
    const deactivated = await request(app)
      .patch(`/api/v1/users/${inactiveUserId}`)
      .set('Authorization', `Bearer ${adminLogin.body.accessToken}`)
      .send({ isActive: false });
    expect(deactivated.status).toBe(200);

    const revokedSession = await prisma.refreshSession.findUnique({
      where: { id: refreshSessionId(inactiveCookie) },
    });
    expect(revokedSession?.revokedAt).not.toBeNull();
    const inactiveRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.clientOrigins[0])
      .set('Cookie', inactiveCookie);
    expect(inactiveRefresh.status).toBe(401);

    const expiredRegistration = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Expiry Test', email: testEmail('expiry'), password });
    const expiredCookie = cookieFrom(expiredRegistration);
    await prisma.refreshSession.update({
      where: { id: refreshSessionId(expiredCookie) },
      data: { expiresAt: new Date('2000-01-01T00:00:00.000Z') },
    });
    const expiredRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.clientOrigins[0])
      .set('Cookie', expiredCookie);
    expect(expiredRefresh.status).toBe(401);
  });
});
