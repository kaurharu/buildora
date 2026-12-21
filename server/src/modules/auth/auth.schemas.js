import { z } from 'zod';

const email = z.string().trim().toLowerCase().email('Enter a valid email address');
const password = z.string().min(1, 'Enter your password').max(200);

export const loginSchema = z.object({
  email,
  password,
  category: z.enum(['employer', 'employee', 'client'], { message: 'Choose Employer, Employee or Client' }),
});

export const adminLoginSchema = z.object({ email, password });

export const changePasswordSchema = z.object({
  currentPassword: z.string().max(200).optional(),
  newPassword: z.string().min(1, 'Enter a new password').max(200),
});
