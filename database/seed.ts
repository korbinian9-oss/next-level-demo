import { eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { minutesBetween } from '../backend/domain/planner.ts';
import { demoPersonId, demoRowId, demoScenarios, north, south, west } from './scenarios.ts';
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
} from './schema.ts';

export { north, south, west };

const demoPeople: [
  number: number,
  customerId: string,
  displayName: string,
  loginName: string,
  role?: 'project_manager' | 'team_member',
][] = [
  [1, north, 'Mara Feld', 'mara.feld', 'project_manager'],
  [2, north, 'Lea Sommer', 'lea.sommer'],
  [3, north, 'Aylin Kaya', 'aylin.kaya'],
  [4, north, 'Timo Brandt', 'timo.brandt'],
  [5, south, 'Sofia Albrecht', 'sofia.albrecht'],
  [6, south, 'Deniz Öztürk', 'deniz.oeztuerk'],
  [7, south, 'Katrin Vogt', 'katrin.vogt'],
  [8, south, 'Jan Reuter', 'jan.reuter', 'project_manager'],
  [9, west, 'Nina Hartmann', 'nina.hartmann', 'project_manager'],
  [10, west, 'Paul Krüger', 'paul.krueger'],
  [11, west, 'Sandra Mai', 'sandra.mai'],
  [12, west, 'Tom Weber', 'tom.weber'],
];

export async function seed(db: NodePgDatabase, now = new Date()) {
  await db.transaction(async (tx) => {
    await tx
      .insert(customers)
      .values([
        { id: north, name: 'Formwerk Studio GmbH' },
        { id: south, name: 'Lumen Werk GmbH' },
        { id: west, name: 'Brückner Service GmbH' },
      ])
      .onConflictDoNothing();

    // Take the same locks as planning writes before checking or initializing any demo plan.
    await tx.execute(sql`
      select id from customers where ${inArray(customers.id, [north, south, west])}
      order by id for update
    `);

    const initializedCustomers = new Set(
      (await tx.select({ customerId: planningState.customerId }).from(planningState)).map(
        (row) => row.customerId,
      ),
    );
    if (demoPeople.some(([, customerId]) => !initializedCustomers.has(customerId)))
      await tx
        .insert(people)
        .values(
          demoPeople
            .filter(([, customerId]) => !initializedCustomers.has(customerId))
            .map(([number, customerId, displayName, loginName, role = 'team_member']) => {
              const id = demoPersonId(number);
              return {
                id,
                customerId,
                displayName,
                loginName,
                role,
                capacityMinutes: number === 2 ? 240 : 480,
                externalId: 'demo-' + id,
              };
            }),
        )
        .onConflictDoNothing();

    // Old local plans allowed the last manager to change roles. Never promote
    // an existing person or grant write access to requests without an actor.
    const missing = await tx.execute<{ id: string }>(sql`
      select c.id from customers c
      where not exists (select 1 from planning_state s where s.customer_id = c.id)
      and not exists (
        select 1 from people p where p.customer_id = c.id and p.role = 'project_manager'
      )
      order by c.id for update
    `);
    // Recheck after the lock in case another startup just added the manager.
    for (const { id } of missing.rows) {
      await tx.execute(sql`
        insert into people (id, customer_id, display_name, role)
        select gen_random_uuid(), ${id}, 'Mara Birkenfeld', 'project_manager'
        where not exists (
          select 1 from people where customer_id = ${id} and role = 'project_manager'
        )
      `);
    }

    for (const [index, scenario] of demoScenarios(now).entries()) {
      const { customerId, project } = scenario;
      const [initialized] = await tx
        .insert(planningState)
        .values({ customerId })
        .onConflictDoNothing()
        .returning();
      // A marker survives user deletions. Older plans can have data without a marker.
      if (!initialized) continue;
      const existing = await tx.execute(sql`
        select 1 from projects where customer_id = ${customerId}
        union all select 1 from tasks where customer_id = ${customerId}
        union all select 1 from availability_rules where customer_id = ${customerId}
        union all select 1 from availability_exceptions where customer_id = ${customerId}
        union all select 1 from task_assignments where customer_id = ${customerId}
        union all select 1 from unplanned_tasks where customer_id = ${customerId}
        limit 1
      `);
      if (existing.rows.length) continue;

      // Directory-only installations may already have customized people.
      const directory = await tx.select().from(people).where(eq(people.customerId, customerId));
      const members = new Map(
        directory.filter((person) => person.role === 'team_member').map((p) => [p.id, p]),
      );
      if (
        project.memberIds.some((id) => !members.has(id)) ||
        scenario.assignments.some(
          ({ personId, startAt, endAt }) =>
            members.get(personId)!.capacityMinutes < minutesBetween(startAt, endAt),
        )
      )
        continue;

      await tx.insert(projects).values({ id: project.id, customerId, name: project.name });
      await tx
        .insert(projectMembers)
        .values(
          project.memberIds.map((personId) => ({ customerId, projectId: project.id, personId })),
        );
      await tx.insert(tasks).values(
        scenario.tasks.map(
          ({ id, projectId, title, note, durationMinutes, priority, dueAt, status }) => ({
            id,
            projectId,
            title,
            note,
            durationMinutes,
            priority,
            dueAt,
            status,
            customerId,
          }),
        ),
      );
      await tx.insert(taskDependencies).values(
        scenario.tasks.flatMap((task) =>
          (task.dependsOn ?? []).map((predecessorId) => ({
            customerId,
            projectId: project.id,
            taskId: task.id,
            predecessorId,
          })),
        ),
      );
      await tx.insert(availabilityRules).values(
        scenario.rules.map((rule, offset) => ({
          ...rule,
          customerId,
          id: demoRowId('41000000', (index + 1) * 100 + offset),
        })),
      );
      if (scenario.exceptions.length)
        await tx.insert(availabilityExceptions).values(
          scenario.exceptions.map((exception, offset) => ({
            ...exception,
            customerId,
            id: demoRowId('50000000', (index + 1) * 10 + offset),
          })),
        );
      if (scenario.assignments.length)
        await tx.insert(assignments).values(
          scenario.assignments.map(
            (
              { taskId, personId, startAt, endAt, sharePercent, state, isLocked, isManual, reason },
              offset,
            ) => ({
              taskId,
              personId,
              startAt,
              endAt,
              sharePercent,
              state,
              isLocked,
              isManual,
              reason,
              customerId,
              id: demoRowId('70000000', (index + 1) * 100 + offset),
            }),
          ),
        );
    }
  });
}
