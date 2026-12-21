import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from '@fastify/type-provider-zod';
import { z } from 'zod';
import { visiblePlan } from '../domain/visibility.ts';
import { mutation, plan } from '../../shared/planning.ts';
import { planningService, type PlanningStore } from '../application/planning.ts';
import type { Sessions } from '../application/session.ts';
import { errorSchema, fail } from './errors.ts';
import { customerSession } from './session.ts';

export function registerPlanningRoutes(
  server: FastifyInstance,
  store: PlanningStore,
  sessions: Sessions,
) {
  const app = server.withTypeProvider<ZodTypeProvider>();
  const service = planningService(store);
  const params = z.object({ customerId: z.uuid() });
  const response = {
    200: plan,
    400: errorSchema(400),
    401: errorSchema(401),
    403: errorSchema(403),
    404: errorSchema(404),
    409: errorSchema(409),
    500: errorSchema(500),
    503: errorSchema(503),
  };
  app.get(
    '/api/v1/customers/:customerId/plan',
    { schema: { params, response } },
    async (request, reply) => {
      const { customerId } = request.params;
      const user = await customerSession(sessions, request, reply, customerId);
      if (!user) return reply;
      return visiblePlan(await service.read(user.customer.id), user);
    },
  );
  app.post(
    '/api/v1/customers/:customerId/plan',
    { schema: { params, body: mutation, response } },
    async (request, reply) => {
      const { customerId } = request.params;
      const user = await customerSession(sessions, request, reply, customerId);
      if (!user) return reply;
      const { role, id: actorId } = user;
      if (
        role === 'reader' ||
        request.body.role !== role ||
        request.body.actorId?.toLowerCase() !== actorId
      )
        return fail(request, reply, 403);

      return visiblePlan(
        await service.mutate(user.customer.id, { ...request.body, role, actorId }),
        user,
      );
    },
  );
}
