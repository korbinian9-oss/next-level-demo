import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { and, eq, inArray, sql, type Column } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  assignments,
  availabilityExceptions,
  availabilityRules,
  customers,
  people,
  planningState,
  projectMembers,
  projects,
  taskDependencies,
  tasks,
  unplannedTasks,
} from '../../database/schema.ts';
import { assignmentKey, plan as planSchema, type Plan } from '../../shared/planning.ts';
import { withRestoreStatus } from '../domain/restore.ts';
import { CustomerNotFound } from '../application/directory.ts';
import type { PlanChange } from '../application/planning.ts';
import { PlanningError } from '../application/planning-error.ts';
import { translateDatabaseError } from './postgres.ts';

const civil = (value: string) => value.replace(' ', 'T').slice(0, 16);

function groupedIds<T>(rows: T[], key: (row: T) => string, value: (row: T) => string) {
  const grouped = new Map<string, string[]>();
  for (const row of rows) {
    const id = key(row);
    const values = grouped.get(id) ?? [];
    values.push(value(row));
    grouped.set(id, values);
  }
  return grouped;
}

async function load(db: NodePgDatabase, customerId: string) {
  const [customer] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.id, customerId));
  if (!customer) throw new CustomerNotFound();
  const [state] = await db
    .select()
    .from(planningState)
    .where(eq(planningState.customerId, customerId));
  const members = await db
    .select()
    .from(people)
    .where(eq(people.customerId, customerId))
    .orderBy(people.id);
  const projectRows = await db
    .select()
    .from(projects)
    .where(eq(projects.customerId, customerId))
    .orderBy(projects.id);
  const memberships = await db
    .select()
    .from(projectMembers)
    .where(eq(projectMembers.customerId, customerId))
    .orderBy(projectMembers.personId);
  const dependencies = await db
    .select()
    .from(taskDependencies)
    .where(eq(taskDependencies.customerId, customerId))
    .orderBy(taskDependencies.predecessorId);
  const membersByProject = groupedIds(
    memberships,
    (m) => m.projectId,
    (m) => m.personId,
  );
  const predecessorsByTask = groupedIds(
    dependencies,
    (d) => d.taskId,
    (d) => d.predecessorId,
  );
  const work = await db
    .select()
    .from(tasks)
    .where(eq(tasks.customerId, customerId))
    .orderBy(tasks.id);
  const rules = await db
    .select()
    .from(availabilityRules)
    .where(eq(availabilityRules.customerId, customerId))
    .orderBy(availabilityRules.personId, availabilityRules.weekday);
  const exceptions = await db
    .select()
    .from(availabilityExceptions)
    .where(eq(availabilityExceptions.customerId, customerId))
    .orderBy(availabilityExceptions.personId, availabilityExceptions.date);
  const slots = await db
    .select()
    .from(assignments)
    .where(eq(assignments.customerId, customerId))
    .orderBy(assignments.taskId, assignments.startAt, assignments.personId, assignments.endAt);
  const unplanned = await db
    .select()
    .from(unplannedTasks)
    .where(eq(unplannedTasks.customerId, customerId))
    .orderBy(unplannedTasks.taskId);
  const previous = state?.previous ? planSchema.parse(state.previous) : null;
  const plan = planSchema.parse({
    revision: state?.revision ?? 0,
    canRestore: false,
    people: members.map(({ id, displayName, role, capacityMinutes }) => ({
      id,
      displayName,
      role,
      capacityMinutes,
    })),
    projects: projectRows.map(({ id, name }) => ({
      id,
      name,
      memberIds: membersByProject.get(id) ?? [],
    })),
    tasks: work.map(({ projectId, ...t }) => ({
      ...t,
      note: t.note || undefined,
      dueAt: t.dueAt ? civil(t.dueAt) : null,
      ...(projectId ? { projectId } : {}),
      ...(predecessorsByTask.has(t.id) ? { dependsOn: predecessorsByTask.get(t.id) } : {}),
    })),
    rules,
    exceptions,
    assignments: slots.map(({ sharePercent, alternativeSlots, ...s }) => ({
      ...s,
      ...(sharePercent === null ? {} : { sharePercent }),
      ...(alternativeSlots ? { alternativeSlots } : {}),
      startAt: civil(s.startAt),
      endAt: civil(s.endAt),
      alternative:
        s.alternativePersonId && s.alternativeStartAt && s.alternativeEndAt
          ? {
              personId: s.alternativePersonId,
              startAt: civil(s.alternativeStartAt),
              endAt: civil(s.alternativeEndAt),
            }
          : null,
    })),
    unplanned,
  });
  const assignmentIds = new Map(
    plan.assignments.map((item, index) => [assignmentKey(item), slots[index]!.id]),
  );
  return { previous, plan: withRestoreStatus(plan, previous), assignmentIds };
}

