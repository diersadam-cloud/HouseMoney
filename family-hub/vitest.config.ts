import { defineConfig } from "vitest/config";
import path from "node:path";
import { loadEnvFile } from "node:process";
import { existsSync } from "node:fs";

if (existsSync(".env.local")) loadEnvFile(".env.local");

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "node", setupFiles: ["./vitest.setup.ts"] } },
      {
        extends: true,
        test: { name: "db", include: ["tests/db/**/*.test.ts"], environment: "node", setupFiles: ["./vitest.setup.ts"], testTimeout: 30000, hookTimeout: 60000, fileParallelism: false },
      },
    ],
  },
});
