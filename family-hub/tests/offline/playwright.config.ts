import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createHash, X509Certificate } from "node:crypto";

/**
 * Offline acceptance tests against the installed stack (tests/offline/run.sh). The browser reaches the
 * gateway by its fixed address on the sealed network and accepts ONLY the server certificate issued by
 * the household CA (SPKI pin); the CA chain itself is verified with Node in the spec.
 */
const dir = process.env.OFFLINE_DIR ?? "";
const spki = dir ? createHash("sha256").update(new X509Certificate(readFileSync(`${dir}/certs/server.crt`)).publicKey.export({ type: "spki", format: "der" })).digest("base64") : "";
export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts/,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "https://familyhub.home.arpa",
    trace: "off",
    launchOptions: { args: ["--no-proxy-server", "--host-resolver-rules=MAP familyhub.home.arpa 10.77.0.10", `--ignore-certificate-errors-spki-list=${spki}`] },
  },
  projects: [{ name: "offline", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } } }],
});
