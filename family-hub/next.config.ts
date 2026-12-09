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
  // The persistent dev cache left stale state after restarts and caused endless reloads.
  experimental: { serverActions: { bodySizeLimit: "21mb" }, turbopackFileSystemCacheForDev: false },
};
export default nextConfig;
