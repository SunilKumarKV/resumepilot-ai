import { Module } from "@nestjs/common";
import { z } from "zod";

const environmentSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    WEB_ORIGIN: z
      .url({ protocol: /^https?$/ })
      .refine(
        (value) => URL.canParse(value) && new URL(value).origin === value,
        "Expected an HTTP origin",
      )
      .default("http://localhost:3000"),
    AI_PROVIDER: z.enum(["disabled", "fake", "gemini"]).default("disabled"),
    AI_TIMEOUT_MS: z.coerce.number().int().min(50).max(120_000).default(90_000),
    GEMINI_API_KEY: z.string().trim().optional(),
    GEMINI_MODEL: z
      .string()
      .trim()
      .regex(/^gemini-[a-z0-9.-]+$/)
      .default("gemini-3.5-flash-lite"),
    API_PORT: z.coerce.number().int().min(1).max(65535),
    DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/, hostname: /.+/ }),
  })
  .refine(
    ({ NODE_ENV, WEB_ORIGIN }) =>
      NODE_ENV !== "production" || WEB_ORIGIN.startsWith("https:"),
    { path: ["WEB_ORIGIN"], message: "Production requires HTTPS" },
  );

export const API_ENVIRONMENT = Symbol("API_ENVIRONMENT");
export type Environment = z.infer<typeof environmentSchema>;

@Module({
  providers: [
    {
      provide: API_ENVIRONMENT,
      useFactory: (): Environment => {
        const result = environmentSchema.safeParse({
          ...process.env,
          API_PORT: process.env.API_PORT ?? process.env.PORT ?? 4000,
        });
        if (!result.success) {
          const fields = result.error.issues.map((issue) =>
            issue.path.join("."),
          );
          throw new Error(`Invalid API environment: ${fields.join(", ")}`);
        }
        return result.data;
      },
    },
  ],
  exports: [API_ENVIRONMENT],
})
export class EnvironmentModule {}
