import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import JobsPage from "../src/app/jobs/page";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ name: "test", value: "session" }) }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../src/components/account-layout", () => ({ AccountLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("../src/app/jobs/jobs-workspace", () => ({ JobsWorkspace: () => <button>Add a job</button> }));
vi.mock("../src/app/jobs/saved-external-jobs", () => ({ SavedExternalJobs: () => null }));
vi.mock("../src/app/jobs/suggest-company", () => ({ SuggestCompany: () => null }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("a live-jobs outage retains filters and keeps private jobs usable", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    switch (new URL(url).pathname) {
      case "/live-jobs": return new Response(null, { status: 503 });
      case "/live-jobs/status": return Response.json({ sources: [], freshnessHours: 48 });
      case "/live-recommendations/options": return Response.json({ resumes: [{ id: "reviewed-resume", fileName: "Reviewed.pdf" }] });
      default: return Response.json([]);
    }
  }));
  render(await JobsPage({ searchParams: Promise.resolve({ company: "Saved filter", sort: "match", resumeId: "reviewed-resume" }) }));
  expect(screen.getByRole("alert").textContent).toBe("Live jobs could not be loaded.");
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add a job" })).toBeTruthy();
  expect((screen.getByLabelText("Company") as HTMLInputElement).value).toBe("Saved filter");
  expect((screen.getByLabelText("Resume for best match") as HTMLSelectElement).value).toBe("reviewed-resume");
  expect(screen.queryByText(/No live jobs are available/)).toBeNull();
});
