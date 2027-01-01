import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { JobsNavigation } from "../src/app/jobs/jobs-navigation";
import { RetryPanel } from "../src/components/retry-panel";
import { currentDestination } from "../src/lib/workspace-destinations";
import { analysisFailureMessage } from "../src/app/resumes/analysis-job";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
afterEach(cleanup);

test("jobs sections keep recommendation filters and keep existing detail URLs in Jobs", () => {
  const recommendations = "/recommendations/live?location=Pune&resumeId=selected";
  render(<JobsNavigation recommendations={recommendations} />);
  expect(screen.getByRole("link", { name: "Live Jobs" }).getAttribute("href")).toBe("/jobs#live-jobs");
  expect(screen.getByRole("link", { name: "Private saved jobs" }).getAttribute("href")).toBe("/jobs#saved-jobs");
  expect(screen.getByRole("link", { name: "Recommendations" }).getAttribute("href")).toBe(recommendations);
  expect(currentDestination("/placement/live/listing")).toBe("/jobs");
  expect(currentDestination("/placement/alerts")).toBe("/placement/alerts");
});

test("request retry refreshes the current route", () => {
  render(<RetryPanel message="Live jobs could not be loaded." />);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(refresh).toHaveBeenCalledOnce();
});

test("failed analysis uses candidate-safe copy and advertises retry only when available", () => {
  expect(analysisFailureMessage("provider_timeout", true)).toMatch(/took too long.*Retry analysis/);
  expect(analysisFailureMessage("debug response", false)).toBe("We could not finish analyzing this resume. Your saved profile is still available.");
  expect(analysisFailureMessage("unusable_text", true)).toMatch(/text-based resume/);
});
