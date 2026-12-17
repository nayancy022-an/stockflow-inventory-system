import { beforeEach, describe, expect, it, vi } from 'vitest';

const transactionMock = vi.hoisted(() => ({
  product: { create: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
  stockMovement: { create: vi.fn() },
}));

const prismaMock = vi.hoisted(() => ({
  product: { findFirst: vi.fn() },
  $transaction: vi.fn(),
}));

vi.mock('../config/prisma', () => ({ prisma: prismaMock }));

import { productsService } from '../modules/products/products.service';

const product = {
  id: 1,
  sku: 'STOCK-1',
  name: 'Stock item',
  quantityInStock: 10,
  reorderLevel: 2,
};

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.$transaction.mockImplementation(
    (callback: (tx: typeof transactionMock) => Promise<unknown>) => callback(transactionMock),
  );
});

describe('product stock audit trail', () => {
  it('records opening stock when creating a product', async () => {
    prismaMock.product.findFirst.mockResolvedValue(null);
    transactionMock.product.create.mockResolvedValue({ ...product, quantityInStock: 5 });
    transactionMock.stockMovement.create.mockResolvedValue({});

    await productsService.create(
      {
        sku: product.sku,
        name: product.name,
        unitPrice: 12,
        costPrice: 8,
        quantityInStock: 5,
        reorderLevel: 2,
      },
      8,
    );

    expect(transactionMock.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: product.id,
        changeQty: 5,
        reason: 'ADJUSTMENT',
        createdById: 8,
      }),
    });
  });

  it('records a successful stock adjustment in the same transaction', async () => {
    transactionMock.product.findUnique.mockResolvedValue(product);
    transactionMock.product.updateMany.mockResolvedValue({ count: 1 });
    transactionMock.product.update.mockResolvedValue({ ...product, quantityInStock: 7 });
    transactionMock.stockMovement.create.mockResolvedValue({});

    await productsService.update(1, { quantityInStock: 7 }, 8);

    expect(transactionMock.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: 1,
        changeQty: -3,
        reason: 'ADJUSTMENT',
        createdById: 8,
      }),
    });
  });

  it('rejects a stale stock adjustment without writing a misleading movement', async () => {
    transactionMock.product.findUnique.mockResolvedValue(product);
    transactionMock.product.updateMany.mockResolvedValue({ count: 0 });

    await expect(productsService.update(1, { quantityInStock: 12 }, 8)).rejects.toMatchObject({
      code: 'STOCK_CHANGED',
    });
    expect(transactionMock.stockMovement.create).not.toHaveBeenCalled();
    expect(transactionMock.product.update).not.toHaveBeenCalled();
  });
});
