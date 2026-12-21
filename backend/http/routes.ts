import { visiblePlan } from '../domain/visibility.ts';
import type { PlanningStore } from '../application/planning.ts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from '@fastify/type-provider-zod';
import { z } from 'zod';
import { customerList, peopleList } from '../../shared/directory.ts';
import { listPeople, type Directory } from '../application/directory.ts';
import type { Sessions } from '../application/session.ts';
import { customerSession } from './session.ts';
import { errorSchema } from './errors.ts';

const failures = { 500: errorSchema(500), 503: errorSchema(503) };

export function registerRoutes(
  server: FastifyInstance,
  directory: Directory,
  sessions: Sessions,
  store?: PlanningStore,
) {
  const app = server.withTypeProvider<ZodTypeProvider>();
  app.get(
    '/api/v1/customers',
    {
      schema: { response: { 200: customerList, 403: errorSchema(403), ...failures } },
    },
    () => directory.customers(),
  );

  app.get(
    '/api/v1/customers/:customerId/people',
    {
      schema: {
        params: z.object({ customerId: z.uuid() }),
        response: {
          200: peopleList,
          400: errorSchema(400),
          401: errorSchema(401),
          403: errorSchema(403),
          404: errorSchema(404),
          ...failures,
        },
      },
    },
    async (request, reply) => {
      const { customerId } = request.params;
      const user = await customerSession(sessions, request, reply, customerId);
      if (!user) return reply;
      if (user.role === 'team_member' && store) {
        return visiblePlan(await store.read(user.customer.id), user).people.map(
          ({ id, displayName, role }) => ({ id, displayName, role }),
        );
      }
      const people = await listPeople(directory, user.customer.id);
      if (user.role === 'project_manager') return people;
      return people
        .filter((p) => user.role !== 'team_member' || p.id === user.id)
        .map(({ id, displayName, role }) => ({ id, displayName, role }));
    },
  );

  app.get(
    '/health/ready',
    {
      schema: { response: { 200: z.object({ ready: z.literal(true) }), ...failures } },
    },
    async () => {
      await directory.checkReady();
      return { ready: true as const };
    },
  );

  const document = z.looseObject({ openapi: z.string(), paths: z.record(z.string(), z.unknown()) });
  app.get(
    '/api/v1/openapi.json',
    {
      schema: { response: { 200: document, 403: errorSchema(403), 500: errorSchema(500) } },
    },
    async () => document.parse(app.swagger()),
  );
}
