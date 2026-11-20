/**
 * Lightweight secret scan of git-tracked files. Complements (does not replace)
 * GitHub secret scanning / gitleaks in CI.  pnpm scan:secrets
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PATTERNS: [string, RegExp][] = [
  ["Supabase secret key", /sb_secret_[A-Za-z0-9_-]{20,}/],
  ["Resend API key", /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/],
  ["Private key block", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["Generic bearer token assignment", /(?:SECRET|TOKEN|API_KEY)\s*=\s*["']?[A-Za-z0-9_\-]{32,}/],
  ["JWT", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
];
// The well-known, public Supabase local-development demo JWTs are not secrets but we still avoid committing them.
const files = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean);
const forbiddenFiles = files.filter((f) => /(^|\/)\.env(\.|$)/.test(f) && !f.endsWith(".env.example"));
let hits = 0;
for (const f of forbiddenFiles) {
  console.error(`✗ tracked environment file: ${f}`);
  hits++;
}
for (const f of files) {
  if (/\.(png|jpe?g|webp|ico|woff2?|lock)$/.test(f) || f === "pnpm-lock.yaml") continue;
  let text: string;
  try {
    text = readFileSync(f, "utf8");
  } catch {
    continue;
  }
  text.split("\n").forEach((line, i) => {
    for (const [name, re] of PATTERNS) {
      if (re.test(line) && !line.includes("scan-secrets:allow")) {
        console.error(`✗ ${name}: ${f}:${i + 1}`);
        hits++;
      }
    }
  });
}
if (hits) {
  console.error(`\n${hits} potential secret(s) found.`);
  process.exit(1);
}
console.log(`✓ No secrets found in ${files.length} tracked files.`);
