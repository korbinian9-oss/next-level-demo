import { and, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { customers, people } from '../../database/schema.ts';
import { DatabaseUnavailable, type Directory } from '../application/directory.ts';
import { translateDatabaseError } from './postgres.ts';

const username = sql<string>`coalesce(${people.loginName}, 'person-' || ${people.id}::text)`;

export function postgresDirectory(db: NodePgDatabase): Directory {
  return {
    async customers() {
      return db
        .select({ id: customers.id, name: customers.name })
        .from(customers)
        .orderBy(customers.name, customers.id)
        .catch(translateDatabaseError);
    },
    async peopleFor(customerId) {
      // One snapshot distinguishes a missing customer (no rows) from an empty one (null join).
      const rows = await db
        .select({
          person: {
            id: people.id,
            displayName: people.displayName,
            role: people.role,
            externalId: people.externalId,
          },
          username,
        })
        .from(customers)
        .leftJoin(people, eq(people.customerId, customers.id))
        .where(eq(customers.id, customerId))
        .orderBy(people.displayName, people.id)
        .catch(translateDatabaseError);
      if (rows.length === 0) return null;
      return rows.flatMap(({ person, username }) => (person ? [{ ...person, username }] : []));
    },
    async user(customerId, identity) {
      if ('username' in identity && identity.username === 'leser') {
        const [customer] = await db
          .select({ id: customers.id, name: customers.name })
          .from(customers)
          .where(eq(customers.id, customerId))
          .catch(translateDatabaseError);
        if (!customer) return null;
        // The synthetic reader has no schedulable team record.
        return {
          id: customer.id,
          customer,
          displayName: 'Alex Weber',
          role: 'reader',
          username: 'leser',
          externalId: 'demo-reader-' + customer.id,
        };
      }
      const [person] = await db
        .select({
          id: people.id,
          displayName: people.displayName,
          role: people.role,
          customer: { id: customers.id, name: customers.name },
          username,
          externalId: people.externalId,
        })
        .from(people)
        .innerJoin(customers, eq(customers.id, people.customerId))
        .where(
          and(
            eq(people.customerId, customerId),
            'personId' in identity
              ? eq(people.id, identity.personId)
              : eq(username, identity.username),
          ),
        )
        .catch(translateDatabaseError);
      return person ?? null;
    },
    async checkReady() {
      await db
        .execute(
          sql`select c.name, p.display_name, p.role, p.external_id, p.login_name from customers c
        left join people p on p.customer_id = c.id
        left join planning_state s on s.customer_id = c.id
        left join tasks t on t.customer_id = c.id
        left join availability_rules r on r.customer_id = c.id
        left join availability_exceptions e on e.customer_id = c.id
        left join task_assignments a on a.customer_id = c.id
        left join unplanned_tasks u on u.customer_id = c.id limit 0`,
        )
        .catch(() => {
          throw new DatabaseUnavailable();
        });
    },
  };
}
