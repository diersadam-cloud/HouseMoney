import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ENGINE = "src/modules/calculators/engine";

describe("financial engine independence", () => {
  it("imports nothing from React, Next.js, the database, external APIs, or advertising", () => {
    for (const f of readdirSync(ENGINE)) {
      const src = readFileSync(path.join(ENGINE, f), "utf8");
      const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]!);
      for (const i of imports) {
        expect(i === "decimal.js" || i.startsWith("./"), `${f} imports ${i}`).toBe(true);
      }
    }
  });

  it("calculator components never import sponsorship/placement code", () => {
    const dir = "src/components/calculators";
    for (const f of readdirSync(dir)) {
      const src = readFileSync(path.join(dir, f), "utf8");
      expect(src, f).not.toMatch(/advertising|SponsorUnit|placement/i);
    }
  });

  it("only allowlisted modules use the privileged service-role client", () => {
    const allowed = new Set([
      "src/lib/supabase/system.ts", "src/lib/security/rate-limit.ts", "src/lib/email/outbox.ts",
      "src/modules/subscriptions/actions.ts", "src/modules/advertising/inquiry-actions.ts", "src/modules/staff/auth-actions.ts",
      "src/modules/staff/staff-actions.ts", "src/app/api/metrics/route.ts", "src/app/api/jobs/outbox/route.ts",
      "src/app/api/newsletter/unsubscribe/route.ts", "src/app/go/[id]/route.ts",
    ]);
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    const users = walk("src").filter((f) => /\.(ts|tsx)$/.test(f) && readFileSync(f, "utf8").includes("systemClient"));
    for (const u of users) expect(allowed.has(u), `${u} uses the service-role client`).toBe(true);
  });
});
