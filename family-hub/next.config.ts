import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  agentRules: false,
  allowedDevOrigins: ["127.0.0.1"],
  // The repo root holds an unrelated app with its own lockfile; keep Turbopack scoped here.
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
};
export default nextConfig;
