import { UnprocessableEntityException } from "@nestjs/common";
import { Worker } from "node:worker_threads";

const pdfErrors = {
  invalid_pdf:
    "This file could not be read as a PDF. Export the original document as a PDF and try again.",
  encrypted_pdf:
    "This PDF is encrypted. Upload a copy without password protection.",
  no_resume_text:
    "No usable text was found. Upload a text-based PDF or open the original document, choose File → Export or Save As PDF, and check that the exported text is selectable.",
  pdf_too_complex:
    "This PDF exceeds the extraction limits. Export a simpler PDF with at most 30 pages and try again.",
} as const;
type PdfError = keyof typeof pdfErrors;
type Extraction = { text: string } | { error: PdfError };

function extractionError(code: PdfError) {
  return new UnprocessableEntityException({ code, message: pdfErrors[code] });
}

export async function extractPdf(file: Buffer): Promise<string> {
  if (!/^%PDF-\d\.\d[\r\n]/.test(file.toString("ascii", 0, 9))) {
    throw extractionError("invalid_pdf");
  }

  const bytes = new ArrayBuffer(file.byteLength);
  new Uint8Array(bytes).set(file);
  file.fill(0);

  const worker = new Worker(new URL("./pdf.worker.mjs", import.meta.url), {
    workerData: bytes,
    execArgv: [],
    transferList: [bytes],
    resourceLimits: {
      maxOldGenerationSizeMb: 256,
      maxYoungGenerationSizeMb: 32,
    },
    stdout: true,
    stderr: true,
  });
  // PDF.js diagnostics can include document data.
  worker.stdout.resume();
  worker.stderr.resume();

  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await new Promise<Extraction>((resolve) => {
      worker.once("message", resolve);
      worker.once("error", () => resolve({ error: "pdf_too_complex" }));
      worker.once("exit", () => resolve({ error: "invalid_pdf" }));
      timeout = setTimeout(() => resolve({ error: "pdf_too_complex" }), 20_000);
    });
    if ("error" in result) throw extractionError(result.error);
    return result.text;
  } finally {
    clearTimeout(timeout);
    await worker.terminate();
  }
}
