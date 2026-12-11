// @ts-check
import { parentPort, workerData } from "node:worker_threads";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const maxPages = 30;
const maxTextLength = 250_000;

async function extract() {
  const task = getDocument({
    data: new Uint8Array(workerData),
    // Let PDF.js recover text from nonessential font and content errors.
    disableFontFace: true,
    useSystemFonts: false,
    useWasm: false,
    verbosity: 0,
  });
  try {
    const document = await task.promise;
    const { info } = await document.getMetadata();
    if ("EncryptFilterName" in info && info.EncryptFilterName != null) return { error: "encrypted_pdf" };
    if (document.numPages > maxPages) return { error: "pdf_too_complex" };

    const pages = [];
    let textLength = 0;
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const reader = page.streamTextContent().getReader();
      const lines = [];
      let line = "";
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        for (const item of chunk.value.items) {
          if (!("str" in item)) continue;
          textLength += item.str.length + 1;
          if (textLength > maxTextLength) {
            await reader.cancel();
            return { error: "pdf_too_complex" };
          }
          line += item.str.replaceAll("\0", "");
          if (item.hasEOL) {
            lines.push(line.trimEnd());
            line = "";
          }
        }
      }
      if (line) lines.push(line.trimEnd());
      pages.push(lines.join("\n").trim());
      page.cleanup();
    }

    const text = pages.filter(Boolean).join("\n\n");
    return /[\p{L}\p{N}]/u.test(text) ? { text } : { error: "no_resume_text" };
  } catch (error) {
    return { error: error instanceof Error && error.name === "PasswordException" ? "encrypted_pdf" : "invalid_pdf" };
  } finally {
    await task.destroy();
  }
}

parentPort?.postMessage(await extract());
