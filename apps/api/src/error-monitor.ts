import { Catch, HttpException, InternalServerErrorException, type ArgumentsHost } from "@nestjs/common";
import { BaseExceptionFilter } from "@nestjs/core";

@Catch()
export class ErrorMonitor extends BaseExceptionFilter {
  private nextReport = 0;

  override catch(exception: unknown, host: ArgumentsHost) {
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const destination = process.env.ERROR_MONITOR_URL;
    if (destination && status >= 500 && Date.now() >= this.nextReport) {
      this.nextReport = Date.now() + 1000;
      void sendMonitoring({ service: "resumepilot-api", event: "server_error", status, at: new Date().toISOString() }, destination);
    }
    super.catch(exception instanceof HttpException ? exception : new InternalServerErrorException(), host);
  }
}

export async function sendMonitoring(event: object, destination = process.env.ERROR_MONITOR_URL) {
  if (!destination) return;
  try {
    const endpoint = new URL(destination);
    if (endpoint.protocol !== "https:") return;
    await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event), redirect: "error", signal: AbortSignal.timeout(2000),
    });
  } catch {
    // Don't let the telemetry service affect the API.
  }
}
