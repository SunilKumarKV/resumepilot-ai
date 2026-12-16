import type { NextConfig } from "next";
import { apiOrigin } from "./api-origin";
import { privateRoutes, publicSite } from "./site-config";

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false, proxyTimeout: 120_000 },
  async headers() {
    const noIndex = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
    return publicSite().indexable
      ? privateRoutes.map((path) => ({ source: `${path}/:path*`, headers: noIndex }))
      : [{ source: "/:path*", headers: noIndex }];
  },
  async rewrites() {
    const origin = apiOrigin();
    return [
      "/health",
      "/ready",
      "/auth/register",
      "/auth/login",
      "/auth/logout",
      "/auth/me",
      "/auth/request-reset",
      "/auth/reset",
      "/auth/verify",
      "/auth/resend-verification",
      "/account",
      "/account/verification",
      "/account/name",
      "/account/email",
      "/account/password",
      "/account/sessions",
      "/account/export",
      "/profile",
      "/resumes",
      "/resumes/:id",
      "/resumes/:id/analysis",
      "/resumes/:id/analysis/project-coach",
      "/jobs",
      "/jobs/:id",
      "/job-catalog",
      "/job-catalog/:id",
      "/job-catalog/:id/copy",
      "/compare",
      "/compare-jobs",
      "/rank-resumes",
      "/resumes/:id/analysis/tailoring",
      "/resumes/:id/analysis/tailoring/save",
      "/interview-practice",
      "/compare-versions",
      "/recommendations",
      "/saved-analyses",
      "/saved-analyses/:id",
      "/saved-analyses/:id/pdf",
      "/applications",
      "/dashboard/summary",
      "/applications/:id",
      "/campus-jobs",
      "/live-jobs",
      "/live-jobs/:id",
      "/saved-job-searches",
      "/saved-job-searches/:id",
      "/job-notifications",
      "/live-recommendations",
      "/live-recommendations/options",
      "/placement/memberships",
      "/placement/join",
      "/placement/cells/:cellId/jobs",
      "/placement/cells/:cellId/jobs/:id",
      "/placement/cells/:cellId/jobs/:id/status",
      "/placement/cells/:cellId/invitations",
      "/placement/cells/:cellId/invitations/:id",
      "/placement/cells/:cellId/students",
      "/placement/cells/:cellId/students/:id",
      "/placement/cells/:cellId/reports",
      "/placement/cells/:cellId/reports/:id",
      "/placement/reports/:id/sharing",
      "/placement/reports/:id/sharing/:cellId",
    ].map((path) => ({
      source: `/api${path}`,
      destination: `${origin}${path}`,
    }));
  },
};

export default nextConfig;
