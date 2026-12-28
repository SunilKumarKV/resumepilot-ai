import type { INestApplication } from "@nestjs/common";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Environment } from "./environment.js";

export function configureSecurity(app: INestApplication, env: Pick<Environment, "NODE_ENV" | "WEB_ORIGIN">) {
  app.use((_request: IncomingMessage, response: ServerResponse, next: () => void) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
    if (env.NODE_ENV === "production") {
      response.setHeader("Strict-Transport-Security", "max-age=15552000");
    }
    next();
  });
  app.enableCors({
    origin: (origin: string | undefined, callback: (error: Error | null, allowed: boolean) => void) => callback(null, origin === env.WEB_ORIGIN),
    credentials: true,
  });
}
