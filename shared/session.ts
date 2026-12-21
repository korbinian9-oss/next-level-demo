import { z } from 'zod';
import { customerList } from './directory.ts';
import { demoRole } from './planning.ts';

export const login = z.object({
  customerId: z.uuid(),
  username: z.string().trim().min(1).max(100).toLowerCase(),
  password: z.string().min(1).max(100),
});

export const sessionUser = z.object({
  id: z.uuid(),
  displayName: z.string(),
  customer: customerList.element,
  role: demoRole,
  username: z.string(),
  externalId: z.string(),
});

export type Login = z.infer<typeof login>;
export type SessionUser = z.infer<typeof sessionUser>;
