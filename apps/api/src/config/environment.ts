import { Logger, Module } from "@nestjs/common";
import { isIP } from "node:net";
import { z } from "zod";

import { modelName, taskModels, selectedModel } from "../analysis/prompt-registry.js";
import { modelRates } from "../analysis/usage.js";

function jsonSetting<T extends z.ZodType>(schema: T) {
  return z.string().default("{}").transform((value, context) => {
    try { return schema.parse(JSON.parse(value)); }
    catch { context.addIssue({ code: "custom", message: "Invalid JSON setting" }); return z.NEVER; }
  });
}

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
    RATE_LIMIT_BACKEND: z.enum(["memory", "postgres"]).optional(),
    TRUSTED_PROXY_CIDRS: z.string().default("").transform((value) => value.split(",").map((entry) => entry.trim()).filter(Boolean))
      .refine((entries) => entries.every((entry) => {
        const [address, bits, extra] = entry.split("/");
        const protocol = isIP(address);
        return protocol !== 0 && !extra && (bits === undefined || (/^[0-9]+$/.test(bits) && Number(bits) > 0 &&
          Number(bits) <= (protocol === 4 ? 32 : 128)));
      }), "Expected comma-separated ingress CIDRs or addresses"),
    TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(8).default(0),
    MAIL_DRIVER: z.enum(["disabled", "console", "smtp"]).optional(),
    MAIL_OUTBOX_DIR: z.string().trim().min(1).optional(),
    SMTP_HOST: z.string().trim().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
    SMTP_FROM: z.email().optional(),
    UPLOAD_SCAN_REQUIRED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
    CLAMD_HOST: z.string().trim().min(1).optional(),
    CLAMD_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    UPLOAD_SCAN_TIMEOUT_MS: z.coerce.number().int().min(100).max(15_000).default(5000),
    AI_FREE_MONTHLY: z.coerce.number().int().min(0).max(100_000).default(30),
    AI_PREMIUM_MONTHLY: z.coerce.number().int().min(1).max(100_000).default(300),
    BILLING_MODE: z.enum(["disabled", "sandbox", "fake"]).default("disabled"),
    BILLING_OFFERS: jsonSetting(z.partialRecord(z.enum(["stripe", "razorpay"]), z.partialRecord(
      z.enum(["month", "year"]), z.strictObject({
        id: z.string().regex(/^(price|plan)_[A-Za-z0-9_]+$/).max(120),
        currency: z.string().regex(/^[A-Z]{3}$/), amount: z.number().int().positive().max(100_000_000),
        totalCount: z.number().int().min(1).max(120).optional(),
      }),
    ))),
    STRIPE_TEST_SECRET_KEY: z.string().regex(/^(sk|rk)_test_/).optional(),
    STRIPE_WEBHOOK_SECRET: z.string().startsWith("whsec_").optional(),
    RAZORPAY_TEST_KEY_ID: z.string().startsWith("rzp_test_").optional(),
    RAZORPAY_TEST_KEY_SECRET: z.string().min(1).optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().min(1).optional(),
    AI_PROVIDER: z.enum(["disabled", "fake", "gemini"]).default("disabled"),
    ALLOW_FAKE_AI_IN_PRODUCTION: z.enum(["true", "false"]).default("false"),
    AI_TIMEOUT_MS: z.coerce.number().int().min(50).max(120_000).default(90_000),
    GEMINI_API_KEY: z.string().trim().optional(),
    GEMINI_MODEL: modelName.default("gemini-3.5-flash-lite"),
    GEMINI_TASK_MODELS: jsonSetting(taskModels),
    GEMINI_RESUME_FALLBACK_MODEL: modelName.optional(),
    AI_MODEL_RATES_USD: jsonSetting(modelRates),
    JOB_EMBEDDINGS: z.enum(["disabled", "fake", "gemini"]).default("disabled"),
    JOB_EMBEDDING_MODEL: z.string().trim().max(100).regex(/^gemini-embedding-[a-z0-9.-]+$/).default("gemini-embedding-2"),
    JOB_EMBEDDING_TIMEOUT_MS: z.coerce.number().int().min(100).max(30_000).default(10_000),
    API_PORT: z.coerce.number().int().min(1).max(65535),
    DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/, hostname: /.+/ }),
  })
  .refine(({ NODE_ENV, AI_PROVIDER, ALLOW_FAKE_AI_IN_PRODUCTION }) =>
    NODE_ENV !== "production" || AI_PROVIDER !== "fake" || ALLOW_FAKE_AI_IN_PRODUCTION === "true",
    { path: ["AI_PROVIDER"], message: "Fake AI requires explicit production opt-in" })
  .refine(({ NODE_ENV, BILLING_MODE }) => NODE_ENV === "test" || BILLING_MODE !== "fake", {
    path: ["BILLING_MODE"], message: "Fake billing requires NODE_ENV=test",
  })
  .refine(({ BILLING_MODE, BILLING_OFFERS, STRIPE_TEST_SECRET_KEY, STRIPE_WEBHOOK_SECRET,
    RAZORPAY_TEST_KEY_ID, RAZORPAY_TEST_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET }) => BILLING_MODE !== "sandbox" ||
      ((!Object.keys(BILLING_OFFERS.stripe ?? {}).length || Boolean(STRIPE_TEST_SECRET_KEY && STRIPE_WEBHOOK_SECRET)) &&
      (!Object.keys(BILLING_OFFERS.razorpay ?? {}).length || Boolean(RAZORPAY_TEST_KEY_ID && RAZORPAY_TEST_KEY_SECRET && RAZORPAY_WEBHOOK_SECRET))),
    { path: ["BILLING_OFFERS"], message: "Configured offers require matching sandbox credentials and webhook secret" })
  .refine(({ GEMINI_RESUME_FALLBACK_MODEL, GEMINI_MODEL, GEMINI_TASK_MODELS }) =>
    !GEMINI_RESUME_FALLBACK_MODEL || GEMINI_RESUME_FALLBACK_MODEL !== selectedModel("resume analysis", GEMINI_MODEL, GEMINI_TASK_MODELS),
    { path: ["GEMINI_RESUME_FALLBACK_MODEL"], message: "Choose a different fallback model" })
  .refine(
    ({ NODE_ENV, WEB_ORIGIN }) =>
      NODE_ENV !== "production" || WEB_ORIGIN.startsWith("https:"),
    { path: ["WEB_ORIGIN"], message: "Production requires HTTPS" },
  )
  .refine(({ NODE_ENV, RATE_LIMIT_BACKEND }) => NODE_ENV !== "production" || RATE_LIMIT_BACKEND !== "memory",
    { path: ["RATE_LIMIT_BACKEND"], message: "Production requires PostgreSQL rate limits" })
  .refine(({ TRUSTED_PROXY_HOPS, TRUSTED_PROXY_CIDRS }) => !TRUSTED_PROXY_HOPS || TRUSTED_PROXY_CIDRS.length > 0,
    { path: ["TRUSTED_PROXY_CIDRS"], message: "Forwarded IPs require trusted ingress addresses" })
  .refine(({ NODE_ENV, MAIL_DRIVER }) => NODE_ENV !== "production" || MAIL_DRIVER !== "console", {
    path: ["MAIL_DRIVER"], message: "Development outbox unavailable in production",
  })
  .refine(({ MAIL_DRIVER, SMTP_HOST, SMTP_FROM, SMTP_USER, SMTP_PASSWORD }) =>
    MAIL_DRIVER !== "smtp" || Boolean(SMTP_HOST && SMTP_FROM && Boolean(SMTP_USER) === Boolean(SMTP_PASSWORD)), {
    path: ["SMTP_HOST"], message: "Configure SMTP host, sender, and paired credentials",
  });

export const API_ENVIRONMENT = Symbol("API_ENVIRONMENT");
export type Environment = z.infer<typeof environmentSchema>;

export function loadEnvironment(): Environment {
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
  if (result.data.NODE_ENV === "production" && result.data.AI_PROVIDER === "fake") {
    new Logger("Environment").warn("Test AI mode is explicitly enabled in production.");
  }
  return result.data;
}

@Module({
  providers: [
    {
      provide: API_ENVIRONMENT,
      useFactory: loadEnvironment,
    },
  ],
  exports: [API_ENVIRONMENT],
})
export class EnvironmentModule {}
