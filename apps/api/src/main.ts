import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import { API_ENVIRONMENT } from "./config/environment.js";
import type { Environment } from "./config/environment.js";

import { configureApi } from "./openapi/versioning.js";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApi(app);
  app.enableShutdownHooks();
  await app.listen(app.get<Environment>(API_ENVIRONMENT).API_PORT);
}

void bootstrap();
