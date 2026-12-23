import { z } from 'zod';

const email = z.string().trim().toLowerCase().email('Enter a valid email address');
const password = z.string().min(1, 'Enter your password').max(200);

export const loginSchema = z.object({
  email,
  password,
  category: z.enum(['employer', 'employee', 'client'], { message: 'Choose Employer, Employee or Client' }),
});

export const switchSchema = z.object({ tenantId: z.uuid('Choose a business') });
export const codeSchema = z.object({ code: z.string({ message: 'Type the code' }).trim().min(8, 'The code has 8 letters and numbers').max(20, 'The code has 8 letters and numbers') });

export const adminLoginSchema = z.object({ email, password });

export const changePasswordSchema = z.object({
  currentPassword: z.string().max(200).optional(),
  newPassword: z.string().min(1, 'Enter a new password').max(200),
});
