import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveJobCard } from "../src/app/placement/live-job-card";
import { JobPostingLinks } from "../src/app/placement/live-job-source";
import type { CampusJob } from "../src/app/placement/placement-api";

vi.mock("../src/components/workspace-link", () => ({
  WorkspaceLink: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock("../src/components/track-application", () => ({ TrackApplication: () => null }));

afterEach(cleanup);

const job = {
  id: "synthetic", title: "Web engineer", description: "<script>alert('synthetic')</script><b>Plain text</b>",
  company: "Example", provider: "Adzuna:gb", sourceKind: "provider", cell: null, requiredSkills: [], preferredSkills: [],
  minimumExperienceYears: null, applicationUrl: "https://example.test/job",
} as unknown as CampusJob;

describe("live job presentation", () => {
  it("attributes Adzuna on the card and preserves the source application URL", () => {
    render(<LiveJobCard job={job} />);
    expect(screen.getByRole("link", { name: "Adzuna", exact: true }).getAttribute("href")).toBe("https://www.adzuna.co.uk/");
    const apply = screen.getByRole("link", { name: "Apply via Adzuna" });
    expect(apply.getAttribute("href")).toBe(job.applicationUrl);
    expect(apply.getAttribute("rel")).toBe("noopener noreferrer nofollow");
  });

  it("links to the catalog country recorded on the listing", () => {
    render(<LiveJobCard job={{ ...job, provider: "Adzuna:in" }} />);
    expect(screen.getByRole("link", { name: "Adzuna", exact: true }).getAttribute("href")).toBe("https://www.adzuna.in/");
  });

  it("attributes Adzuna when used as an alternate source", () => {
    render(<JobPostingLinks applicationUrl={null} alternates={[{ provider: job.provider, applicationUrl: job.applicationUrl }]} />);
    expect(screen.getAllByRole("link", { name: "Adzuna" }).map((link) => link.getAttribute("href")))
      .toEqual([job.applicationUrl, "https://www.adzuna.co.uk/"]);
  });

  it("keeps the last check visible and suppresses the delayed source application link", () => {
    const lastCheckedAt = "2026-12-19T10:00:00Z";
    render(<LiveJobCard job={{ ...job, lastCheckedAt, freshness: "delayed" }} />);
    expect(screen.getByText(/UTC$/).getAttribute("datetime")).toBe(lastCheckedAt);
    expect(screen.getByText(/Application link paused/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Apply via Adzuna" })).toBeNull();
    expect(screen.getByRole("link", { name: "Adzuna", exact: true })).toBeTruthy();
  });

  it("renders the description as literal text", () => {
    const { container } = render(<LiveJobCard job={job} />);
    expect(screen.getByText(job.description).textContent).toBe(job.description);
    expect(container.querySelector("script, b")).toBeNull();
  });
});
