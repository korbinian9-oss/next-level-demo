import { connect } from '../backend/adapters/postgres.ts';
import { ConfigurationError, databaseUrl } from '../backend/config.ts';
import { setup } from '../database/setup.ts';

const step = process.argv[2];
if (step !== 'setup' && step !== 'migrate' && step !== 'seed') {
  throw new ConfigurationError('Erwartet wird setup, migrate oder seed.');
}

try {
  const db = connect(databaseUrl('demo'));
  try {
    await setup(db, step);
  } finally {
    await db.$client.end();
  }
} catch (error) {
  console.error(
    error instanceof ConfigurationError
      ? error.message
      : 'Datenbank konnte nicht eingerichtet werden. Bitte PostgreSQL, DATABASE_URL, Rechte und Migrationen prüfen.',
  );
  process.exitCode = 1;
}
