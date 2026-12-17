import type { UserRole } from '@prisma/client';

export function canViewCostData(role: UserRole): boolean {
  return role === 'ADMIN' || role === 'MANAGER';
}

export function omitProductCost<T extends { costPrice: unknown }>(
  product: T,
  role: UserRole,
) {
  if (canViewCostData(role)) return product;

  const { costPrice, ...productWithoutCost } = product;
  void costPrice;
  return productWithoutCost;
}

type OrderWithCostData = {
  type: string;
  totalAmount: unknown;
  items?: Array<{
    unitPrice: unknown;
    lineTotal: unknown;
    product?: { costPrice: unknown } | null;
  }>;
};

export function redactOrderCosts<T extends OrderWithCostData>(
  order: T,
  role: UserRole,
) {
  if (canViewCostData(role)) return order;

  const isPurchase = order.type === 'PURCHASE';
  return {
    ...order,
    ...(isPurchase ? { totalAmount: null } : {}),
    ...(order.items
      ? {
          items: order.items.map((item) => ({
            ...item,
            ...(isPurchase
              ? { unitPrice: null, lineTotal: null }
              : {}),
            ...(item.product
              ? { product: omitProductCost(item.product, role) }
              : {}),
          })),
        }
      : {}),
  };
}
