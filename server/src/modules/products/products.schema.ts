import { z } from 'zod';
import {
  hasAtMostDecimalPlaces,
  MAX_POSTGRES_INT,
  MAX_PRODUCT_PRICE,
} from '../../utils/inventoryLimits';

const productPriceSchema = z
  .number()
  .finite()
  .nonnegative()
  .max(MAX_PRODUCT_PRICE)
  .refine((value) => hasAtMostDecimalPlaces(value, 2), {
    message: 'Price must have no more than 2 decimal places',
  });

export const createProductSchema = z.object({
  sku: z.string().trim().min(1).max(40).transform((sku) => sku.toUpperCase()),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  categoryId: z.number().int().positive().nullable().optional(),
  supplierId: z.number().int().positive().nullable().optional(),
  unitPrice: productPriceSchema,
  costPrice: productPriceSchema,
  quantityInStock: z.number().int().nonnegative().max(MAX_POSTGRES_INT).default(0),
  reorderLevel: z.number().int().nonnegative().max(MAX_POSTGRES_INT).default(10),
});

export const updateProductSchema = createProductSchema.partial();

export const listProductsQuery = z.object({
  search: z.string().optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  stockStatus: z.enum(['LOW_STOCK', 'IN_STOCK']).optional(),
  sort: z.enum(['name', 'unitPrice', 'quantityInStock', 'createdAt']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuery>;
