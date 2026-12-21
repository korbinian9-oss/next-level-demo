import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { CustomerNotFound, DatabaseUnavailable } from '../application/directory.ts';
import { PlanningError } from '../application/planning-error.ts';

export function translateDatabaseError(error: unknown): never {
  if (error instanceof CustomerNotFound || error instanceof PlanningError) throw error;
  // Drizzle wraps driver errors. Keep application failures distinct from unavailable storage.
  const reason = error instanceof Error && error.cause ? error.cause : error;
  if (reason instanceof Error) {
    const code = 'code' in reason ? String(reason.code) : '';
    if (
      /^(08|28|53|57P0|3D000|57014|ECONN|EPIPE|EHOST|ETIMEDOUT|ENOTFOUND|EAI_AGAIN)/.test(code) ||
      /connection terminated|timeout|connection ended/i.test(reason.message)
    ) {
      throw new DatabaseUnavailable();
    }
  }
  throw error;
}

export function connect(url: string) {
  const pool = new Pool({
    connectionString: url,
    max: 8,
    connectionTimeoutMillis: 2500,
    statement_timeout: 4000,
    query_timeout: 5000,
    idleTimeoutMillis: 10000,
  });
  // pg removes disconnected idle clients. Never forward the underlying driver error.
  pool.on('error', () => process.stderr.write('{"errorCode":"DATABASE_UNAVAILABLE"}\n'));
  return drizzle(pool);
}