function validateReferences(plan: Plan) {
  const members = new Set(plan.people.map((p) => p.id));
  const work = new Set(plan.tasks.map((t) => t.id));
  const projectIds = new Set(plan.projects?.map((p) => p.id));
  const distributed = new Set(
    plan.assignments.filter((a) => a.sharePercent !== undefined).map((a) => a.taskId),
  );
  if (
    members.size !== plan.people.length ||
    work.size !== plan.tasks.length ||
    projectIds.size !== (plan.projects?.length ?? 0) ||
    plan.tasks.some((task) => task.dependsOn?.length && !task.projectId) ||
    new Set(plan.rules.map((r) => `${r.personId}:${r.weekday}`)).size !== plan.rules.length ||
    new Set(plan.exceptions.map((e) => `${e.personId}:${e.date}`)).size !==
      plan.exceptions.length ||
    new Set(plan.assignments.map(assignmentKey)).size !== plan.assignments.length ||
    new Set(plan.unplanned.map((u) => u.taskId)).size !== plan.unplanned.length ||
    plan.rules.some((r) => !members.has(r.personId) || r.startTime >= r.endTime) ||
    plan.exceptions.some(
      (e) =>
        !members.has(e.personId) ||
        (e.startTime === null) !== (e.endTime === null) ||
        (e.startTime !== null && e.endTime !== null && e.startTime >= e.endTime),
    ) ||
    plan.assignments.some(
      (a) =>
        !members.has(a.personId) ||
        !work.has(a.taskId) ||
        (a.sharePercent === undefined && distributed.has(a.taskId)) ||
        a.startAt >= a.endAt ||
        (a.alternativeSlots &&
          (a.state !== 'proposed' ||
            a.alternativeSlots.some((s) => !members.has(s.personId) || s.startAt >= s.endAt))) ||
        (a.alternative &&
          (!members.has(a.alternative.personId) || a.alternative.startAt >= a.alternative.endAt)),
    ) ||
    plan.unplanned.some((u) => !work.has(u.taskId))
  )
    throw new PlanningError(409);
}

// The caller has validated the natural keys and locked the customer. Ignore
// untouched rows instead of sending a write for every working day on every edit.
function changes<T>(before: T[], after: T[], key: (item: T) => string) {
  const prior = new Map(before.map((item) => [key(item), item]));
  const changed = after.filter((item) => {
    const id = key(item);
    const original = prior.get(id);
    prior.delete(id);
    return !isDeepStrictEqual(original, item);
  });
  return { changed, removed: [...prior.values()] };
}

// A proposal can change hundreds of rows. Keep each statement small and all
// batches inside the same customer transaction.
function* batches<T>(items: T[]) {
  const size = 250;
  for (let i = 0; i < items.length; i += size) yield items.slice(i, i + size);
}

const excluded = (column: Column) => sql`excluded.${sql.identifier(column.name)}`;

function dependencyLists(plan: Plan) {
  return plan.tasks.flatMap((task) =>
    task.projectId && task.dependsOn?.length
      ? [{ taskId: task.id, projectId: task.projectId, predecessors: task.dependsOn }]
      : [],
  );
}

