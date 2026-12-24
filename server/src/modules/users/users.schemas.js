import { z } from 'zod';
import { jobRolesField } from '../jobRoles/jobRoles.js';

const optionalText = (max) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

const areas = z.array(z.string().max(40)).max(100);

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the full name').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  phone: optionalText(30),
  role: z.enum(['office_admin', 'supervisor', 'employee'], { message: 'Choose a role' }),
  employeeType: z.enum(['tfn', 'abn']).optional(),
  jobRoles: jobRolesField, // what an employee or supervisor does, such as Carpenter
  temporaryPassword: optionalText(100),
  areas: areas.optional(), // left out: what a new person in this role starts with
});

// What the owner ticks for an Office Admin or a supervisor
export const accessSchema = z.object({ areas, orderProjectIds: z.array(z.uuid()).max(500).default([]) });

export const updateUserSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter the full name').max(120).optional(),
    phone: z.string().trim().max(30).optional(),
    role: z.enum(['owner', 'office_admin', 'supervisor', 'employee']).optional(),
    employeeType: z.enum(['tfn', 'abn']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
