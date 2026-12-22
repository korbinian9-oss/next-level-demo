import { z } from 'zod';

// PostgreSQL's civil calendar begins at year 1 for these unsigned ISO dates.
export const date = z.iso.date().regex(/^(?!0000-)/);
// The exclusive end of a seven-day view must still fit a four-digit ISO year.
export const latestPlanningStart = '9999-12-24';
export const planningStart = date.refine((value) => value <= latestPlanningStart);
export const maxTaskMinutes = 365 * 1440;
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
// Civil date/time in the shared Europe/Berlin planning calendar.
export const moment = z
  .string()
  .length(16)
  .refine(
    (value) =>
      value[10] === 'T' &&
      date.safeParse(value.slice(0, 10)).success &&
      time.safeParse(value.slice(11)).success,
  );
export const personRole = z.enum(['project_manager', 'team_member']);
export const demoRole = z.enum(['project_manager', 'team_member', 'reader']);
export const priority = z.enum(['high', 'medium', 'low']);
export const status = z.enum(['open', 'proposed', 'scheduled', 'in_progress', 'done']);
const personFields = {
  displayName: z.string().trim().min(1).max(100),
  role: personRole,
  capacityMinutes: z.int().min(1).max(1440),
};
const taskFields = {
  title: z.string().trim().min(1).max(180),
  note: z.string().trim().max(500).optional(),
  priority,
  durationMinutes: z.int().min(1).max(maxTaskMinutes),
  dueAt: moment.nullable(),
  projectId: z.uuid().nullable().optional(),
  dependsOn: z.array(z.uuid()).optional(),
};
const projectFields = {
  name: z.string().trim().min(1).max(180),
  memberIds: z.array(z.uuid()),
};
export const person = z.object({ id: z.uuid(), ...personFields });
export const task = z.object({ id: z.uuid(), ...taskFields, status });
export const project = z.object({ id: z.uuid(), ...projectFields });
export const rule = z.object({
  personId: z.uuid(),
  weekday: z.int().min(1).max(7),
  startTime: time,
  endTime: time,
});
export const exception = z.object({
  personId: z.uuid(),
  date,
  startTime: time.nullable(),
  endTime: time.nullable(),
});
export const slot = z.object({ personId: z.uuid(), startAt: moment, endAt: moment });
const sharePercent = z.int().min(1).max(100);
const distributionShare = z.object({ personId: z.uuid(), percent: sharePercent });
export const distributionShares = z
  .array(distributionShare)
  .min(1)
  .max(100)
  .refine(
    (shares) =>
      shares.reduce((total, share) => total + share.percent, 0) === 100 &&
      new Set(shares.map((share) => share.personId)).size === shares.length,
  );
