
import { Prisma, OrderStatus } from '@prisma/client';
import crypto from 'node:crypto';
import { prisma } from '../../config/prisma';
import { HttpError } from '../../utils/httpError';
import {
  MAX_ORDER_AMOUNT,
  MAX_POSTGRES_INT,
} from '../../utils/inventoryLimits';
import { redactOrderCosts } from '../../utils/costAccess';
import type { UserRole } from '@prisma/client';
import type { CreateOrderInput, ListOrdersQuery } from './orders.schema';

// Allowed order status transitions.
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['FULFILLED', 'CANCELLED'],
  FULFILLED: [],
  CANCELLED: [],
};

const ORDER_INCLUDE = {
  items: true,
} satisfies Prisma.OrderInclude;
const MAX_ORDER_AMOUNT_DECIMAL = new Prisma.Decimal(MAX_ORDER_AMOUNT);

export const ordersService = {
  /**
   * Creates an order and adjusts inventory atomically.
   * Supports idempotency to prevent duplicate orders.
   */
  async create(
    userId: number,
    input: CreateOrderInput,
    idempotencyKey?: string,
  ) {
    const requestHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ userId, input }))
      .digest('hex');

    // Check whether this request was already processed.
    if (idempotencyKey) {
      const existing = await prisma.order.findUnique({
        where: { idempotencyKey },
        include: ORDER_INCLUDE,
      });

      if (existing) {
        if (existing.idempotencyHash !== requestHash) {
          throw HttpError.conflict(
            'IDEMPOTENCY_KEY_REUSED',
            'This Idempotency-Key was already used with a different request',
          );
        }

        return existing;
      }
    }

    try {
      return await prisma.$transaction(
        async (tx) => {
          const productIds = [
            ...new Set(input.items.map((item) => item.productId)),
          ];

          const products = await tx.product.findMany({
            where: { id: { in: productIds } },
          });

          const byId = new Map(products.map((product) => [product.id, product]));

          const requestedByProduct = new Map<number, number>();

          // Aggregate duplicate product lines.
          for (const item of input.items) {
            const requested =
              (requestedByProduct.get(item.productId) ?? 0) + item.quantity;
            if (
              !Number.isSafeInteger(item.quantity) ||
              item.quantity <= 0 ||
              requested > MAX_POSTGRES_INT
            ) {
              throw HttpError.badRequest(
                'Combined order quantity exceeds the maximum supported stock',
              );
            }
            requestedByProduct.set(
              item.productId,
              requested,
            );
          }

          // Validate products and calculate exact monetary values before changing stock.
          for (const productId of productIds) {
            const product = byId.get(productId);

            if (!product || !product.isActive) {
              throw HttpError.badRequest(`Product ${productId} not found`);
            }

            const requested = requestedByProduct.get(productId)!;

            if (input.type === 'SALE' && product.quantityInStock < requested) {
              throw HttpError.conflict(
                'INSUFFICIENT_STOCK',
                `Not enough stock for "${product.name}"`,
                {
                  productId,
                  available: product.quantityInStock,
                  requested,
                },
              );
            }
          }

          const orderItems = input.items.map((item) => {
            const product = byId.get(item.productId)!;
            const unitPrice =
              input.type === 'SALE' ? product.unitPrice : product.costPrice;

            return {
              productId: item.productId,
              quantity: item.quantity,
              unitPrice,
              lineTotal: unitPrice.mul(item.quantity),
            };
          });
          const totalAmount = orderItems.reduce(
            (total, item) => total.plus(item.lineTotal),
            new Prisma.Decimal(0),
          );

          if (totalAmount.gt(MAX_ORDER_AMOUNT_DECIMAL)) {
            throw HttpError.badRequest(
              'Order total exceeds the maximum supported monetary amount',
            );
          }

          // Update inventory with conditional updates.
          for (const productId of productIds) {
            const quantity = requestedByProduct.get(productId)!;

            const result =
              input.type === 'SALE'
                ? await tx.product.updateMany({
                    where: {
                      id: productId,
                      isActive: true,
                      quantityInStock: { gte: quantity },
                    },
                    data: {
                      quantityInStock: { decrement: quantity },
                    },
                  })
                : await tx.product.updateMany({
                    where: {
                      id: productId,
                      isActive: true,
                      quantityInStock: {
                        lte: MAX_POSTGRES_INT - quantity,
                      },
                    },
                    data: {
                      quantityInStock: { increment: quantity },
                    },
                  });

            if (result.count !== 1) {
              const latest = await tx.product.findUnique({
                where: { id: productId },
              });

              if (!latest?.isActive) {
                throw HttpError.conflict(
                  'PRODUCT_UNAVAILABLE',
                  `Product ${productId} is no longer available`,
                  { productId },
                );
              }
              if (input.type === 'PURCHASE') {
                throw HttpError.conflict(
                  'STOCK_CAPACITY_EXCEEDED',
                  `Stock capacity would be exceeded for "${latest.name}"`,
                  {
                    productId,
                    available: latest.quantityInStock,
                    requested: quantity,
                    maximum: MAX_POSTGRES_INT,
                  },
                );
              }

              throw HttpError.conflict(
                'INSUFFICIENT_STOCK',
                `Stock changed while processing "${latest?.name ?? productId}"`,
                {
                  productId,
                  available: latest?.quantityInStock ?? 0,
                  requested: quantity,
                },
              );
            }
          }

          // Create order and its items.
          const order = await tx.order.create({
            data: {
              orderNumber: `${
                input.type === 'SALE' ? 'SO' : 'PO'
              }-${crypto.randomUUID()}`,

              ...(idempotencyKey
                ? {
                    idempotencyKey,
                    idempotencyHash: requestHash,
                  }
                : {}),

              type: input.type,
              status: 'CONFIRMED',
              supplierId: input.supplierId,
              customerName: input.customerName,
              totalAmount,
              createdById: userId,

              items: {
                create: orderItems,
              },
            },
            include: ORDER_INCLUDE,
          });

          // Record inventory movements.
          for (const item of input.items) {
            const delta =
              input.type === 'SALE'
                ? -item.quantity
                : item.quantity;

            await tx.stockMovement.create({
              data: {
                productId: item.productId,
                changeQty: delta,
                reason: input.type,
                referenceOrderId: order.id,
                createdById: userId,
              },
            });
          }

          // Generate low-stock notifications.
          if (input.type === 'SALE') {
            for (const productId of productIds) {
              const product = await tx.product.findUnique({
                where: { id: productId },
              });

              if (
                product &&
                product.quantityInStock <= product.reorderLevel
              ) {
                await tx.notification.create({
                  data: {
                    type: 'LOW_STOCK',
                    message: `"${product.name}" is low on stock (${product.quantityInStock} left)`,
                  },
                });
              }
            }
          }

          return order;
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        },
      );
    } catch (error) {
      // Handle concurrent duplicate requests.
      if (
        idempotencyKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await prisma.order.findUnique({
          where: { idempotencyKey },
          include: ORDER_INCLUDE,
        });

        if (existing && existing.idempotencyHash === requestHash) {
          return existing;
        }

        if (existing) {
          throw HttpError.conflict(
            'IDEMPOTENCY_KEY_REUSED',
            'This Idempotency-Key was already used with a different request',
          );
        }
      }

      throw error;
    }
  },

  // List orders with filtering and pagination.
  async list(q: ListOrdersQuery, role: UserRole) {
    const where: Prisma.OrderWhereInput = {
      ...(q.type ? { type: q.type } : {}),
      ...(q.status ? { status: q.status } : {}),
    };

    const [total, data] = await Promise.all([
      prisma.order.count({ where }),

      prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        include: {
          createdBy: {
            select: { id: true, name: true },
          },
          _count: {
            select: { items: true },
          },
        },
      }),
    ]);

    return {
      data: data.map((order) => redactOrderCosts(order, role)),
      pagination: {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.ceil(total / q.limit),
      },
    };
  },

  // Get one order with its products and supplier.
  async getById(id: number, role: UserRole) {
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: { product: true },
        },
        createdBy: {
          select: { id: true, name: true },
        },
        supplier: true,
      },
    });

    if (!order) {
      throw HttpError.notFound('Order not found');
    }

    return redactOrderCosts(order, role);
  },

  /**
   * Update order status and reverse stock on cancellation.
   */
  async updateStatus(
    id: number,
    next: OrderStatus,
    userId: number,
  ) {
    return prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id },
        include: { items: true },
      });

      if (!order) {
        throw HttpError.notFound('Order not found');
      }

      if (!TRANSITIONS[order.status].includes(next)) {
        throw HttpError.conflict(
          'INVALID_TRANSITION',
          `Cannot change status from ${order.status} to ${next}`,
        );
      }

      // Atomically claim the status transition.
      const transition = await tx.order.updateMany({
        where: {
          id,
          status: order.status,
        },
        data: {
          status: next,
        },
      });

      if (transition.count !== 1) {
        throw HttpError.conflict(
          'ORDER_STATUS_CHANGED',
          'Order status changed while this request was being processed',
        );
      }

      await tx.activityLog.create({
        data: {
          userId,
          action: 'ORDER_STATUS_UPDATED',
          entity: 'ORDER',
          entityId: id,
          metadata: { from: order.status, to: next, type: order.type },
        },
      });

      // Reverse inventory movements on cancellation.
      if (next === 'CANCELLED') {
        for (const item of order.items) {
          const restore =
            order.type === 'SALE'
              ? item.quantity
              : -item.quantity;

          if (restore < 0) {
            const updated = await tx.product.updateMany({
              where: {
                id: item.productId,
                quantityInStock: { gte: -restore },
              },
              data: {
                quantityInStock: { decrement: -restore },
              },
            });

            if (updated.count !== 1) {
              throw HttpError.conflict(
                'CANNOT_REVERSE_PURCHASE',
                'Cannot cancel this purchase because some received stock has already been consumed',
                {
                  productId: item.productId,
                  requiredToRemove: -restore,
                },
              );
            }
          } else {
            const updated = await tx.product.updateMany({
              where: {
                id: item.productId,
                quantityInStock: {
                  lte: MAX_POSTGRES_INT - restore,
                },
              },
              data: {
                quantityInStock: { increment: restore },
              },
            });
            if (updated.count !== 1) {
              throw HttpError.conflict(
                'CANNOT_REVERSE_SALE',
                'Cannot cancel this sale because restoring stock would exceed the maximum supported quantity',
                {
                  productId: item.productId,
                  quantityToRestore: restore,
                  maximum: MAX_POSTGRES_INT,
                },
              );
            }
          }

          await tx.stockMovement.create({
            data: {
              productId: item.productId,
              changeQty: restore,
              reason:
                order.type === 'SALE'
                  ? 'RETURN'
                  : 'ADJUSTMENT',
              referenceOrderId: order.id,
              createdById: userId,
            },
          });
        }
      }

      return tx.order.findUniqueOrThrow({
        where: { id },
      });
    });
  },
};
