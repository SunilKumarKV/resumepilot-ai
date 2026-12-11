import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

export const displayName = z.string().trim().min(1, "Enter a display name.")
  .max(80, "Use at most 80 characters.");

export const email = z.string().trim().toLowerCase().max(254, "Use at most 254 characters.")
  .pipe(z.email("Enter a valid email address."));
const password = z.string().min(1, "Enter your password.")
  .max(128, "Use at most 128 characters.");

export const loginSchema = z.strictObject({ email, password });
export const registerSchema = loginSchema.extend({
  password: password.min(12, "Use at least 12 characters."),
  displayName,
});

export function validate<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;

  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && !Object.hasOwn(fields, field)) {
      fields[field] = issue.code === "invalid_type" ? "Enter a valid value." : issue.message;
    }
  }
  throw new BadRequestException({ message: "Check the form and try again.", fields });
}
