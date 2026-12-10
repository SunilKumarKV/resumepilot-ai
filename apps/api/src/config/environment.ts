import { Module } from "@nestjs/common";
import { z } from "zod";

const environmentSchema = z.object({
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/, hostname: /.+/ }),
});

export const API_ENVIRONMENT = Symbol("API_ENVIRONMENT");
export type Environment = z.infer<typeof environmentSchema>;

@Module({
  providers: [{
    provide: API_ENVIRONMENT,
    useFactory: (): Environment => {
      const result = environmentSchema.safeParse(process.env);
      if (!result.success) {
        const fields = result.error.issues.map((issue) => issue.path.join("."));
        throw new Error(`Invalid API environment: ${fields.join(", ")}`);
      }
      return result.data;
    },
  }],
  exports: [API_ENVIRONMENT],
})
export class EnvironmentModule {}
