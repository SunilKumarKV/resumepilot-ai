import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import nodemailer from "nodemailer";
import type { Environment } from "../config/environment.js";

export const ACCOUNT_MAIL = Symbol("ACCOUNT_MAIL");
export type AccountMessage = { to: string; subject: string; text: string };
export interface AccountMail {
  send(message: AccountMessage): Promise<void>;
}

export function createAccountMail(env: Environment): AccountMail {
  const driver = env.MAIL_DRIVER ?? (env.NODE_ENV === "development" ? "console" : "disabled");
  if (driver === "smtp") {
    const transport = nodemailer.createTransport({
      host: env.SMTP_HOST, port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465, requireTLS: env.SMTP_PORT !== 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    });
    return { async send(message) { await transport.sendMail({ from: env.SMTP_FROM, ...message }); } };
  }
  if (driver === "disabled" || driver === "off") return { async send() {} };

  // Log delivery metadata only. The actual message goes into a private local
  // mailbox, since printing a working recovery URL would expose a credential.
  let outbox: Promise<string> | undefined;
  return {
    async send(message) {
      outbox ??= env.MAIL_OUTBOX_DIR
        ? mkdir(env.MAIL_OUTBOX_DIR, { mode: 0o700, recursive: true }).then(() => env.MAIL_OUTBOX_DIR!)
        : mkdtemp(join(tmpdir(), "resumepilot-mail-"));
      const path = join(await outbox, `${randomUUID()}.json`);
      await writeFile(path, JSON.stringify(message), { mode: 0o600, flag: "wx" });
      console.info("Account email available in local outbox:", path);
    },
  };
}
