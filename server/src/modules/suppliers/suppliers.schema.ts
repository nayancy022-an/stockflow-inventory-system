import { z } from 'zod';

export const createSupplierSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().max(254).email().optional(),
  phone: z
    .string()
    .trim()
    .max(30)
    .refine(
      (value) => value === '' || (/^(?=.*\d)\+?[0-9\s().-]+$/.test(value)),
      'Enter a valid phone number',
    )
    .optional(),
  address: z.string().trim().max(200).optional(),
});
