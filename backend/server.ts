import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { DestinationStream } from 'pino';
import { buildApp } from './app.ts';
import { postgresPlanningStore } from './adapters/planning.ts';
import { postgresDirectory } from './adapters/directory.ts';
import { connect } from './adapters/postgres.ts';
import { ConfigurationError, databaseUrl, readHost, readPort } from './config.ts';

export async function start(url: string, port: number, output: DestinationStream = process.stdout) {
  if (!existsSync('dist/index.html')) {
    throw new ConfigurationError('Die Oberfläche fehlt. Bitte zuerst npm run build ausführen.');
  }

  const db = connect(url);
  try {
    const directory = postgresDirectory(db);
    await directory.checkReady();
    const app = await buildApp(directory, output, postgresPlanningStore(db));
    await app.register(fastifyStatic, { root: resolve('dist') });
    app.addHook('onClose', async () => {
      await db.$client.end();
    });
    await app.listen({ host: readHost(), port });
    return app;
  } catch (error) {
    await db.$client.end();
    throw error;
  }
}

if (import.meta.main) {
  try {
    const app = await start(databaseUrl('demo'), readPort());
    const stop = async () => {
      await app.close();
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch (error) {
    console.error(
      error instanceof ConfigurationError
        ? error.message
        : 'Start fehlgeschlagen. Bitte PostgreSQL, DATABASE_URL, Migrationen und freien Port prüfen.',
    );
    process.exitCode = 1;
  }
}
