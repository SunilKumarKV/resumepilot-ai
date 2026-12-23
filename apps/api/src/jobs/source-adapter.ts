import type { z } from "zod";
import type { campusJobInput } from "./job-input.js";

export type SourceListing = {
  externalId: string;
  sharedId?: { namespace: string; value: string };
} & (
  | { status: "open"; listing: z.input<typeof campusJobInput> }
  | { status: "closed"; listing?: z.input<typeof campusJobInput> }
);

export type SourceBatch = {
  listings: SourceListing[];
  complete: boolean;
  nextCursor?: string;
  errors: ReadonlyArray<{ code: string }>;
};

/** A server-side adapter for a feed approved for ingestion and republication. */
export interface JobSourceAdapter {
  readonly source: string;
  readonly registrySlug?: string;
  readonly closeMissing?: boolean;
  readonly pageTimeoutMs?: number;
  readonly syncDeadlineMs?: number;
  check(signal: AbortSignal, cursor?: string): Promise<SourceBatch>;
}
