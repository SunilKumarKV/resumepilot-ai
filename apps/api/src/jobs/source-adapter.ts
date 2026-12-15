import type { z } from "zod";
import type { campusJobInput } from "./job-input.js";

export type SourceListing = {
  externalId: string;
  sharedId?: { namespace: string; value: string };
  status: "open" | "closed";
  listing: z.input<typeof campusJobInput>;
};

export type SourceBatch = {
  listings: SourceListing[];
  complete: boolean;
  errors: ReadonlyArray<{ code: string }>;
};

/** A server-side adapter for a feed approved for ingestion and republication. */
export interface JobSourceAdapter {
  readonly source: string;
  check(signal: AbortSignal): Promise<SourceBatch>;
}
