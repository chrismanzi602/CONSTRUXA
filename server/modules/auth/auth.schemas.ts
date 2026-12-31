import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password must not exceed 128 characters.')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
  .regex(/[0-9]/, 'Password must contain at least one number.');

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required.').max(160),
  email: z.string().trim().email('Enter a valid email address.').max(255).transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(40).optional().default(''),
  password: passwordSchema,
  accountType: z.enum(['professional', 'supplier']),
  title: z.string().trim().max(120).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(255).transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Password is required.').max(128),
  device: z.string().trim().max(160).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(255).transform((v) => v.toLowerCase()),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, 'Reset token is invalid.'),
  password: passwordSchema,
});

export const activateAccountSchema = z.object({
  token: z.string().trim().min(16, 'Activation token is invalid.'),
  password: passwordSchema,
  name: z.string().trim().min(2).max(160).optional(),
});

export const sessionIdParamsSchema = z.object({
  id: z.string().trim().min(1, 'Session ID is required.').max(120),
});
