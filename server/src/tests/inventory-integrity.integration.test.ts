import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { ordersService } from '../modules/orders/orders.service';
import { productsService } from '../modules/products/products.service';

const enabled = process.env.RUN_DB_INTEGRATION_TESTS === '1';
const dbDescribe = describe.skipIf(!enabled);
const suffix = crypto.randomUUID();
const createdProductIds: number[] = [];
const createdOrderIds: number[] = [];
let createdUserId: number | undefined;
let safeDatabaseValidated = false;

beforeAll(async () => {
  if (!enabled) return;

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required for the local inventory integration test');
  }
  const parsed = new URL(databaseUrl);
  if (
    !['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname) ||
    !parsed.pathname.toLowerCase().includes('test')
  ) {
    throw new Error('Inventory integration tests are allowed only against a loopback test database');
  }
  safeDatabaseValidated = true;

  const user = await prisma.user.create({
    data: {
      name: 'Inventory Integration Test',
      email: `inventory-${suffix}@example.test`,
      passwordHash: 'integration-only',
      role: 'ADMIN',
    },
  });
  createdUserId = user.id;
});

afterAll(async () => {
  if (!enabled || !safeDatabaseValidated) return;

  await prisma.$transaction(async (tx) => {
    if (createdProductIds.length > 0) {
      await tx.stockMovement.deleteMany({
        where: { productId: { in: createdProductIds } },
      });
      await tx.orderItem.deleteMany({
        where: { productId: { in: createdProductIds } },
      });
    }

    if (createdOrderIds.length > 0) {
      await tx.stockMovement.deleteMany({
        where: { referenceOrderId: { in: createdOrderIds } },
      });
      await tx.activityLog.deleteMany({
        where: { entity: 'ORDER', entityId: { in: createdOrderIds } },
      });
      await tx.order.deleteMany({
        where: { id: { in: createdOrderIds } },
      });
    }

    await tx.notification.deleteMany({
      where: { message: { contains: suffix } },
    });

    if (createdProductIds.length > 0) {
      await tx.product.deleteMany({
        where: { id: { in: createdProductIds } },
      });
    }

    if (createdUserId !== undefined) {
      await tx.user.deleteMany({ where: { id: createdUserId } });
    }
  });
  await prisma.$disconnect();
});

async function createProduct(label: string, quantityInStock: number) {
  const product = await prisma.product.create({
    data: {
      sku: `INT-${label}-${suffix}`,
      name: `Integration ${label} ${suffix}`,
      unitPrice: new Prisma.Decimal('1.25'),
      costPrice: new Prisma.Decimal('0.75'),
      quantityInStock,
      reorderLevel: 0,
    },
  });
  createdProductIds.push(product.id);
  return product;
}

dbDescribe('inventory PostgreSQL integrity', () => {
  it('keeps sale stock and cancellation consistent under concurrent requests', async () => {
    const userId = createdUserId!;
    const product = await createProduct('concurrent-sale', 1);
    const saleInput = {
      type: 'SALE' as const,
      items: [{ productId: product.id, quantity: 1 }],
    };

    const sales = await Promise.allSettled([
      ordersService.create(userId, saleInput),
      ordersService.create(userId, saleInput),
    ]);
    const successfulSales = sales.filter(
      (result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof ordersService.create>>> =>
        result.status === 'fulfilled',
    );
    createdOrderIds.push(...successfulSales.map((result) => result.value.id));
    expect(successfulSales).toHaveLength(1);
    const sale = successfulSales[0].value;

    const afterSale = await prisma.product.findUniqueOrThrow({
      where: { id: product.id },
    });
    expect(afterSale.quantityInStock).toBe(0);

    const cancellations = await Promise.allSettled([
      ordersService.updateStatus(sale.id, 'CANCELLED', userId),
      ordersService.updateStatus(sale.id, 'CANCELLED', userId),
    ]);
    expect(cancellations.filter((result) => result.status === 'fulfilled')).toHaveLength(1);

    const afterCancellation = await prisma.product.findUniqueOrThrow({
      where: { id: product.id },
    });
    const returns = await prisma.stockMovement.count({
      where: {
        productId: product.id,
        referenceOrderId: sale.id,
        reason: 'RETURN',
      },
    });
    expect(afterCancellation.quantityInStock).toBe(1);
    expect(returns).toBe(1);
  });

  it('rejects purchase increments that exceed the integer stock limit', async () => {
    const userId = createdUserId!;
    const maximum = 2_147_483_647;
    const product = await createProduct('purchase-overflow', maximum - 1);

    await expect(
      ordersService.create(userId, {
        type: 'PURCHASE',
        items: [{ productId: product.id, quantity: 2 }],
      }),
    ).rejects.toMatchObject({ code: 'STOCK_CAPACITY_EXCEEDED' });

    const unchanged = await prisma.product.findUniqueOrThrow({
      where: { id: product.id },
    });
    expect(unchanged.quantityInStock).toBe(maximum - 1);
    expect(
      await prisma.order.count({
        where: { createdById: userId, type: 'PURCHASE' },
      }),
    ).toBe(0);
  });

  it('rolls back cancellation if restoring stock would overflow', async () => {
    const userId = createdUserId!;
    const maximum = 2_147_483_647;
    const product = await createProduct('cancel-overflow', 2);
    const sale = await ordersService.create(userId, {
      type: 'SALE',
      items: [{ productId: product.id, quantity: 1 }],
    });
    createdOrderIds.push(sale.id);

    await productsService.update(product.id, { quantityInStock: maximum }, userId);

    await expect(
      ordersService.updateStatus(sale.id, 'CANCELLED', userId),
    ).rejects.toMatchObject({ code: 'CANNOT_REVERSE_SALE' });

    const persistedOrder = await prisma.order.findUniqueOrThrow({
      where: { id: sale.id },
    });
    const persistedProduct = await prisma.product.findUniqueOrThrow({
      where: { id: product.id },
    });
    expect(persistedOrder.status).toBe('CONFIRMED');
    expect(persistedProduct.quantityInStock).toBe(maximum);
    expect(
      await prisma.stockMovement.count({
        where: {
          productId: product.id,
          referenceOrderId: sale.id,
          reason: 'RETURN',
        },
      }),
    ).toBe(0);
  });

  it('allows only one concurrent stock adjustment from the same starting value', async () => {
    const userId = createdUserId!;
    const product = await createProduct('concurrent-adjustment', 10);

    const adjustments = await Promise.allSettled([
      productsService.update(product.id, { quantityInStock: 7 }, userId),
      productsService.update(product.id, { quantityInStock: 9 }, userId),
    ]);
    expect(adjustments.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(adjustments.filter((result) => result.status === 'rejected')).toHaveLength(1);

    const persisted = await prisma.product.findUniqueOrThrow({
      where: { id: product.id },
    });
    const movements = await prisma.stockMovement.count({
      where: { productId: product.id, reason: 'ADJUSTMENT' },
    });
    expect([7, 9]).toContain(persisted.quantityInStock);
    expect(movements).toBe(1);
  });
});
