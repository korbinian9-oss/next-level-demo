import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { pino, type DestinationStream } from 'pino';
import { z } from 'zod';
import { PlanningError } from '../application/planning-error.ts';
import { CustomerNotFound, DatabaseUnavailable } from '../application/directory.ts';

const errors = {
  400: { code: 'VALIDATION_ERROR', message: 'Die Anfrage ist ungültig.' },
  401: { code: 'UNAUTHORIZED', message: 'Anmeldung erforderlich oder Zugangsdaten ungültig.' },
  403: { code: 'FORBIDDEN', message: 'Der Zugriff ist für dieses Profil nicht erlaubt.' },
  409: {
    code: 'CONFLICT',
    message: 'Der Plan wurde geändert oder die Aktion ist nicht möglich. Bitte neu laden.',
  },
  404: { code: 'NOT_FOUND', message: 'Der Eintrag wurde nicht gefunden.' },
  500: { code: 'INTERNAL_ERROR', message: 'Ein interner Fehler ist aufgetreten.' },
  503: { code: 'DATABASE_UNAVAILABLE', message: 'Die Datenbank ist nicht erreichbar.' },
} as const;
type Status = keyof typeof errors;

export function errorSchema(status: Status) {
  return z.object({
    error: z.object({
      code: z.literal(errors[status].code),
      message: z.string(),
      requestId: z.uuid(),
    }),
  });
}

export function fail(
  request: FastifyRequest,
  reply: FastifyReply,
  status: Status,
  message: string = errors[status].message,
) {
  return reply
    .code(status)
    .send({ error: { code: errors[status].code, message, requestId: request.id } });
}

export function installHandlers(app: FastifyInstance, output: DestinationStream) {
  const logger = pino(
    {
      base: null,
      timestamp: false,
      hooks: {
        streamWrite(line) {
          const { requestId, method, route, status, durationMs, errorCode } = JSON.parse(line);
          return JSON.stringify({ requestId, method, route, status, durationMs, errorCode }) + '\n';
        },
      },
    },
    output,
  );
  app.setNotFoundHandler((request, reply) => fail(request, reply, 404));
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof PlanningError)
      return fail(request, reply, error.status, error.publicMessage);
    if (error instanceof CustomerNotFound) return fail(request, reply, 404);
    if (error instanceof DatabaseUnavailable) return fail(request, reply, 503);
    if (error instanceof Error) {
      if ('validation' in error) return fail(request, reply, 400);
      if ('statusCode' in error && [400, 413, 415].includes(Number(error.statusCode)))
        return fail(request, reply, 400);
    }
    return fail(request, reply, 500);
  });
  app.addHook('onResponse', async (request, reply) => {
    logger.info({
      requestId: request.id,
      method: request.method,
      route: request.routeOptions.url ?? 'unmatched',
      status: reply.statusCode,
      durationMs: Math.round(reply.elapsedTime),
      errorCode: errors[reply.statusCode as Status]?.code,
    });
  });
}
