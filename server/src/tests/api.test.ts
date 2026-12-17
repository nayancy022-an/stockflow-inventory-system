import { beforeEach, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createApp } from '../app';
import { createOrderSchema } from '../modules/orders/orders.schema';
import { loginSchema, registerSchema } from '../modules/auth/auth.schema';
import { env } from '../config/env';
import { createProductSchema, listProductsQuery } from '../modules/products/products.schema';
import { createSupplierSchema } from '../modules/suppliers/suppliers.schema';

const prismaMock = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  user: { findUnique: vi.fn() },
  refreshSession: { create: vi.fn(), updateMany: vi.fn() },
  $transaction: vi.fn(),
}));

const transactionMock = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), update: vi.fn() },
  refreshSession: { updateMany: vi.fn() },
  activityLog: { create: vi.fn() },
}));

vi.mock('../config/prisma', () => ({ prisma: prismaMock }));

const app = createApp();

/**
 * These tests exercise the HTTP layer (routing, validation, auth guards) and the
 * Zod schemas — none require a live database, so they run in CI out of the box.
 * Full integration tests that hit Postgres are documented in the README.
 */
beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.$queryRaw.mockResolvedValue(1);
  prismaMock.refreshSession.updateMany.mockResolvedValue({ count: 0 });
  prismaMock.user.findUnique.mockResolvedValue({
    id: 1,
    email: 'staff@example.com',
    role: 'STAFF',
    isActive: true,
  });
  prismaMock.$transaction.mockImplementation(
    (callback: (tx: typeof transactionMock) => Promise<unknown>) => callback(transactionMock),
  );
  transactionMock.refreshSession.updateMany.mockResolvedValue({ count: 0 });
  transactionMock.activityLog.create.mockResolvedValue({});
});

describe('health', () => {
  it('returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});

describe('auth guards & validation', () => {
  it('returns a public user and sets an HttpOnly refresh cookie on valid login', async () => {
    const password = 'valid-api-test-password';
    const passwordHash = await bcrypt.hash(password, 4);
    prismaMock.user.findUnique.mockResolvedValue({
      id: 1,
      name: 'Test Staff',
      email: 'staff@example.com',
      passwordHash,
      role: 'STAFF',
      isActive: true,
      createdAt: new Date('2025-01-01T00:00:00.000Z'),
    });
    prismaMock.refreshSession.create.mockResolvedValue({});

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'staff@example.com',
      password,
    });
    const header = res.headers['set-cookie'];
    const cookies = Array.isArray(header) ? header : header ? [header] : [];

    expect(res.status).toBe(200);
    expect(res.body.user).not.toHaveProperty('passwordHash');
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(
      cookies.some((cookie) =>
        cookie.includes('HttpOnly') && cookie.includes('Path=/api/v1/auth'),
      ),
    ).toBe(true);
  });

  it('rejects login with an invalid body (400)', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('BAD_REQUEST');
  });

  it('blocks protected route without a token (401)', async () => {
    const res = await request(app).get('/api/v1/products');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('UNAUTHORIZED');
  });

  it('rejects expired access tokens before querying protected resources', async () => {
    const token = jwt.sign(
      {
        sub: '1',
        role: 'ADMIN',
        email: 'admin@example.com',
        sid: '00000000-0000-4000-8000-000000000001',
      },
      env.jwt.accessSecret,
      { expiresIn: -1 },
    );

    const res = await request(app)
      .get('/api/v1/products')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(401);
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
  });

  it('blocks dashboard summary without a token (401)', async () => {
    const res = await request(app).get('/api/v1/dashboard/summary');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('UNAUTHORIZED');
  });

  it('returns 404 for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
  });
});

