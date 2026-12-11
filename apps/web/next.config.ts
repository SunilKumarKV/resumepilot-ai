import type { NextConfig } from "next";
import { apiOrigin } from "./api-origin";

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  async rewrites() {
    const origin = apiOrigin();
    return ["/health", "/ready", "/auth/register", "/auth/login", "/auth/logout", "/auth/me", "/profile", "/resumes", "/resumes/:id", "/resumes/:id/analysis", "/resumes/:id/analysis/project-coach", "/jobs", "/jobs/:id", "/job-catalog", "/job-catalog/:id", "/job-catalog/:id/copy", "/compare", "/interview-practice", "/compare-versions", "/recommendations", "/saved-analyses", "/saved-analyses/:id", "/saved-analyses/:id/pdf", "/applications", "/applications/:id"].map((path) => ({
      source: `/api${path}`,
      destination: `${origin}${path}`,
    }));
  },
};

export default nextConfig;
