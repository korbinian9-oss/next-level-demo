import { randomUUID } from 'node:crypto';
import swagger from '@fastify/swagger';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from '@fastify/type-provider-zod';
import Fastify, { LogController } from 'fastify';
import type { DestinationStream } from 'pino';
import type { PlanningStore } from './application/planning.ts';
import { registerPlanningRoutes } from './http/planning.ts';
import type { Directory } from './application/directory.ts';
import { fail, installHandlers } from './http/errors.ts';
import { sessions } from './application/session.ts';
import { registerSessionRoutes } from './http/session.ts';
import { registerRoutes } from './http/routes.ts';

export async function buildApp(
  directory: Directory,
  output: DestinationStream = process.stdout,
  planningStore?: PlanningStore,
) {
  const app = Fastify({
    logger: false,
    logController: new LogController({ disableRequestLogging: true }),
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    exposeHeadRoutes: false,
    frameworkErrors: (_error, request, reply) => fail(request, reply, 400),
    requestTimeout: 10000,
    connectionTimeout: 15000,
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  installHandlers(app, output);
  app.addHook('onResponse', async () => {
    // A response still in progress when close() starts can leave a newly idle socket.
    if (!app.server.listening) app.server.closeIdleConnections();
  });
  await app.register(swagger, {
    openapi: { openapi: '3.1.0', info: { title: 'Next-Level', version: '1.2.0' } },
    transform: jsonSchemaTransform,
  });
  const demoSessions = sessions(directory);
  registerSessionRoutes(app, demoSessions);
  registerRoutes(app, directory, demoSessions, planningStore);
  if (planningStore) registerPlanningRoutes(app, planningStore, demoSessions);
  return app;
}
