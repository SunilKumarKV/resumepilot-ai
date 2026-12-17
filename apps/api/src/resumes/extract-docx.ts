import { UnprocessableEntityException } from "@nestjs/common";
import { Worker } from "node:worker_threads";

const messages = {
  invalid_docx: "This DOCX is invalid or damaged. Open the original document, save a fresh .docx copy, and try again.",
  unsupported_docx: "This Word document is unsupported. Save a standard, unencrypted .docx without macros and try again.",
  docx_no_text: "No usable text was found in this DOCX. Use the original document with editable text instead of images.",
  docx_too_complex: "This DOCX exceeds the extraction limits. Remove embedded media or split the document, then try again.",
};
type Result = { text: string } | { error: keyof typeof messages };

export async function extractDocx(file: Buffer): Promise<string> {
  const signature = file.length >= 4 ? file.readUInt32LE() : 0;
  if (signature !== 0x04034b50) {
    const code = signature === 0xe011cfd0 ? "unsupported_docx" : "invalid_docx";
    throw new UnprocessableEntityException({ code, message: messages[code] });
  }
  const bytes = new ArrayBuffer(file.byteLength);
  new Uint8Array(bytes).set(file);
  const worker = new Worker(new URL("./docx.worker.mjs", import.meta.url), {
    workerData: bytes, transferList: [bytes], execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32 },
    stdout: true, stderr: true,
  });
  worker.stdout.resume();
  worker.stderr.resume();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await new Promise<Result>((resolve) => {
      worker.once("message", resolve);
      worker.once("error", () => resolve({ error: "docx_too_complex" }));
      worker.once("exit", () => resolve({ error: "invalid_docx" }));
      timeout = setTimeout(() => resolve({ error: "docx_too_complex" }), 20_000);
    });
    if ("error" in result) throw new UnprocessableEntityException({ code: result.error, message: messages[result.error] });
    return result.text;
  } finally {
    clearTimeout(timeout);
    await worker.terminate();
  }
}