export const assignment = slot.extend({
  taskId: z.uuid(),
  sharePercent: sharePercent.optional(),
  state: z.enum(['proposed', 'confirmed']),
  isLocked: z.boolean(),
  isManual: z.boolean().default(false),
  reason: z.string(),
  alternative: slot.nullable(),
  alternativeSlots: z.array(slot).min(1).optional(),
});
export const plan = z.object({
  revision: z.int().nonnegative(),
  canRestore: z.boolean(),
  restoreIssue: z.string().optional(),
  // Present only in a saved undo snapshot if a confirmed move changed the duration.
  undoDurationTaskId: z.uuid().optional(),
  people: z.array(person),
  projects: z.array(project).optional(),
  tasks: z.array(task),
  rules: z.array(rule),
  exceptions: z.array(exception),
  assignments: z.array(assignment),
  unplanned: z.array(z.object({ taskId: z.uuid(), reason: z.string() })),
});
export const command = z.discriminatedUnion('type', [
  z.object({ type: z.literal('savePerson'), id: z.uuid().optional(), ...personFields }),
  z.object({ type: z.literal('saveTask'), id: z.uuid().optional(), ...taskFields }),
  z.object({ type: z.literal('saveProject'), id: z.uuid().optional(), ...projectFields }),
  z.object({
    type: z.literal('setStatus'),
    taskId: z.uuid(),
    status: z.enum(['in_progress', 'done']),
  }),
  z.object({ type: z.literal('saveRule'), ...rule.shape }),
  z.object({ type: z.literal('setUpWorkweek'), ...rule.omit({ weekday: true }).shape }),
  z.object({
    type: z.literal('saveWorkweek'),
    personId: z.uuid(),
    days: z.array(rule.omit({ personId: true })).max(7),
  }),
  z.object({
    type: z.literal('saveException'),
    ...exception.shape,
    repeat: z
      .object({ intervalWeeks: z.union([z.literal(1), z.literal(2)]), until: date })
      .optional(),
    replaceExisting: z.literal(true).optional(),
  }),
  z.object({ type: z.literal('clearException'), personId: z.uuid(), date }),
  z.object({ type: z.literal('generate'), startDate: planningStart }),
  z.object({ type: z.literal('accept') }),
  z.object({ type: z.literal('discard') }),
  z.object({ type: z.literal('alternative'), taskId: z.uuid() }),
  z.object({
    type: z.literal('move'),
    taskId: z.uuid(),
    personId: z.uuid(),
    startAt: moment,
    endAt: moment.optional(),
    from: slot.optional(),
    replaceDistribution: z.literal(true).optional(),
    isLocked: z.boolean(),
  }),
  z.object({
    type: z.literal('distribute'),
    taskId: z.uuid(),
    startDate: date,
    shares: distributionShares,
    isLocked: z.boolean(),
  }),
  z.object({
    type: z.literal('schedule'),
    taskId: z.uuid(),
    durationMinutes: z.int().min(1).max(maxTaskMinutes),
    placements: z
      .array(slot.extend({ sharePercent, isLocked: z.boolean().optional() }))
      .min(1)
      .max(1000),
    isLocked: z.boolean(),
  }),
  z.object({ type: z.literal('backlog'), taskId: z.uuid() }),
  z.object({ type: z.literal('restore') }),
]);
export const mutation = z.object({
  role: demoRole,
  actorId: z.uuid().optional(),
  revision: z.int().nonnegative(),
  command,
});
export type Plan = z.infer<typeof plan>;
export type Assignment = z.infer<typeof assignment>;
export type Command = z.infer<typeof command>;
export type Mutation = z.infer<typeof mutation>;
export type Slot = z.infer<typeof slot>;
export type DistributionShare = z.infer<typeof distributionShare>;

export function assignmentKey(item: Pick<Assignment, 'taskId' | 'sharePercent'> & Slot) {
  return item.sharePercent === undefined
    ? item.taskId
    : `${item.taskId}/${item.personId}/${item.startAt}/${item.endAt}`;
}

export function sameSlot(a: Slot, b: Slot) {
  return a.personId === b.personId && a.startAt === b.startAt && a.endAt === b.endAt;
}

// Older one-slot proposals remain readable; new alternatives replace the whole task.
export function taskAlternative(plan: Plan, taskId: string): Slot[] {
  const entries = plan.assignments.filter((a) => a.taskId === taskId);
  return (
    entries.find((a) => a.alternativeSlots)?.alternativeSlots ??
    (entries[0]?.alternative ? [entries[0].alternative] : [])
  );
}
export function alternativePlan(plan: Plan, taskId: string): Plan {
  const original = plan.assignments.find((a) => a.taskId === taskId)!;
  const slots = taskAlternative(plan, taskId);
  return {
    ...plan,
    assignments: [
      ...plan.assignments.filter((a) => a.taskId !== taskId),
      ...slots.map((slot) => ({
        ...original,
        ...slot,
        sharePercent: slots.length > 1 ? 100 : undefined,
        alternative: null,
        alternativeSlots: undefined,
      })),
    ],
  };
}