export function postgresPlanningStore(db: NodePgDatabase) {
  return {
    async read(customerId: string): Promise<Plan> {
      // All component queries see the same committed plan.
      return db
        .transaction(async (tx) => (await load(tx, customerId)).plan, {
          isolationLevel: 'repeatable read',
          accessMode: 'read only',
        })
        .catch(translateDatabaseError);
    },
    async update(customerId: string, expectedRevision: number, change: PlanChange): Promise<Plan> {
      return db
        .transaction(async (tx) => {
          const locked = await tx.execute(
            sql`select id from customers where id = ${customerId} for update`,
          );
          if (!locked.rows.length) throw new CustomerNotFound();
          const current = await load(tx, customerId);
          if (current.plan.revision !== expectedRevision) throw new PlanningError(409);
          const result = change(structuredClone(current.plan), structuredClone(current.previous));
          if (result === null) return current.plan;
          const next = planSchema.parse(result.plan);
          const previous = result.previous === null ? null : planSchema.parse(result.previous);
          validateReferences(next);
          if (previous) validateReferences(previous);
          const before = current.plan;
          const members = changes(before.people, next.people, (p) => p.id);
          const projectChanges = changes(before.projects ?? [], next.projects ?? [], (p) => p.id);
          const work = changes(before.tasks, next.tasks, (t) => t.id);
          const dependencies = changes(
            dependencyLists(before),
            dependencyLists(next),
            (item) => item.taskId,
          );
          const changedDependencies = [...dependencies.removed, ...dependencies.changed];
          for (const batch of batches(changedDependencies)) {
            await tx.delete(taskDependencies).where(
              and(
                eq(taskDependencies.customerId, customerId),
                inArray(
                  taskDependencies.taskId,
                  batch.map((item) => item.taskId),
                ),
              ),
            );
          }
          const slots = changes(before.assignments, next.assignments, assignmentKey);
          const backlog = changes(before.unplanned, next.unplanned, (u) => u.taskId);
          const rules = changes(before.rules, next.rules, (r) => r.personId + ':' + r.weekday);
          const exceptions = changes(
            before.exceptions,
            next.exceptions,
            (e) => e.personId + ':' + e.date,
          );
          for (const batch of batches(slots.removed)) {
            await tx.delete(assignments).where(
              and(
                eq(assignments.customerId, customerId),
                inArray(
                  assignments.id,
                  batch.map((item) => current.assignmentIds.get(assignmentKey(item))!),
                ),
              ),
            );
          }
          for (const batch of batches(backlog.removed)) {
            await tx.delete(unplannedTasks).where(
              and(
                eq(unplannedTasks.customerId, customerId),
                inArray(
                  unplannedTasks.taskId,
                  batch.map((item) => item.taskId),
                ),
              ),
            );
          }
          for (const r of rules.removed) {
            await tx
              .delete(availabilityRules)
              .where(
                and(
                  eq(availabilityRules.customerId, customerId),
                  eq(availabilityRules.personId, r.personId),
                  eq(availabilityRules.weekday, r.weekday),
                ),
              );
          }
          for (const e of exceptions.removed) {
            await tx
              .delete(availabilityExceptions)
              .where(
                and(
                  eq(availabilityExceptions.customerId, customerId),
                  eq(availabilityExceptions.personId, e.personId),
                  eq(availabilityExceptions.date, e.date),
                ),
              );
          }
          for (const p of members.changed) {
            await tx
              .insert(people)
              .values({ ...p, customerId })
              .onConflictDoUpdate({
                target: [people.customerId, people.id],
                set: {
                  displayName: p.displayName,
                  role: p.role,
                  capacityMinutes: p.capacityMinutes,
                },
                setWhere: eq(people.customerId, customerId),
              });
          }
          for (const project of projectChanges.changed) {
            await tx
              .insert(projects)
              .values({ id: project.id, customerId, name: project.name })
              .onConflictDoUpdate({
                target: [projects.customerId, projects.id],
                set: { name: project.name },
                setWhere: eq(projects.customerId, customerId),
              });
            const prior = new Set(before.projects?.find((p) => p.id === project.id)?.memberIds);
            const added = project.memberIds.filter((personId) => !prior.delete(personId));
            for (const batch of batches([...prior])) {
              await tx
                .delete(projectMembers)
                .where(
                  and(
                    eq(projectMembers.customerId, customerId),
                    eq(projectMembers.projectId, project.id),
                    inArray(projectMembers.personId, batch),
                  ),
                );
            }
            for (const batch of batches(added)) {
              await tx
                .insert(projectMembers)
                .values(batch.map((personId) => ({ customerId, projectId: project.id, personId })));
            }
          }
          for (const batch of batches(work.changed)) {
            await tx
              .insert(tasks)
              .values(batch.map((t) => ({ ...t, customerId })))
              .onConflictDoUpdate({
                target: [tasks.customerId, tasks.id],
                set: {
                  title: excluded(tasks.title),
                  note: excluded(tasks.note),
                  durationMinutes: excluded(tasks.durationMinutes),
                  priority: excluded(tasks.priority),
                  projectId: excluded(tasks.projectId),
                  dueAt: excluded(tasks.dueAt),
                  status: excluded(tasks.status),
                },
                setWhere: eq(tasks.customerId, customerId),
              });
          }
          for (const { taskId, projectId, predecessors } of dependencies.changed) {
            for (const batch of batches(predecessors)) {
              await tx
                .insert(taskDependencies)
                .values(
                  batch.map((predecessorId) => ({ customerId, projectId, taskId, predecessorId })),
                );
            }
          }
          for (const r of rules.changed) {
            await tx
              .insert(availabilityRules)
              .values({ ...r, id: randomUUID(), customerId })
              .onConflictDoUpdate({
                target: [
                  availabilityRules.customerId,
                  availabilityRules.personId,
                  availabilityRules.weekday,
                ],
                set: { startTime: r.startTime, endTime: r.endTime },
                setWhere: eq(availabilityRules.customerId, customerId),
              });
          }
          for (const e of exceptions.changed) {
            await tx
              .insert(availabilityExceptions)
              .values({ ...e, id: randomUUID(), customerId })
              .onConflictDoUpdate({
                target: [
                  availabilityExceptions.customerId,
                  availabilityExceptions.personId,
                  availabilityExceptions.date,
                ],
                set: { startTime: e.startTime, endTime: e.endTime },
                setWhere: eq(availabilityExceptions.customerId, customerId),
              });
          }
          for (const batch of batches(slots.changed)) {
            const rows = batch.map(({ alternative, ...item }) => ({
              ...item,
              customerId,
              id: current.assignmentIds.get(assignmentKey(item)) ?? randomUUID(),
              sharePercent: item.sharePercent ?? null,
              alternativeSlots: item.alternativeSlots ?? null,
              alternativePersonId: alternative?.personId ?? null,
              alternativeStartAt: alternative?.startAt ?? null,
              alternativeEndAt: alternative?.endAt ?? null,
            }));
            await tx
              .insert(assignments)
              .values(rows)
              .onConflictDoUpdate({
                target: assignments.id,
                set: {
                  personId: excluded(assignments.personId),
                  startAt: excluded(assignments.startAt),
                  endAt: excluded(assignments.endAt),
                  state: excluded(assignments.state),
                  isLocked: excluded(assignments.isLocked),
                  isManual: excluded(assignments.isManual),
                  reason: excluded(assignments.reason),
                  sharePercent: excluded(assignments.sharePercent),
                  alternativeSlots: excluded(assignments.alternativeSlots),
                  alternativePersonId: excluded(assignments.alternativePersonId),
                  alternativeStartAt: excluded(assignments.alternativeStartAt),
                  alternativeEndAt: excluded(assignments.alternativeEndAt),
                },
                setWhere: eq(assignments.customerId, customerId),
              });
          }
          for (const batch of batches(backlog.changed)) {
            await tx
              .insert(unplannedTasks)
              .values(batch.map((item) => ({ ...item, id: randomUUID(), customerId })))
              .onConflictDoUpdate({
                target: [unplannedTasks.customerId, unplannedTasks.taskId],
                set: { reason: excluded(unplannedTasks.reason) },
                setWhere: eq(unplannedTasks.customerId, customerId),
              });
          }
          if (work.removed.length)
            await tx.delete(tasks).where(
              and(
                eq(tasks.customerId, customerId),
                inArray(
                  tasks.id,
                  work.removed.map((item) => item.id),
                ),
              ),
            );
          for (const batch of batches(projectChanges.removed)) {
            await tx.delete(projects).where(
              and(
                eq(projects.customerId, customerId),
                inArray(
                  projects.id,
                  batch.map((project) => project.id),
                ),
              ),
            );
          }
          if (members.removed.length)
            await tx.delete(people).where(
              and(
                eq(people.customerId, customerId),
                inArray(
                  people.id,
                  members.removed.map((item) => item.id),
                ),
              ),
            );
          const revision = current.plan.revision + 1;
          await tx
            .insert(planningState)
            .values({ customerId, revision, previous })
            .onConflictDoUpdate({
              target: planningState.customerId,
              set: { revision: sql`${planningState.revision} + 1`, previous },
            });
          return withRestoreStatus({ ...next, revision }, previous);
        })
        .catch((error: unknown) => {
          const reason = error instanceof Error && error.cause ? error.cause : error;
          if (
            reason &&
            typeof reason === 'object' &&
            'code' in reason &&
            ['23503', '23505', '23514'].includes(String(reason.code))
          )
            throw new PlanningError(409);
          translateDatabaseError(error);
        });
    },
  };
}
