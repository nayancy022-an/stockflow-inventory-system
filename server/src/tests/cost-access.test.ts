import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRole } from '@prisma/client';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../app';
import { env } from '../config/env';

const prismaMock = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  product: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
  order: { count: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
  $queryRaw: vi.fn(),
}));

vi.mock('../config/prisma', () => ({ prisma: prismaMock }));

const app = createApp();

const product = {
  id: 1,
  sku: 'SKU-1',
  name: 'Widget',
  description: null,
  unitPrice: '12.00',
  costPrice: '8.00',
  quantityInStock: 5,
  reorderLevel: 2,
  isActive: true,
  categoryId: null,
  supplierId: null,
  category: null,
  supplier: null,
  createdAt: new Date('2026-12-01T00:00:00.000Z'),
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
};

const purchaseOrder = {
  id: 10,
  orderNumber: 'PO-10',
  type: 'PURCHASE',
  status: 'CONFIRMED',
  totalAmount: '80.00',
  customerName: null,
  createdAt: new Date('2026-12-02T00:00:00.000Z'),
  createdById: 1,
  supplierId: 2,
  createdBy: { id: 1, name: 'Manager' },
  supplier: { id: 2, name: 'Supplier' },
  _count: { items: 1 },
  items: [
    {
      id: 20,
      productId: product.id,
      quantity: 10,
      unitPrice: '8.00',
      lineTotal: '80.00',
      product,
    },
  ],
};

const saleOrder = {
  ...purchaseOrder,
  id: 11,
  orderNumber: 'SO-11',
  type: 'SALE',
  totalAmount: '120.00',
  supplier: null,
  items: [
    {
      ...purchaseOrder.items[0],
      unitPrice: '12.00',
      lineTotal: '120.00',
    },
  ],
};

function tokenFor(role: UserRole) {
  return jwt.sign(
    {
      sub: '1',
      role,
      email: 'user@example.com',
      sid: '00000000-0000-4000-8000-000000000001',
    },
    env.jwt.accessSecret,
    { expiresIn: '1m' },
  );
}

function setAuthenticatedRole(role: UserRole) {
  prismaMock.user.findUnique.mockResolvedValue({
    id: 1,
    email: 'user@example.com',
    role,
    isActive: true,
  });
  return `Bearer ${tokenFor(role)}`;
}

function mockDashboardQueries() {
  prismaMock.$queryRaw
    .mockResolvedValueOnce([{ totalProducts: 1, lowStockCount: 0, stockValue: '40.00' }])
    .mockResolvedValueOnce([
      {
        salesOrders: 1,
        salesRevenue: '120.00',
        purchaseOrders: 1,
        purchaseTotal: '80.00',
      },
    ])
    .mockResolvedValueOnce([{ id: 1, name: 'Widget', unitsSold: 10, revenue: '120.00' }])
    .mockResolvedValueOnce([]);
  prismaMock.order.findMany.mockResolvedValue([
    { ...saleOrder, items: undefined },
    { ...purchaseOrder, items: undefined },
  ]);
}

beforeEach(() => {
  vi.resetAllMocks();
  prismaMock.user.findUnique.mockResolvedValue({
    id: 1,
    email: 'user@example.com',
    role: 'STAFF',
    isActive: true,
  });
});

