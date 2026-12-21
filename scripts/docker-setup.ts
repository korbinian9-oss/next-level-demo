import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { connect } from '../backend/adapters/postgres.ts';
import { ConfigurationError, databaseUrl } from '../backend/config.ts';
import { demoScenarios } from '../database/scenarios.ts';
import { setup } from '../database/setup.ts';

// Docker demo maintenance only: never recreate tasks or move saved appointments.
export async function refreshDemoDeadlines(db: NodePgDatabase, now = new Date()) {
  await db.transaction(async (tx) => {
    for (const scenario of demoScenarios(now)) {
      await tx.execute(sql`select id from customers where id = ${scenario.customerId} for update`);
      let changed = false;
      for (const task of scenario.tasks) {
        const result = await tx.execute(sql`
          update tasks t set due_at = ${task.dueAt}::timestamp
          where t.customer_id = ${scenario.customerId} and t.id = ${task.id}
            and t.project_id = ${scenario.project.id} and t.status = 'open'
            and t.due_at is distinct from ${task.dueAt}::timestamp
            and not exists (
              select 1 from task_assignments a
              where a.customer_id = t.customer_id and a.task_id = t.id
            )
          returning t.id
        `);
        changed ||= result.rows.length > 0;
      }
      if (changed)
        await tx.execute(sql`
          update planning_state set revision = revision + 1
          where customer_id = ${scenario.customerId}
        `);
    }
  });
}

if (import.meta.main) {
  try {
    if (process.env.NEXT_LEVEL_DOCKER !== '1')
      throw new ConfigurationError('Dieser Startschritt ist ausschließlich für die Docker-Demo.');
    const db = connect(databaseUrl('demo'));
    try {
      await setup(db);
      await refreshDemoDeadlines(db);
    } finally {
      await db.$client.end();
    }
  } catch (error) {
    console.error(
      error instanceof ConfigurationError
        ? error.message
        : 'Docker-Demo konnte nicht eingerichtet werden. Bitte Datenbank und Migrationen prüfen.',
    );
    process.exitCode = 1;
  }
}
