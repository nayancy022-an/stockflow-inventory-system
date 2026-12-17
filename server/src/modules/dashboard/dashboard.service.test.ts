import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

vi.mock('../../config/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn(),
    order: { findMany: vi.fn() },
  },
}));

import { prisma } from '../../config/prisma';
import { dashboardService } from './dashboard.service';

const queryRawMock = prisma.$queryRaw as unknown as Mock;
const recentOrdersMock = prisma.order.findMany as unknown as Mock;

describe('dashboardService.summary', () => {
  beforeEach(() => {
    queryRawMock.mockReset();
    recentOrdersMock.mockReset();

    queryRawMock
      .mockResolvedValueOnce([
        { totalProducts: 125, lowStockCount: 6, stockValue: '23456.78' },
      ])
      .mockResolvedValueOnce([
        {
          salesOrders: 4,
          salesRevenue: '12000.50',
          purchaseOrders: 2,
          purchaseTotal: '6500.00',
        },
      ])
      .mockResolvedValueOnce([
        { id: 8, name: 'Widget', unitsSold: 14, revenue: '3500.00' },
      ])
      .mockResolvedValueOnce([
        {
          id: 11,
          sku: 'LOW-11',
          name: 'Low stock widget',
          quantityInStock: 2,
          reorderLevel: 5,
        },
      ]);

    recentOrdersMock.mockResolvedValue([
      {
        id: 101,
        orderNumber: 'SO-example',
        type: 'SALE',
        status: 'CONFIRMED',
        totalAmount: '100',
        customerName: 'Customer',
        createdAt: new Date('2026-12-15T10:00:00Z'),
        createdBy: { name: 'Staff' },
        supplier: null,
      },
      {
        id: 102,
        orderNumber: 'PO-example',
        type: 'PURCHASE',
        status: 'FULFILLED',
        totalAmount: '250',
        customerName: null,
        createdAt: new Date('2026-12-14T10:00:00Z'),
        createdBy: { name: 'Manager' },
        supplier: { name: 'Supplier' },
      },
      {
        id: 103,
        orderNumber: 'SO-cancelled',
        type: 'SALE',
        status: 'CANCELLED',
        totalAmount: '75',
        customerName: null,
        createdAt: new Date('2026-12-13T10:00:00Z'),
        createdBy: { name: 'Admin' },
        supplier: null,
      },
    ]);
  });

  it('returns backend-wide inventory and separate fulfilled sales and purchase totals', async () => {
    const summary = await dashboardService.summary('MANAGER');

    expect(summary.totalProducts).toBe(125);
    expect(summary.lowStockCount).toBe(6);
    expect(summary.stockValue).toBe('23456.78');
    expect(summary.salesOrders).toBe(4);
    expect(summary.salesRevenue).toBe('12000.50');
    expect(summary.purchaseOrders).toBe(2);
    expect(summary.purchaseTotal).toBe('6500.00');
    expect(summary.topProducts[0]).toMatchObject({
      id: 8,
      unitsSold: 14,
      revenue: '3500.00',
    });
    expect(summary.lowStockProducts).toHaveLength(1);
    expect(summary.recentOrders.map((order) => [order.type, order.status])).toEqual([
      ['SALE', 'CONFIRMED'],
      ['PURCHASE', 'FULFILLED'],
      ['SALE', 'CANCELLED'],
    ]);
    expect(recentOrdersMock).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 8,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });

  it('filters financial totals and top sellers to fulfilled sales and purchases', async () => {
    await dashboardService.summary('MANAGER');

    const queries = queryRawMock.mock.calls.map((call: unknown[]) => ({
      text: (call[0] as TemplateStringsArray).join(' '),
      values: call.slice(1),
    }));
    const financialQuery = queries[1];
    const topProductsQuery = queries[2];
    const inventoryQuery = queries[0];

    expect(inventoryQuery.text).toContain('quantity_in_stock <= reorder_level');
    expect(inventoryQuery.text).toContain('quantity_in_stock::numeric * cost_price');
    expect(financialQuery.text).toContain("type = 'SALE'");
    expect(financialQuery.text).toContain("type = 'PURCHASE'");
    expect(financialQuery.values.filter((value) => value === 'FULFILLED')).toHaveLength(4);
    expect(topProductsQuery.text).toContain("o.type = 'SALE'");
    expect(topProductsQuery.values).toContain('FULFILLED');
    expect(topProductsQuery.text).not.toContain('CANCELLED');
  });
});
