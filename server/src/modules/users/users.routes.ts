import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { authenticate } from '../../middleware/auth';
import { authorize } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';

const updateSchema = z.object({
  role: z.enum(['ADMIN', 'MANAGER', 'STAFF']).optional(),
  isActive: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field must be provided');

const router = Router();
// User management is ADMIN-only.
router.use(authenticate, authorize('ADMIN'));

const publicSelect = { id: true, name: true, email: true, role: true, isActive: true, createdAt: true };

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({ data: await prisma.user.findMany({ select: publicSelect, orderBy: { createdAt: 'desc' } }) });
  }),
);

router.patch(
  '/:id',
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const user = await prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({
        where: { id },
        select: { role: true, isActive: true },
      });
      const updated = await tx.user.update({
        where: { id },
        data: req.body,
        select: publicSelect,
      });
      if (
        current &&
        (current.role !== updated.role || current.isActive !== updated.isActive)
      ) {
        await tx.refreshSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.activityLog.create({
          data: {
            userId: req.user!.sub,
            action: 'USER_ACCESS_UPDATED',
            entity: 'USER',
            entityId: id,
            metadata: {
              before: { role: current.role, isActive: current.isActive },
              after: { role: updated.role, isActive: updated.isActive },
            },
          },
        });
      }
      return updated;
    });
    res.json({ data: user });
  }),
);

export default router;