describe('cookie-backed auth CSRF protection', () => {
  it.each(['/refresh', '/logout'])('rejects auth%s requests without a trusted Origin', async (path) => {
    const res = await request(app).post(`/api/v1/auth${path}`);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('FORBIDDEN');
  });

  it.each(['/refresh', '/logout'])('rejects auth%s requests from untrusted origins', async (path) => {
    const res = await request(app)
      .post(`/api/v1/auth${path}`)
      .set('Origin', 'https://attacker.invalid');
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('FORBIDDEN');
  });

  it('allows the configured Origin to reach refresh and logout handlers', async () => {
    const refresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.clientOrigins[0]);
    const logout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', env.clientOrigins[0]);

    expect(refresh.status).toBe(401);
    expect(logout.status).toBe(204);
  });

  it('clears the refresh cookie even when server-side logout fails', async () => {
    prismaMock.refreshSession.updateMany.mockRejectedValue(new Error('database unavailable'));
    const refreshToken = jwt.sign(
      { sub: '1', jti: '00000000-0000-4000-8000-000000000001' },
      env.jwt.refreshSecret,
      { expiresIn: '1h', algorithm: 'HS256' },
    );

    const response = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', env.clientOrigins[0])
      .set('Cookie', `refreshToken=${refreshToken}`);

    const cookieHeader = response.headers['set-cookie'];
    const setCookies = Array.isArray(cookieHeader) ? cookieHeader : [cookieHeader ?? ''];
    expect(response.status).toBe(500);
    expect(setCookies?.some((cookie) => cookie.startsWith('refreshToken=;'))).toBe(true);
  });
});

describe('schemas', () => {
  it('registerSchema requires an 8+ char password', () => {
    expect(registerSchema.safeParse({ name: 'Al', email: 'a@b.com', password: 'short' }).success).toBe(false);
    expect(registerSchema.safeParse({ name: 'Alice', email: 'a@b.com', password: 'longenough1' }).success).toBe(true);
    const normalized = registerSchema.safeParse({
      name: 'Alice',
      email: ' ALICE@EXAMPLE.COM ',
      password: 'longenough1',
    });
    expect(normalized.success && normalized.data.email).toBe('alice@example.com');
    expect(loginSchema.parse({ email: ' ALICE@EXAMPLE.COM ', password: 'anything' }).email).toBe(
      'alice@example.com',
    );
  });

  it('createOrderSchema rejects an empty item list', () => {
    expect(createOrderSchema.safeParse({ type: 'SALE', items: [] }).success).toBe(false);
    expect(
      createOrderSchema.safeParse({ type: 'SALE', items: [{ productId: 1, quantity: 2 }] }).success,
    ).toBe(true);
  });

  it('bounds order quantities and aggregated duplicate product lines to PostgreSQL integer capacity', () => {
    const maxInt = 2_147_483_647;

    expect(
      createOrderSchema.safeParse({
        type: 'SALE',
        items: [{ productId: 1, quantity: maxInt }],
      }).success,
    ).toBe(true);
    expect(
      createOrderSchema.safeParse({
        type: 'SALE',
        items: [{ productId: 1, quantity: maxInt + 1 }],
      }).success,
    ).toBe(false);
    expect(
      createOrderSchema.safeParse({
        type: 'SALE',
        items: [
          { productId: 1, quantity: maxInt },
          { productId: 1, quantity: 1 },
        ],
      }).success,
    ).toBe(false);
    expect(
      createOrderSchema.safeParse({
        type: 'SALE',
        items: [{ productId: 1, quantity: 0 }],
      }).success,
    ).toBe(false);
  });
});

