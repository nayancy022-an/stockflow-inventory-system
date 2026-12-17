import { prisma } from '../../config/prisma';
import { canViewCostData } from '../../utils/costAccess';
import type { UserRole } from '@prisma/client';

export const COMPLETED_ORDER_STATUS = 'FULFILLED' as const;

/**
 * Dashboard metrics are aggregated in PostgreSQL so counts and totals cover the
 * full active inventory and completed-order history without loading all rows.
 */
export const dashboardService = {
  async summary(role: UserRole) {
    const [inventoryRows, financialRows, topProducts, lowStockProducts, recentOrders] =
      await Promise.all([
        prisma.$queryRaw<
          { totalProducts: number; lowStockCount: number; stockValue: string }[]
        >`
          SELECT
            COUNT(*)::int AS "totalProducts",
            COUNT(*) FILTER (
              WHERE quantity_in_stock <= reorder_level
            )::int AS "lowStockCount",
            COALESCE(
              SUM(quantity_in_stock::numeric * cost_price),
              0
            )::text AS "stockValue"
          FROM products
          WHERE is_active = true`,
        prisma.$queryRaw<
          {
            salesOrders: number;
            salesRevenue: string;
            purchaseOrders: number;
            purchaseTotal: string;
          }[]
        >`
          SELECT
            COUNT(*) FILTER (
              WHERE type = 'SALE' AND status = ${COMPLETED_ORDER_STATUS}::"OrderStatus"
            )::int AS "salesOrders",
            COALESCE(SUM(total_amount) FILTER (
              WHERE type = 'SALE' AND status = ${COMPLETED_ORDER_STATUS}::"OrderStatus"
            ), 0)::text AS "salesRevenue",
            COUNT(*) FILTER (
              WHERE type = 'PURCHASE' AND status = ${COMPLETED_ORDER_STATUS}::"OrderStatus"
            )::int AS "purchaseOrders",
            COALESCE(SUM(total_amount) FILTER (
              WHERE type = 'PURCHASE' AND status = ${COMPLETED_ORDER_STATUS}::"OrderStatus"
            ), 0)::text AS "purchaseTotal"
          FROM orders`,
        prisma.$queryRaw<
          { id: number; name: string; unitsSold: number; revenue: string }[]
        >`
          SELECT
            p.id,
            p.name,
            SUM(oi.quantity)::int AS "unitsSold",
            SUM(oi.line_total)::text AS "revenue"
          FROM order_items oi
          JOIN orders o
            ON o.id = oi.order_id
            AND o.type = 'SALE'
            AND o.status = ${COMPLETED_ORDER_STATUS}::"OrderStatus"
          JOIN products p ON p.id = oi.product_id
          GROUP BY p.id, p.name
          ORDER BY "unitsSold" DESC, p.name ASC
          LIMIT 5`,
        prisma.$queryRaw<
          { id: number; sku: string; name: string; quantityInStock: number; reorderLevel: number }[]
        >`
          SELECT
            id,
            sku,
            name,
            quantity_in_stock AS "quantityInStock",
            reorder_level AS "reorderLevel"
          FROM products
          WHERE is_active = true
            AND quantity_in_stock <= reorder_level
          ORDER BY quantity_in_stock ASC, name ASC
          LIMIT 5`,
        prisma.order.findMany({
          take: 8,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            orderNumber: true,
            type: true,
            status: true,
            totalAmount: true,
            customerName: true,
            createdAt: true,
            createdBy: { select: { name: true } },
            supplier: { select: { name: true } },
          },
        }),
      ]);

    const [inventory] = inventoryRows;
    const [financials] = financialRows;

    const summary = {
      totalProducts: inventory.totalProducts,
      lowStockCount: inventory.lowStockCount,
      stockValue: inventory.stockValue,
      salesOrders: financials.salesOrders,
      salesRevenue: financials.salesRevenue,
      purchaseOrders: financials.purchaseOrders,
      purchaseTotal: financials.purchaseTotal,
      topProducts,
      lowStockProducts,
      recentOrders,
    };

    if (canViewCostData(role)) return summary;

    return {
      ...summary,
      stockValue: null,
      purchaseTotal: null,
      recentOrders: recentOrders.map((order) =>
        order.type === 'PURCHASE' ? { ...order, totalAmount: null } : order,
      ),
    };
  },
};
