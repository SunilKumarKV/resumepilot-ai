import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";

export default async function cleanup() {
  const outbox = process.env.E2E_MAIL_OUTBOX;
  if (outbox && dirname(resolve(outbox)) === resolve(tmpdir()) && basename(outbox).startsWith("rp-e2e-mail-")) {
    await rm(outbox, { recursive: true, force: true });
  }
}