describe('restricted cost data in API responses', () => {
  it('omits product cost from STAFF list and detail responses', async () => {
    prismaMock.product.count.mockResolvedValue(1);
    prismaMock.product.findMany.mockResolvedValue([product]);
    prismaMock.product.findUnique.mockResolvedValue(product);
    const authorization = setAuthenticatedRole('STAFF');

    const listResponse = await request(app)
      .get('/api/v1/products')
      .set('Authorization', authorization);
    const detailResponse = await request(app)
      .get('/api/v1/products/1')
      .set('Authorization', authorization);

    expect(listResponse.status).toBe(200);
    expect(listResponse.body.data[0]).not.toHaveProperty('costPrice');
    expect(detailResponse.status).toBe(200);
    expect(detailResponse.body.data).not.toHaveProperty('costPrice');
  });

  it.each(['ADMIN', 'MANAGER'] as const)(
    '%s retains product cost access',
    async (role) => {
      prismaMock.product.count.mockResolvedValue(1);
      prismaMock.product.findMany.mockResolvedValue([product]);
      prismaMock.product.findUnique.mockResolvedValue(product);
      const authorization = setAuthenticatedRole(role);

      const listResponse = await request(app)
        .get('/api/v1/products')
        .set('Authorization', authorization);
      const detailResponse = await request(app)
        .get('/api/v1/products/1')
        .set('Authorization', authorization);

      expect(listResponse.body.data[0].costPrice).toBe('8.00');
      expect(detailResponse.body.data.costPrice).toBe('8.00');
    },
  );

  it('redacts purchase costs but preserves sale prices for STAFF order responses', async () => {
    prismaMock.order.count.mockResolvedValue(2);
    prismaMock.order.findMany.mockResolvedValue([saleOrder, purchaseOrder]);
    prismaMock.order.findUnique.mockResolvedValue(purchaseOrder);
    const authorization = setAuthenticatedRole('STAFF');

    const listResponse = await request(app)
      .get('/api/v1/orders')
      .set('Authorization', authorization);
    const detailResponse = await request(app)
      .get('/api/v1/orders/10')
      .set('Authorization', authorization);
    prismaMock.order.findUnique.mockResolvedValue(saleOrder);
    const saleDetailResponse = await request(app)
      .get('/api/v1/orders/11')
      .set('Authorization', authorization);

    expect(listResponse.status).toBe(200);
    expect(listResponse.body.data[0].totalAmount).toBe('120.00');
    expect(listResponse.body.data[1].totalAmount).toBeNull();
    expect(detailResponse.status).toBe(200);
    expect(detailResponse.body.data.totalAmount).toBeNull();
    expect(detailResponse.body.data.items[0].unitPrice).toBeNull();
    expect(detailResponse.body.data.items[0].lineTotal).toBeNull();
    expect(detailResponse.body.data.items[0].product).not.toHaveProperty('costPrice');
    expect(saleDetailResponse.body.data.totalAmount).toBe('120.00');
    expect(saleDetailResponse.body.data.items[0].unitPrice).toBe('12.00');
    expect(saleDetailResponse.body.data.items[0].product).not.toHaveProperty('costPrice');
  });

  it.each(['ADMIN', 'MANAGER'] as const)(
    '%s retains purchase costs in order responses',
    async (role) => {
      prismaMock.order.count.mockResolvedValue(1);
      prismaMock.order.findMany.mockResolvedValue([purchaseOrder]);
      prismaMock.order.findUnique.mockResolvedValue(purchaseOrder);
      const authorization = setAuthenticatedRole(role);

      const listResponse = await request(app)
        .get('/api/v1/orders')
        .set('Authorization', authorization);
      const detailResponse = await request(app)
        .get('/api/v1/orders/10')
        .set('Authorization', authorization);

      expect(listResponse.body.data[0].totalAmount).toBe('80.00');
      expect(detailResponse.body.data.totalAmount).toBe('80.00');
      expect(detailResponse.body.data.items[0].unitPrice).toBe('8.00');
      expect(detailResponse.body.data.items[0].lineTotal).toBe('80.00');
      expect(detailResponse.body.data.items[0].product.costPrice).toBe('8.00');
    },
  );

  it('redacts cost-derived dashboard values for STAFF and retains them for managers', async () => {
    mockDashboardQueries();
    const staffResponse = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', setAuthenticatedRole('STAFF'));

    expect(staffResponse.status).toBe(200);
    expect(staffResponse.body.data.stockValue).toBeNull();
    expect(staffResponse.body.data.purchaseTotal).toBeNull();
    expect(staffResponse.body.data.recentOrders[1].totalAmount).toBeNull();

    mockDashboardQueries();
    const managerResponse = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', setAuthenticatedRole('MANAGER'));

    expect(managerResponse.status).toBe(200);
    expect(managerResponse.body.data.stockValue).toBe('40.00');
    expect(managerResponse.body.data.purchaseTotal).toBe('80.00');
    expect(managerResponse.body.data.recentOrders[1].totalAmount).toBe('80.00');
  });
});
