import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { ZodTypeProvider } from '@fastify/type-provider-zod';
import { login, sessionUser } from '../../shared/session.ts';
import { sessionLifetimeSeconds, type Sessions } from '../application/session.ts';
import { errorSchema, fail } from './errors.ts';

const cookieName = 'next_level_session';
const sessionPath = '/api/v1/session';

function token(request: FastifyRequest) {
  const match = request.headers.cookie?.match(/(?:^|;\s*)next_level_session=([\w-]{43})(?=;|$)/);
  return match?.[1];
}

function setCookie(reply: FastifyReply, value: string, lifetime: number) {
  reply.header(
    'Set-Cookie',
    `${cookieName}=${value}; Path=/api/v1; HttpOnly; SameSite=Strict; Max-Age=${lifetime}`,
  );
}

export async function customerSession(
  sessions: Sessions,
  request: FastifyRequest,
  reply: FastifyReply,
  customerId: string,
) {
  const user = await sessions.read(token(request));
  if (!user) fail(request, reply, 401);
  else if (request.headers['x-active-user'] && request.headers['x-active-user'] !== user.id)
    fail(request, reply, 401);
  else if (user.customer.id !== customerId.toLowerCase()) fail(request, reply, 403);
  else return user;
}

export function registerSessionRoutes(server: FastifyInstance, sessions: Sessions) {
  const app = server.withTypeProvider<ZodTypeProvider>();
  // The local demo uses a single loopback origin. Browsers and CLI callers share the same API.
  app.addHook('onRequest', async (request, reply) => {
    const { host, origin, 'sec-fetch-site': site } = request.headers;
    if (!request.routeOptions.url?.startsWith('/api/') && !request.url.startsWith('/api/')) return;
    reply.header('Cache-Control', 'no-store');
    if (
      !host ||
      !/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(host) ||
      (origin !== undefined && origin !== `${request.protocol}://${host}`) ||
      (site !== undefined && site !== 'same-origin' && site !== 'none')
    ) {
      return fail(request, reply, 403);
    }
  });

  const response = {
    200: sessionUser,
    401: errorSchema(401),
    403: errorSchema(403),
    500: errorSchema(500),
    503: errorSchema(503),
  };
  app.post(
    sessionPath,
    { schema: { body: login, response: { ...response, 400: errorSchema(400) } } },
    async (request, reply) => {
      const session = await sessions.signIn(request.body, token(request));
      if (!session) return fail(request, reply, 401);
      setCookie(reply, session.token, sessionLifetimeSeconds);
      return session.user;
    },
  );
  app.get(sessionPath, { schema: { response } }, async (request, reply) => {
    const user = await sessions.read(token(request));
    if (user) return user;
    return fail(request, reply, 401);
  });
  server.delete(
    sessionPath,
    { schema: { response: { 204: z.null(), 401: errorSchema(401), 403: errorSchema(403) } } },
    async (request, reply) => {
      const expected = request.headers['x-active-user'];
      const current = token(request);
      if (expected && (await sessions.read(current))?.id !== expected)
        return fail(request, reply, 401);
      sessions.revoke(current);
      setCookie(reply, '', 0);
      return reply.code(204).send();
    },
  );
}
