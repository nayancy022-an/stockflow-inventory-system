import { beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';

const transactionMock = vi.hoisted(() => ({
  product: { findMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
  order: { create: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), findUniqueOrThrow: vi.fn() },
  stockMovement: { create: vi.fn() },
  notification: { create: vi.fn() },
  activityLog: { create: vi.fn() },
}));

const prismaMock = vi.hoisted(() => ({
  order: { findUnique: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('../config/prisma', () => ({ prisma: prismaMock }));

import { ordersService } from '../modules/orders/orders.service';

const product = {
  id: 1,
  name: 'Sample',
  isActive: true,
  quantityInStock: 1,
  reorderLevel: 10,
  unitPrice: new Prisma.Decimal('12.00'),
  costPrice: new Prisma.Decimal('8.00'),
};

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.$transaction.mockImplementation(
    (callback: (tx: typeof transactionMock) => Promise<unknown>) => callback(transactionMock),
  );
});

describe('order stock concurrency and cancellation', () => {
  it('returns the original order when the same idempotency key and payload are retried', async () => {
    const input = {
      type: 'SALE' as const,
      items: [{ productId: 1, quantity: 1 }],
    };
    const idempotencyHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ userId: 8, input }))
      .digest('hex');
    const existing = { id: 21, idempotencyHash };
    prismaMock.order.findUnique.mockResolvedValue(existing);

    await expect(ordersService.create(8, input, 'retry-key-0001')).resolves.toBe(existing);

    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('rejects reuse of an idempotency key with a different payload', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      id: 21,
      idempotencyHash: 'different-request-hash',
    });

    await expect(
      ordersService.create(
        8,
        { type: 'SALE', items: [{ productId: 1, quantity: 2 }] },
        'retry-key-0001',
      ),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });

    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('prevents concurrent sales from overselling the same last unit', async () => {
    let stock = 1;
    transactionMock.product.findMany.mockImplementation(async () => [
      { ...product, quantityInStock: stock },
    ]);
    transactionMock.product.updateMany.mockImplementation(async ({ where, data }) => {
      if (stock < where.quantityInStock.gte) return { count: 0 };
      stock -= data.quantityInStock.decrement;
      return { count: 1 };
    });
    transactionMock.product.findUnique.mockImplementation(async () => ({
      ...product,
      quantityInStock: stock,
    }));
    transactionMock.order.create.mockResolvedValue({ id: 1 });
    transactionMock.stockMovement.create.mockResolvedValue({});
    transactionMock.notification.create.mockResolvedValue({});
    transactionMock.activityLog.create.mockResolvedValue({});

    const createSale = () =>
      ordersService.create(8, {
        type: 'SALE',
        items: [{ productId: 1, quantity: 1 }],
      });

    const results = await Promise.allSettled([createSale(), createSale()]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(stock).toBe(0);
    expect(transactionMock.order.create).toHaveBeenCalledTimes(1);
  });

  it('calculates line and order totals with exact decimal arithmetic', async () => {
    const decimalProduct = {
      ...product,
      unitPrice: new Prisma.Decimal('0.10'),
      quantityInStock: 5,
    };
    transactionMock.product.findMany.mockResolvedValue([decimalProduct]);
    transactionMock.product.updateMany.mockResolvedValue({ count: 1 });
    transactionMock.product.findUnique.mockResolvedValue({
      ...decimalProduct,
      quantityInStock: 2,
    });
    transactionMock.order.create.mockResolvedValue({ id: 2 });
    transactionMock.stockMovement.create.mockResolvedValue({});
    transactionMock.notification.create.mockResolvedValue({});

    await ordersService.create(8, {
      type: 'SALE',
      items: [{ productId: 1, quantity: 3 }],
    });

    const createdOrder = transactionMock.order.create.mock.calls[0][0].data;
    expect(createdOrder.totalAmount.toFixed(2)).toBe('0.30');
    expect(createdOrder.items.create[0].lineTotal.toFixed(2)).toBe('0.30');
  });

  it('rejects order totals that exceed the Decimal(14,2) storage limit before stock changes', async () => {
    transactionMock.product.findMany.mockResolvedValue([
      {
        ...product,
        costPrice: new Prisma.Decimal('9999999999.99'),
        quantityInStock: 0,
      },
    ]);

    await expect(
      ordersService.create(8, {
        type: 'PURCHASE',
        items: [{ productId: 1, quantity: 101 }],
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    expect(transactionMock.product.updateMany).not.toHaveBeenCalled();
    expect(transactionMock.order.create).not.toHaveBeenCalled();
  });

  it('rejects purchases that would overflow the PostgreSQL integer stock column', async () => {
    const maximum = 2_147_483_647;
    transactionMock.product.findMany.mockResolvedValue([
      { ...product, quantityInStock: maximum - 1 },
    ]);
    transactionMock.product.updateMany.mockResolvedValue({ count: 0 });
    transactionMock.product.findUnique.mockResolvedValue({
      ...product,
      quantityInStock: maximum - 1,
    });

    await expect(
      ordersService.create(8, {
        type: 'PURCHASE',
        items: [{ productId: 1, quantity: 2 }],
      }),
    ).rejects.toMatchObject({ code: 'STOCK_CAPACITY_EXCEEDED' });

    expect(transactionMock.product.updateMany).toHaveBeenCalledWith({
      where: {
        id: 1,
        isActive: true,
        quantityInStock: { lte: maximum - 2 },
      },
      data: { quantityInStock: { increment: 2 } },
    });
    expect(transactionMock.order.create).not.toHaveBeenCalled();
  });

  it('restores sale stock and records the cancellation movement transactionally', async () => {
    const order = {
      id: 12,
      type: 'SALE',
      status: 'CONFIRMED',
      items: [{ productId: 1, quantity: 3 }],
    };
    transactionMock.order.findUnique.mockResolvedValue(order);
    transactionMock.order.updateMany.mockResolvedValue({ count: 1 });
    transactionMock.product.updateMany.mockResolvedValue({ count: 1 });
    transactionMock.stockMovement.create.mockResolvedValue({});
    transactionMock.activityLog.create.mockResolvedValue({});
    transactionMock.order.findUniqueOrThrow.mockResolvedValue({ ...order, status: 'CANCELLED' });

    await ordersService.updateStatus(order.id, 'CANCELLED', 8);

    expect(transactionMock.product.updateMany).toHaveBeenCalledWith({
      where: { id: 1, quantityInStock: { lte: 2_147_483_644 } },
      data: { quantityInStock: { increment: 3 } },
    });
    expect(transactionMock.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: 1,
        changeQty: 3,
        reason: 'RETURN',
        referenceOrderId: order.id,
        createdById: 8,
      }),
    });
    expect(transactionMock.activityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 8,
        action: 'ORDER_STATUS_UPDATED',
        entityId: order.id,
        metadata: { from: 'CONFIRMED', to: 'CANCELLED', type: 'SALE' },
      }),
    });
  });

  it('refuses sale cancellation when restoring stock would overflow the integer column', async () => {
    const order = {
      id: 14,
      type: 'SALE',
      status: 'CONFIRMED',
      items: [{ productId: 1, quantity: 3 }],
    };
    transactionMock.order.findUnique.mockResolvedValue(order);
    transactionMock.order.updateMany.mockResolvedValue({ count: 1 });
    transactionMock.product.updateMany.mockResolvedValue({ count: 0 });
    transactionMock.activityLog.create.mockResolvedValue({});

    await expect(ordersService.updateStatus(order.id, 'CANCELLED', 8)).rejects.toMatchObject({
      code: 'CANNOT_REVERSE_SALE',
    });
    expect(transactionMock.stockMovement.create).not.toHaveBeenCalled();
  });

  it('does not reverse stock if another request already claimed cancellation', async () => {
    transactionMock.order.findUnique.mockResolvedValue({
      id: 12,
      type: 'SALE',
      status: 'CONFIRMED',
      items: [{ productId: 1, quantity: 3 }],
    });
    transactionMock.order.updateMany.mockResolvedValue({ count: 0 });

    await expect(ordersService.updateStatus(12, 'CANCELLED', 8)).rejects.toMatchObject({
      code: 'ORDER_STATUS_CHANGED',
    });
    expect(transactionMock.product.update).not.toHaveBeenCalled();
    expect(transactionMock.stockMovement.create).not.toHaveBeenCalled();
  });

  it('refuses purchase cancellation when received stock has already been consumed', async () => {
    transactionMock.order.findUnique.mockResolvedValue({
      id: 13,
      type: 'PURCHASE',
      status: 'CONFIRMED',
      items: [{ productId: 1, quantity: 3 }],
    });
    transactionMock.order.updateMany.mockResolvedValue({ count: 1 });
    transactionMock.product.updateMany.mockResolvedValue({ count: 0 });
    transactionMock.activityLog.create.mockResolvedValue({});

    await expect(ordersService.updateStatus(13, 'CANCELLED', 8)).rejects.toMatchObject({
      code: 'CANNOT_REVERSE_PURCHASE',
    });
    expect(transactionMock.stockMovement.create).not.toHaveBeenCalled();
  });
});
