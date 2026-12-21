import { z } from 'zod';
import { personRole } from './planning.ts';

export const customerList = z.array(z.object({ id: z.uuid(), name: z.string() }));
export const peopleList = z.array(
  z.object({
    id: z.uuid(),
    displayName: z.string(),
    role: personRole,
    username: z.string().optional(),
    externalId: z.string().min(1).max(160).optional(),
  }),
);

export type Customer = z.infer<typeof customerList>[number];
export type Person = z.infer<typeof peopleList>[number];
