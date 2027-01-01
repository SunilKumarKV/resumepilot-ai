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

test("each enabled source reports its own health and timestamps", () => {
  const recent = "2026-12-22T10:00:00Z";
  render(<LiveJobsFreshness sync={{ checkedAt: "2026-12-22T12:00:00Z", freshnessHours: 48, sources: [
    { source: "company:a", label: "Board A", state: "current", lastAttemptAt: recent, lastSuccessfulSyncAt: recent, outcome: "complete" },
    { source: "company:b", label: "Board B", state: "unavailable", lastAttemptAt: recent, lastSuccessfulSyncAt: null, outcome: "partial" },
    { source: "company:c", label: "Board C", state: "never_synced", lastAttemptAt: null, lastSuccessfulSyncAt: null, outcome: null },
    { source: "company:d", label: "Board D", state: "delayed", lastAttemptAt: "2026-12-19T10:00:00Z",
      lastSuccessfulSyncAt: "2026-12-19T10:00:00Z", outcome: "complete" },
  ] }} />);
  expect(screen.getByText("Board A · Current")).toBeTruthy();
  expect(screen.getByText("Board B · Unavailable")).toBeTruthy();
  expect(screen.getByText("Board C · Never synced")).toBeTruthy();
  expect(screen.getByText("Board D · Delayed")).toBeTruthy();
  expect(screen.getByText(/Incomplete/)).toBeTruthy();
  expect(screen.getByText(/within 48 hours/)).toBeTruthy();
});

test("a filtered empty result offers to clear filters without losing the resume", () => {
  const clearHref = "/recommendations/live?resumeId=selected&sort=match&location=";
  render(<LiveJobsEmpty filtered clearHref={clearHref} />);
  expect(screen.getByText(/No live jobs match these filters/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")).toBe(clearHref);
  expect(screen.getByRole("link", { name: "Save a job link" }).getAttribute("href")).toBe("/jobs#save-job-link");
});
