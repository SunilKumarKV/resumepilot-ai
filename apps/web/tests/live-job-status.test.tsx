import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { LiveJobsEmpty, LiveJobsFreshness } from "../src/app/placement/live-job-status";

afterEach(cleanup);

test("the unpopulated catalog explains sync and links to existing actions", () => {
  render(<LiveJobsEmpty filtered={false} />);
  expect(screen.getByText(/after a successful sync/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Save a job link" }).getAttribute("href")).toBe("/jobs#save-job-link");
  expect(screen.getByRole("link", { name: "Suggest a company" }).getAttribute("href")).toBe("/jobs#suggest-company");
});

test("the freshness notice appears only after 48 hours", () => {
  const sync = { lastSuccessfulSyncAt: "2026-12-20T12:00:00.000Z" };
  const { rerender } = render(<LiveJobsFreshness sync={{ ...sync, checkedAt: "2026-12-22T12:00:00Z" }} />);
  expect(screen.queryByText(/more than 48 hours/)).toBeNull();
  rerender(<LiveJobsFreshness sync={{ ...sync, checkedAt: "2026-12-22T12:00:01Z" }} />);
  expect(screen.getByText(/more than 48 hours/)).toBeTruthy();
  expect(screen.getByText(/UTC$/).getAttribute("datetime")).toBe(sync.lastSuccessfulSyncAt);
});

test("a failed sync is distinct from a catalog that has never synced", () => {
  const sync = { lastSuccessfulSyncAt: null, checkedAt: "2026-12-22T12:00:00Z" };
  const { rerender } = render(<LiveJobsFreshness sync={sync} />);
  expect(screen.getByText("No successful provider sync recorded yet.")).toBeTruthy();
  expect(screen.queryByText(/latest provider sync failed/)).toBeNull();
  rerender(<LiveJobsFreshness sync={{ ...sync, latestSyncIssue: "failed" }} />);
  expect(screen.getByText(/latest provider sync failed/)).toBeTruthy();
});
