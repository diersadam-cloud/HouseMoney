import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import * as OTPAuth from "otpauth";
import type { Page } from "@playwright/test";

export type DemoUser = { key: string; email: string; password: string; totpSecret: string };
export function demoUser(key: "owner" | "editor" | "reviewer"): DemoUser {
  const users = JSON.parse(readFileSync(".demo-staff.json", "utf8")) as DemoUser[];
  return users.find((u) => u.key === key)!;
}

export function totp(secret: string) {
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret), digits: 6, period: 30 }).generate();
}

export async function staffLogin(page: Page, key: "owner" | "editor" | "reviewer") {
  const u = demoUser(key);
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(u.email);
  await page.getByLabel("Password").fill(u.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/admin\/mfa/);
  await page.getByLabel("Authentication code").fill(totp(u.totpSecret));
  await page.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL(/\/admin$/);
}

export function sinkMessagesTo(email: string) {
  const dir = path.resolve(process.env.MAIL_SINK_DIR ?? ".mail-sink");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as { to: string; subject: string; text: string; headers: Record<string, string> })
    .filter((m) => m.to === email);
}
