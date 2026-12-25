import path from "node:path";
import type { NextConfig } from "next";
import { apiBaseUrl } from "./lib/api-base";

const root = path.join(import.meta.dirname, "../..");

const nextConfig: NextConfig = {
  turbopack: { root },
  outputFileTracingRoot: root,
  // Cookie requests stay on the web app's own origin, so the session cookie is first-party.
  rewrites: async () => [
    {
      source: "/api/:path*",
      destination: `${apiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL)}/:path*`,
    },
  ],
};

export default nextConfig;
