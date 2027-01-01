import { Controller, Get, Header, Inject, Injectable, Module, RequestMethod } from "@nestjs/common";
import { GUARDS_METADATA, HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from "@nestjs/common/constants";
import { RouteParamtypes } from "@nestjs/common/enums/route-paramtypes.enum.js";
import { MetadataScanner, ModulesContainer } from "@nestjs/core";
import { OriginGuard } from "../accounts/origin.guard.js";
import { SessionGuard } from "../accounts/session.service.js";
import { ratePolicy } from "../accounts/attempt-limit.js";
import { maxFileSize } from "../resumes/document-upload.js";
import { apiVersion } from "./versioning.js";

const json = (schema: object) => ({ "application/json": { schema } });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const uuid = { type: "string", format: "uuid", example: "58f4865a-dc95-43f6-98bb-c874364b9697" };
const problem = (description: string) => ({ description, content: json(ref("Error")) });
const retryAfter = { "Retry-After": { description: "Retry delay in seconds.", schema: { type: "integer", minimum: 1 } } };
const uploadSchema = { required: true, content: { "multipart/form-data": {
  schema: { type: "object", required: ["file"], properties: { file: { type: "string", format: "binary" } } },
} }, description: `One PDF or DOCX up to ${maxFileSize} bytes. Format is checked before parsing.` };
const uploads = new Set(["/resumes", "/jobs/extract-document", "/jobs/intake"]);
const queuePath = "/resumes/{id}/analysis/jobs";
const latestPath = "/resumes/{id}/analysis/jobs/latest";
const statusPath = "/analysis-jobs/{id}";
const resumeGeneration = "/resumes/{id}/analysis";
const oneOrMany = (value: string | string[]) => Array.isArray(value) ? value : [value];
const writing = (method: string) => method !== "get" && method !== "head";
const authorization = [{ session: [] }, { secureSession: [] }];
const generation = { type: "object", required: ["consent", "provider"], additionalProperties: false,
  properties: { consent: { type: "boolean", const: true }, provider: { type: "string", enum: ["fake", "gemini"], example: "fake" } } };
const object = { type: "object", additionalProperties: true };

@Injectable()
class ApiDocument {
  constructor(@Inject(ModulesContainer) private readonly modules: ModulesContainer) {}

  generate() {
    const paths: Record<string, Record<string, object>> = {};
    const scanner = new MetadataScanner();
    for (const module of this.modules.values()) {
      for (const { metatype } of module.controllers.values()) {
        if (!metatype) continue;
        const base: string | string[] = Reflect.getMetadata(PATH_METADATA, metatype) ?? "";
        const prototype = metatype.prototype;
        for (const name of scanner.getAllMethodNames(prototype)) {
          const handler = prototype[name];
          const methodId = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
          if (methodId === undefined) continue;
          const method = RequestMethod[methodId].toLowerCase();
          const guards: unknown[] = [...(Reflect.getMetadata(GUARDS_METADATA, metatype) ?? []),
            ...(Reflect.getMetadata(GUARDS_METADATA, handler) ?? [])];
          const hasBody = Object.keys(Reflect.getMetadata(ROUTE_ARGS_METADATA, metatype, name) ?? {})
            .some((key) => key.startsWith(`${RouteParamtypes.BODY}:`));
          const rate = ratePolicy(handler);
          const status = Reflect.getMetadata(HTTP_CODE_METADATA, handler) ?? (method === "post" ? 201 : 200);
          const relative = Reflect.getMetadata(PATH_METADATA, handler) ?? "";
          for (const prefix of oneOrMany(base)) for (const suffix of oneOrMany(relative)) {
            const path = `/${[prefix, suffix].filter((part) => part && part !== "/").join("/")}`
              .replace(/\/{2,}/g, "/").replace(/\/$/, "").replace(/:([\w]+)/g, "{$1}") || "/";
            paths[path] ??= {};
            const parameters = [...path.matchAll(/\{([^}]+)\}/g)].map(([, param]) => ({
              name: param, in: "path", required: true, schema: param === "provider" && path.includes("billing") || param === "provider" && path.includes("subscriptions")
                ? { type: "string", enum: ["stripe", "razorpay", "fake"] }
                : param === "reference" ? { type: "string", maxLength: 160 } : uuid,
            }));
            if (guards.includes(OriginGuard)) parameters.push({
              name: "Origin", in: "header", required: true, schema: { type: "string", format: "uri", example: "https://app.example.test" },
            });
            const isUpload = method === "post" && uploads.has(path);
            const isQueue = method === "post" && path === queuePath;
            const isLatest = method === "get" && path === latestPath;
            const isStatus = method === "get" && path === statusPath;
            const authBody = method === "post" && ["/auth/register", "/auth/login"].includes(path);
            const requestBody = isUpload ? uploadSchema : isQueue ? { required: true, content: json(ref("EnqueueAnalysis")) }
              : method === "post" && path === resumeGeneration ? { required: true, content: json(generation) }
              : authBody ? { required: true, content: json(ref(path === "/auth/login" ? "Login" : "Registration")) }
              : hasBody ? { required: true, content: json(object) } : undefined;
            const schema = isQueue || isStatus ? ref("AnalysisJob")
              : isLatest ? { type: "object", required: ["job"], properties: { job: { anyOf: [ref("AnalysisJob"), { type: "null" }] } } } : {};
            const binary = /\/(pdf|docx|download)$/.test(path);
            const content = binary ? { [path.endsWith("/docx") ?
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf"]: { schema: { type: "string", format: "binary" } } }
              : json(schema);
            const responses: Record<string, object> = {
              [status]: { description: isQueue ? "Accepted or previously submitted job. Poll using its ID." : "Successful response.",
                ...(status === 204 ? {} : { content }),
                ...(path === "/auth/login" && { headers: { "Set-Cookie": { description: "HttpOnly SameSite=Lax session cookie. Secure in production.",
                  schema: { type: "string" } } } }),
              },
              "400": problem("Invalid request or document."),
              ...(guards.includes(SessionGuard) || path === "/auth/login" ? { "401": problem("No valid session or credentials.") } : {}),
              ...(Reflect.getMetadata("platformAdminOnly", metatype) ? { "403": problem("Platform administrator access is required. Writes also require the configured web origin.") } :
                guards.includes(OriginGuard) ? { "403": problem("Origin does not match the configured web origin.") } : {}),
              "404": problem("Record absent or inaccessible to this candidate."),
              ...(writing(method) ? { "409": problem("Conflict, active request, or stale version."), "422": problem("Input could not be processed.") } : {}),
              ...(isUpload ? { "413": problem("Document exceeds the upload limit.") } : {}),
              ...(rate ? { "429": { ...problem("Rate budget exhausted."), headers: retryAfter }, "504": problem("Provider timeout on a synchronous request.") } : {}),
              "503": { ...problem("Required service or shared limiter unavailable."), ...(rate && { headers: retryAfter }) },
            };
            if (path === "/ready") responses["503"] = problem("Database is not ready.");
            if (path === "/ready/worker") responses["503"] = problem("Analysis worker or queue is not ready.");
            paths[path][method] = {
              operationId: `${metatype.name}_${name}`,
              tags: [path.split("/")[1] || "api"],
              ...(guards.includes(SessionGuard) ? { security: authorization } : { security: [] }),
              ...(parameters.length ? { parameters } : {}), ...(requestBody ? { requestBody } : {}),
              responses,
            };
          }
        }
      }
    }
    return {
      openapi: "3.1.0", info: { title: "ResumePilot AI API", version: apiVersion,
        description: "Versioned routes use the same handlers as the unversioned compatibility routes. Candidate operations use opaque cookies. Writes requiring Origin accept only the configured web origin. Billing webhooks require a valid provider signature over the raw request." },
      servers: [{ url: `/v${apiVersion}` }],
      paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))),
      components: {
        securitySchemes: {
          session: { type: "apiKey", in: "cookie", name: "resumepilot_session", description: "Development browser session." },
          secureSession: { type: "apiKey", in: "cookie", name: "__Host-resumepilot_session", description: "Production browser session." },
        },
        schemas: {
          Error: { type: "object", properties: { statusCode: { type: "integer", example: 429 }, message: { type: "string",
            example: "Too many attempts. Try again in 1 minute." } }, required: ["statusCode", "message"] },
          Login: { type: "object", required: ["email", "password"], properties: {
            email: { type: "string", format: "email", example: "candidate@example.test" },
            password: { type: "string", format: "password", example: "Synthetic-Demo-0123" },
          } },
          Registration: { allOf: [ref("Login"), { type: "object", required: ["displayName"],
            properties: { displayName: { type: "string", example: "Synthetic Candidate" } } }] },
          EnqueueAnalysis: { ...generation, required: [...generation.required, "requestId"],
            properties: { ...generation.properties, requestId: uuid, allowFallback: { type: "boolean", default: false,
              description: "Explicitly permit one configured alternate Gemini model to receive the same filtered input." } } },
          AnalysisJob: { type: "object", required: ["id", "resumeId", "state", "attempts", "createdAt"],
            properties: { id: uuid, resumeId: uuid, state: { type: "string", enum: ["queued", "running", "succeeded", "failed"] },
              attempts: { type: "integer", minimum: 0, maximum: 3 }, failure: { type: ["string", "null"] },
              message: { type: ["string", "null"] }, createdAt: { type: "string", format: "date-time" },
              finishedAt: { type: ["string", "null"], format: "date-time" },
              reused: { type: "boolean" },
              provenance: { type: ["object", "null"], properties: {
                task: { type: "string" }, model: { type: "string" }, provider: { type: "string" }, promptVersion: { type: "string" },
              } },
              usage: { type: "object", description: "Available for terminal jobs. Missing counts and costs are null.", properties: {
                providerCalls: { type: "integer" }, fallbackCalls: { type: "integer" }, totalTokens: { type: ["integer", "null"] },
                estimatedUsd: { type: ["string", "null"] },
              } } } },
        },
      },
    };
  }
}

@Controller()
class OpenApiController {
  constructor(@Inject(ApiDocument) private readonly document: ApiDocument) {}

  @Get("openapi.json")
  @Header("Cache-Control", "public, max-age=300")
  @Header("X-Robots-Tag", "noindex")
  spec() {
    return this.document.generate();
  }
}

@Module({ controllers: [OpenApiController], providers: [ApiDocument] })
export class OpenApiModule {}
