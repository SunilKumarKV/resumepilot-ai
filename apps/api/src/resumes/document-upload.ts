import { applyDecorators, BadRequestException, PayloadTooLargeException, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { UploadScan } from "./document-scanner.js";
import { extractDocx } from "./extract-docx.js";
import { extractPdf } from "./extract-pdf.js";
import { UploadLimitInterceptor } from "./upload-limit.interceptor.js";

export const maxFileSize = 5 * 1024 * 1024;
export type UploadedDocument = { buffer: Buffer; originalname: string; size: number };

export function DocumentUpload() {
  return applyDecorators(UseInterceptors(
    UploadLimitInterceptor,
    FileInterceptor("file", {
      defParamCharset: "utf8",
      limits: { fileSize: maxFileSize + 1, files: 1, fields: 0, parts: 2 },
    }),
  ));
}

export async function extractUploadedDocument(scan: UploadScan, file?: UploadedDocument) {
  if (!file) throw new BadRequestException("Choose one PDF or DOCX to upload in the file field.");
  try {
    if (file.size > maxFileSize) throw new PayloadTooLargeException();
    const format = /\.(pdf|docx)$/iu.exec(file.originalname)?.[1].toLowerCase();
    if (format !== "pdf" && format !== "docx") {
      throw new BadRequestException({ code: "unsupported_resume_format", message: "Choose a .pdf or .docx file. Convert older .doc files to .docx first." });
    }
    await scan.check(file.buffer);
    const extractedText = await (format === "docx" ? extractDocx(file.buffer) : extractPdf(file.buffer));
    return { format, extractedText, originalName: file.originalname, size: file.size } as const;
  } finally {
    file.buffer.fill(0);
  }
}
