import type { IncomingMessage, ServerResponse } from "node:http";
import { RequestMetrics } from "./admin/request-metrics.js";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { API_ENVIRONMENT } from "./config/environment.js";
import type { Environment } from "./config/environment.js";

import { configureSecurity } from "./config/security.js";
import { configureApi } from "./openapi/versioning.js";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  configureApi(app);
  const env = app.get<Environment>(API_ENVIRONMENT);
  configureSecurity(app, env);
  const metrics = app.get(RequestMetrics);
  app.use((_request: IncomingMessage, response: ServerResponse, next: () => void) => {
    metrics.observe(response);
    next();
  });
  app.enableShutdownHooks();
  await app.listen(env.API_PORT);
}

void bootstrap();
