import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { authenticate } from '../../middleware/auth';
import { authorize } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { createSupplierSchema } from './suppliers.schema';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({ data: await prisma.supplier.findMany({ orderBy: { name: 'asc' } }) });
  }),
);

router.post(
  '/',
  authorize('ADMIN', 'MANAGER'),
  validate(createSupplierSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json({ data: await prisma.supplier.create({ data: req.body }) });
  }),
);

export default router;
