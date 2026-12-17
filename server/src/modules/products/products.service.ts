import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { HttpError } from '../../utils/httpError';
import { omitProductCost } from '../../utils/costAccess';
import type { UserRole } from '@prisma/client';
import type { CreateProductInput, ListProductsQuery, UpdateProductInput } from './products.schema';

export const productsService = {
  async list(q: ListProductsQuery, role: UserRole) {
    const where: Prisma.ProductWhereInput = {
      isActive: true,
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.stockStatus === 'LOW_STOCK'
        ? { quantityInStock: { lte: prisma.product.fields.reorderLevel } }
        : q.stockStatus === 'IN_STOCK'
          ? { quantityInStock: { gt: prisma.product.fields.reorderLevel } }
          : {}),
      ...(q.search
        ? {
            OR: [
              { name: { contains: q.search, mode: 'insensitive' } },
              { sku: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        orderBy: { [q.sort]: q.order },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        include: { category: true, supplier: true },
      }),
    ]);

    return {
      data: items.map((item) => omitProductCost(item, role)),
      pagination: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) },
    };
  },

  async getById(id: number, role: UserRole) {
    const product = await prisma.product.findUnique({
      where: { id },
      include: { category: true, supplier: true },
    });
    if (!product) throw HttpError.notFound('Product not found');
    return omitProductCost(product, role);
  },

  async create(input: CreateProductInput, userId: number) {
    const exists = await prisma.product.findFirst({
      where: { sku: { equals: input.sku, mode: 'insensitive' } },
    });
    if (exists) throw HttpError.conflict('SKU_TAKEN', 'A product with this SKU already exists');
    try {
      return await prisma.$transaction(async (tx) => {
        const product = await tx.product.create({ data: input });
        if (input.quantityInStock > 0) {
          await tx.stockMovement.create({
            data: {
              productId: product.id,
              changeQty: input.quantityInStock,
              reason: 'ADJUSTMENT',
              createdById: userId,
            },
          });
        }
        return product;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw HttpError.conflict('SKU_TAKEN', 'A product with this SKU already exists');
      }
      throw error;
    }
  },

  async update(id: number, input: UpdateProductInput, userId: number) {
    if (input.sku !== undefined) {
      const exists = await prisma.product.findFirst({
        where: {
          id: { not: id },
          sku: { equals: input.sku, mode: 'insensitive' },
        },
      });
      if (exists) throw HttpError.conflict('SKU_TAKEN', 'A product with this SKU already exists');
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const current = await tx.product.findUnique({ where: { id } });
        if (!current) throw HttpError.notFound('Product not found');

        const { quantityInStock, ...productData } = input;
        if (quantityInStock !== undefined && quantityInStock !== current.quantityInStock) {
          const result = await tx.product.updateMany({
            where: { id, quantityInStock: current.quantityInStock },
            data: { quantityInStock },
          });
          if (result.count !== 1) {
            throw HttpError.conflict(
              'STOCK_CHANGED',
              'Stock changed while applying this adjustment; reload the product and retry',
            );
          }
          await tx.stockMovement.create({
            data: {
              productId: id,
              changeQty: quantityInStock - current.quantityInStock,
              reason: 'ADJUSTMENT',
              createdById: userId,
            },
          });
        }

        return tx.product.update({ where: { id }, data: productData });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw HttpError.conflict('SKU_TAKEN', 'A product with this SKU already exists');
      }
      throw error;
    }
  },

  /** Soft delete — preserves order history that references the product. */
  async remove(id: number) {
    const product = await prisma.product.findUnique({ where: { id }, select: { id: true } });
    if (!product) throw HttpError.notFound('Product not found');
    await prisma.product.update({ where: { id }, data: { isActive: false } });
  },

  async lowStock() {
    // Items at or below their reorder level (raw SQL: column-to-column comparison).
    return prisma.$queryRaw`
      SELECT id, sku, name, quantity_in_stock AS "quantityInStock", reorder_level AS "reorderLevel"
      FROM products
      WHERE is_active = true AND quantity_in_stock <= reorder_level
      ORDER BY quantity_in_stock ASC`;
  },
};
