import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { z } from 'zod';

if (existsSync('.env')) loadEnvFile();

export class ConfigurationError extends Error {}

export function readPort(value = process.env.PORT ?? '3001') {
  const port = z.coerce.number().int().min(1).max(65535).safeParse(value);
  if (!port.success) throw new ConfigurationError('PORT muss zwischen 1 und 65535 liegen.');
  return port.data;
}

export function readHost(env = process.env) {
  const host = env.HOST ?? '127.0.0.1';
  if (host !== '127.0.0.1' && !(host === '0.0.0.0' && env.NEXT_LEVEL_DOCKER === '1'))
    throw new ConfigurationError(
      'HOST muss lokal 127.0.0.1 sein; 0.0.0.0 ist nur im Docker-Modus erlaubt.',
    );
  return host;
}

function readUrl(key: string, value: string | undefined, docker = false) {
  const url = value && URL.parse(value);
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]', ...(docker ? ['db'] : [])].includes(url.hostname) ||
    !url.username ||
    !/^\/[a-zA-Z0-9_-]{1,63}$/.test(url.pathname) ||
    url.search ||
    url.hash
  ) {
    throw new ConfigurationError(`${key} fehlt oder ist ungültig. Bitte lokale .env prüfen.`);
  }
  return url;
}

export function databaseUrl(target: 'demo' | 'test', env = process.env) {
  const demo = readUrl('DATABASE_URL', env.DATABASE_URL, env.NEXT_LEVEL_DOCKER === '1');
  if (target === 'demo') return demo.href;

  const test = readUrl('TEST_DATABASE_URL', env.TEST_DATABASE_URL);
  // A different user, port or host alias cannot prove this is a different database.
  if (test.pathname === demo.pathname) {
    throw new ConfigurationError('Anwendung und Tests benötigen verschiedene Datenbanknamen.');
  }
  return test.href;
}
