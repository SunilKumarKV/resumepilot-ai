import { parentPort, workerData } from "node:worker_threads";
import { crc32 } from "node:zlib";
import JSZip from "jszip";
import mammoth from "mammoth";
import { SaxesParser } from "saxes";
import yauzl from "yauzl";

const maxEntries = 256;
const maxEntryBytes = 8 * 1024 * 1024;
const maxExpandedBytes = 24 * 1024 * 1024;
const maxTextLength = 250_000;
const documentPath = "word/document.xml";
const contentTypes = "[Content_Types].xml";
const relationships = "_rels/.rels";
const requiredParts = new Set([documentPath, contentTypes, relationships]);
const wordNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const packageNamespace = "http://schemas.openxmlformats.org/package/2006/";
const documentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
const officeRelationship = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument";

function inspectXml(path, bytes) {
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
    : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  const parser = new SaxesParser({ xmlns: true });
  const attr = (tag, key) => tag.attributes[key]?.value;
  let depth = 0;
  let valid = false;
  parser.on("doctype", () => { throw new Error("Unsupported XML declaration"); });
  parser.on("opentag", (tag) => {
    depth++;
    if (depth === 1) {
      const [name, namespace] = path === documentPath ? ["document", wordNamespace]
        : path === contentTypes ? ["Types", `${packageNamespace}content-types`]
          : ["Relationships", `${packageNamespace}relationships`];
      if (tag.local !== name || tag.uri !== namespace) throw new Error("Unexpected DOCX part");
    }
    if (depth !== 2) return;
    if (path === documentPath) valid ||= tag.local === "body" && tag.uri === wordNamespace;
    if (path === contentTypes) valid ||= tag.local === "Override" && tag.uri === `${packageNamespace}content-types`
      && attr(tag, "PartName") === `/${documentPath}` && attr(tag, "ContentType") === documentType;
    if (path === relationships && tag.local === "Relationship" && tag.uri === `${packageNamespace}relationships`
        && attr(tag, "Type") === officeRelationship) {
      if (valid || attr(tag, "TargetMode") === "External" || attr(tag, "Target")?.replace(/^\//u, "") !== documentPath) {
        throw new Error("Unsupported document relationship");
      }
      valid = true;
    }
  });
  parser.on("closetag", () => { depth--; });
  parser.write(new TextDecoder(utf16, { fatal: true }).decode(bytes)).close();
  return valid;
}

async function assessPackage(buffer) {
  const zip = await yauzl.fromBufferPromise(buffer, { strictFileNames: true, validateEntrySizes: true });
  const seen = new Set();
  const verified = new Set();
  const verifiedZip = new JSZip();
  let expandedBytes = 0;
  try {
    if (zip.entryCount > maxEntries) return "docx_too_complex";
    for await (const entry of zip.eachEntry()) {
      const path = entry.fileName;
      if (seen.has(path) || path.replace(/\/$/u, "").split("/").some((part) => !part || part === "." || part === "..")) return "invalid_docx";
      seen.add(path);
      if (entry.isEncrypted() || /(?:^|\/)vbaProject\.bin$/iu.test(path)) return "unsupported_docx";
      expandedBytes += entry.uncompressedSize;
      if (expandedBytes > maxExpandedBytes || entry.uncompressedSize > maxEntryBytes) return "docx_too_complex";
      if (path.endsWith("/") && entry.uncompressedSize === 0) continue;

      const stream = await zip.openReadStreamPromise(entry);
      const include = /\.(?:xml|rels)$/iu.test(path);
      const parts = [];
      let checksum = 0;
      for await (const chunk of stream) {
        checksum = crc32(chunk, checksum);
        if (include) parts.push(chunk);
      }
      if (checksum !== entry.crc32) return "invalid_docx";
      if (include) {
        const bytes = Buffer.concat(parts);
        if (requiredParts.has(path) && inspectXml(path, bytes)) verified.add(path);
        verifiedZip.file(path, bytes, { createFolders: false });
      }
    }
    if (verified.size !== requiredParts.size) return "unsupported_docx";
    // Give the DOCX parser only verified XML parts, avoiding a second interpretation of the uploaded ZIP.
    return verifiedZip.generateAsync({ type: "nodebuffer", compression: "STORE" });
  } finally {
    zip.close();
  }
}

const buffer = Buffer.from(workerData);
try {
  const verified = await assessPackage(buffer);
  if (typeof verified === "string") {
    parentPort.postMessage({ error: verified });
  } else {
    // Buffer input has no filesystem base path. Raw extraction uses Mammoth's default
    // disabled external access and never renders HTML, images, or hyperlinks.
    const { value } = await mammoth.extractRawText({ buffer: verified });
    const text = value.replace(/\r\n?/gu, "\n").trim();
    if (text.length > maxTextLength) parentPort.postMessage({ error: "docx_too_complex" });
    else if (!/[\p{L}\p{N}]/u.test(text)) parentPort.postMessage({ error: "docx_no_text" });
    else parentPort.postMessage({ text });
  }
} catch {
  parentPort.postMessage({ error: "invalid_docx" });
} finally {
  buffer.fill(0);
}
