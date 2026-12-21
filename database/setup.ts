import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { seed } from './seed.ts';

export async function setup(db: NodePgDatabase, step: 'setup' | 'migrate' | 'seed' = 'setup') {
  if (step !== 'seed') await migrate(db, { migrationsFolder: 'database/migrations' });
  if (step !== 'migrate') await seed(db);
}
