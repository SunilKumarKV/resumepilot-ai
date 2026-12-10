import type { NextConfig } from "next";
import { apiOrigin } from "./api-origin";

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  async rewrites() {
    const origin = apiOrigin();
    return ["/auth/register", "/auth/login", "/auth/logout", "/auth/me", "/profile", "/resumes", "/resumes/:id", "/resumes/:id/analysis"].map((path) => ({
      source: `/api${path}`,
      destination: `${origin}${path}`,
    }));
  },
};

export default nextConfig;
