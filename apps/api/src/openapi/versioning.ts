import { VERSION_NEUTRAL, VersioningType, type INestApplication } from "@nestjs/common";

export const apiVersion = "1";

export function configureApi(app: INestApplication) {
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: [VERSION_NEUTRAL, apiVersion] });
}
