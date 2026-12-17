import { z } from 'zod';
import { MAX_POSTGRES_INT } from '../../utils/inventoryLimits';

const orderItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().finite().int().positive().max(MAX_POSTGRES_INT),
});

export const createOrderSchema = z.object({
  type: z.enum(['SALE', 'PURCHASE']),
  supplierId: z.number().int().positive().optional(),
  customerName: z.string().max(120).optional(),
  items: z.array(orderItemSchema).min(1, 'An order must contain at least one item'),
}).superRefine(({ items }, ctx) => {
  const totalsByProduct = new Map<number, number>();

  for (const [index, item] of items.entries()) {
    const total = (totalsByProduct.get(item.productId) ?? 0) + item.quantity;
    totalsByProduct.set(item.productId, total);

    if (total > MAX_POSTGRES_INT) {
      ctx.addIssue({
        code: 'custom',
        path: ['items', index, 'quantity'],
        message: 'Combined quantity for a product exceeds the maximum supported stock',
      });
    }
  }
});

export const listOrdersQuery = z.object({
  type: z.enum(['SALE', 'PURCHASE']).optional(),
  status: z.enum(['PENDING', 'CONFIRMED', 'FULFILLED', 'CANCELLED']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export const updateStatusSchema = z.object({
  status: z.enum(['CONFIRMED', 'FULFILLED', 'CANCELLED']),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuery>;
export type UpdateStatusInput = z.infer<typeof updateStatusSchema>;
