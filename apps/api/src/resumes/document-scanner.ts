import { Inject, Injectable, Module, ServiceUnavailableException, UnprocessableEntityException } from "@nestjs/common";
import { createConnection } from "node:net";
import { API_ENVIRONMENT, EnvironmentModule, type Environment } from "../config/environment.js";

export const DOCUMENT_SCANNER = Symbol("DOCUMENT_SCANNER");
export interface DocumentScanner {
  scan(buffer: Buffer): Promise<"clean" | "infected">;
}

export function clamScanner(host: string, port: number, timeoutMs: number): DocumentScanner {
  return {
    scan(buffer) {
      return new Promise((resolve, reject) => {
        const socket = createConnection({ host, port });
        const fail = () => reject(new Error("Document scanner unavailable"));
        let reply = "";
        const timeout = setTimeout(() => { fail(); socket.destroy(); }, timeoutMs);
        socket.once("error", fail);
        socket.once("close", () => { clearTimeout(timeout); fail(); });
        socket.once("connect", () => {
          socket.write("zINSTREAM\0");
          for (let offset = 0; offset < buffer.length; offset += 65_536) {
            const chunk = buffer.subarray(offset, offset + 65_536);
            const length = Buffer.alloc(4);
            length.writeUInt32BE(chunk.length);
            socket.write(length);
            socket.write(chunk);
          }
          socket.write(Buffer.alloc(4));
        });
        socket.on("data", (chunk: Buffer) => {
          if (reply.length + chunk.length > 1024) {
            fail();
            socket.destroy();
            return;
          }
          reply += chunk.toString("utf8");
          if (!reply.endsWith("\0")) return;
          if (reply === "stream: OK\0") resolve("clean");
          else if (/^stream: [^\r\n\0]+ FOUND\0$/u.test(reply)) resolve("infected");
          else fail();
          socket.destroy();
        });
      });
    },
  };
}

@Injectable()
export class UploadScan {
  constructor(@Inject(DOCUMENT_SCANNER) private readonly scanner: DocumentScanner | null,
    @Inject(API_ENVIRONMENT) private readonly env: Environment) {}

  async check(buffer: Buffer) {
    if (!this.scanner && !this.env.UPLOAD_SCAN_REQUIRED) return;
    let outcome: Awaited<ReturnType<DocumentScanner["scan"]>> | undefined;
    try { outcome = await this.scanner?.scan(buffer); }
    catch { /* Scanner responses and transport errors may contain private data. */ }
    if (outcome === "infected") {
      throw new UnprocessableEntityException({ code: "unsafe_document", message: "This document failed the safety scan. Export a clean copy and try again." });
    }
    if (outcome !== "clean") {
      throw new ServiceUnavailableException({ code: "scanner_unavailable", message: "The file scanner is unavailable. Please retry the upload shortly." });
    }
  }
}

@Module({
  imports: [EnvironmentModule],
  providers: [UploadScan, {
    provide: DOCUMENT_SCANNER,
    inject: [API_ENVIRONMENT],
    useFactory: (env: Environment) => env.CLAMD_HOST ? clamScanner(env.CLAMD_HOST, env.CLAMD_PORT, env.UPLOAD_SCAN_TIMEOUT_MS) : null,
  }],
  exports: [UploadScan],
})
export class UploadScanModule {}
