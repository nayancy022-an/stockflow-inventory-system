import { Router } from 'express';
import { ordersController } from './orders.controller';
import { createOrderSchema, listOrdersQuery, updateStatusSchema } from './orders.schema';
import { authenticate } from '../../middleware/auth';
import { authorize } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { HttpError } from '../../utils/httpError';
import type { NextFunction, Request, Response } from 'express';

const router = Router();
router.use(authenticate);

function restrictPurchaseOrders(req: Request, _res: Response, next: NextFunction) {
  if (
    req.body.type === 'PURCHASE' &&
    req.user?.role !== 'ADMIN' &&
    req.user?.role !== 'MANAGER'
  ) {
    return next(HttpError.forbidden('Only Admins and Managers can create purchase orders'));
  }
  return next();
}

router.post('/', validate(createOrderSchema), restrictPurchaseOrders, asyncHandler(ordersController.create));
router.get('/', validate(listOrdersQuery, 'query'), asyncHandler(ordersController.list));
router.get('/:id', asyncHandler(ordersController.getOne));
router.patch(
  '/:id/status',
  authorize('ADMIN', 'MANAGER'),
  validate(updateStatusSchema),
  asyncHandler(ordersController.updateStatus),
);

export default router;