describe('product validation and authorization', () => {
  it('rejects blank SKUs and invalid price, stock, and reorder values', () => {
    const base = {
      sku: 'SKU-001',
      name: 'Sample product',
      unitPrice: 12.5,
      costPrice: 8,
      quantityInStock: 5,
      reorderLevel: 2,
    };

    expect(createProductSchema.safeParse({ ...base, sku: '   ' }).success).toBe(false);
    const normalizedSku = createProductSchema.safeParse({ ...base, sku: ' sku-001 ' });
    expect(normalizedSku.success && normalizedSku.data.sku).toBe('SKU-001');
    expect(
      createProductSchema.safeParse({
        ...base,
        categoryId: null,
        supplierId: null,
        description: null,
      }).success,
    ).toBe(true);
    expect(createProductSchema.safeParse({ ...base, unitPrice: -1 }).success).toBe(false);
    expect(createProductSchema.safeParse({ ...base, unitPrice: 12.34 }).success).toBe(true);
    expect(createProductSchema.safeParse({ ...base, unitPrice: 12.345 }).success).toBe(false);
    expect(createProductSchema.safeParse({ ...base, costPrice: 8.001 }).success).toBe(false);
    expect(
      createProductSchema.safeParse({ ...base, unitPrice: 9_999_999_999.99 }).success,
    ).toBe(true);
    expect(
      createProductSchema.safeParse({ ...base, unitPrice: 10_000_000_000 }).success,
    ).toBe(false);
    expect(createProductSchema.safeParse({ ...base, quantityInStock: 1.5 }).success).toBe(false);
    expect(
      createProductSchema.safeParse({ ...base, quantityInStock: 2_147_483_648 }).success,
    ).toBe(false);
    expect(createProductSchema.safeParse({ ...base, reorderLevel: -1 }).success).toBe(false);
  });

  it('validates stock-status filters', () => {
    expect(listProductsQuery.safeParse({ stockStatus: 'LOW_STOCK' }).success).toBe(true);
    expect(listProductsQuery.safeParse({ stockStatus: 'UNKNOWN' }).success).toBe(false);
  });

  it('prevents Staff from manually changing stock', async () => {
    const token = jwt.sign(
      {
        sub: '1',
        role: 'ADMIN',
        email: 'admin@example.com',
        sid: '00000000-0000-4000-8000-000000000001',
      },
      env.jwt.accessSecret,
      { expiresIn: '1m' },
    );

    const res = await request(app)
      .patch('/api/v1/products/1')
      .set('Authorization', `Bearer ${token}`)
      .send({ quantityInStock: 100 });

    expect(res.status).toBe(403);
  });

  it('uses the current database role instead of a stale Admin token claim', async () => {
    const token = jwt.sign(
      {
        sub: '1',
        role: 'ADMIN',
        email: 'admin@example.com',
        sid: '00000000-0000-4000-8000-000000000001',
      },
      env.jwt.accessSecret,
      { expiresIn: '1m' },
    );

    const res = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
  });

  it('prevents Staff from creating purchase orders', async () => {
    const token = jwt.sign(
      {
        sub: '1',
        role: 'MANAGER',
        email: 'manager@example.com',
        sid: '00000000-0000-4000-8000-000000000001',
      },
      env.jwt.accessSecret,
      { expiresIn: '1m' },
    );

    const res = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'PURCHASE', items: [{ productId: 1, quantity: 1 }] });

    expect(res.status).toBe(403);
  });

  it('rejects empty user-access updates and records actual access changes', async () => {
    const adminToken = jwt.sign(
      {
        sub: '1',
        role: 'ADMIN',
        email: 'admin@example.com',
        sid: '00000000-0000-4000-8000-000000000001',
      },
      env.jwt.accessSecret,
      { expiresIn: '1m' },
    );
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 1,
      email: 'admin@example.com',
      role: 'ADMIN',
      isActive: true,
    });

    const invalid = await request(app)
      .patch('/api/v1/users/2')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(invalid.status).toBe(400);

    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 1,
      email: 'admin@example.com',
      role: 'ADMIN',
      isActive: true,
    });
    transactionMock.user.findUnique.mockResolvedValue({ role: 'STAFF', isActive: true });
    transactionMock.user.update.mockResolvedValue({
      id: 2,
      name: 'Updated User',
      email: 'updated@example.com',
      role: 'MANAGER',
      isActive: true,
      createdAt: new Date('2025-01-01T00:00:00.000Z'),
    });

    const updated = await request(app)
      .patch('/api/v1/users/2')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'MANAGER' });

    expect(updated.status).toBe(200);
    expect(transactionMock.refreshSession.updateMany).toHaveBeenCalled();
    expect(transactionMock.activityLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'USER_ACCESS_UPDATED',
          entityId: 2,
        }),
      }),
    );
  });
});

describe('supplier validation', () => {
  it('requires a valid name and validates optional email and phone', () => {
    const valid = { name: 'Acme Supply', email: 'sales@example.com', phone: '+91 90000 00000' };
    expect(createSupplierSchema.safeParse(valid).success).toBe(true);
    expect(createSupplierSchema.safeParse({ ...valid, name: ' ' }).success).toBe(false);
    expect(createSupplierSchema.safeParse({ ...valid, email: 'not-an-email' }).success).toBe(false);
    expect(createSupplierSchema.safeParse({ ...valid, phone: 'letters-only' }).success).toBe(false);
  });
});
