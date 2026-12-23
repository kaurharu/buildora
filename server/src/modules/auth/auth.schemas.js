import { z } from 'zod';

const email = z.string().trim().toLowerCase().email('Enter a valid email address');
const password = z.string().min(1, 'Enter your password').max(200);

export const loginSchema = z.object({
  email,
  password,
  category: z.enum(['employer', 'admin', 'employee'], { message: 'Choose Employer, Employee or Admin' }),
});

export const clientLoginSchema = z.object({ email, password, code: z.string().trim().max(100).optional() });

export const switchSchema = z.object({ tenantId: z.uuid('Choose a business'), asClient: z.boolean().default(false) });
export const codeSchema = z.object({ code: z.string({ message: 'Type the code' }).trim().min(1, 'Type the code').max(100) });

export const adminLoginSchema = z.object({ email, password });

export const changePasswordSchema = z.object({
  currentPassword: z.string().max(200).optional(),
  newPassword: z.string().min(1, 'Enter a new password').max(200),
});
