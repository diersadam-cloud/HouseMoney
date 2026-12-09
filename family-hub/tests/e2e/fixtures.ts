/**
 * E2E fixtures: isolated, clearly-labelled test accounts created through the LOCAL
 * Supabase admin API. Never run against production (guarded below).
 */
import { test as base, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error("E2E fixtures only run against local Supabase");
export const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

export async function makeHousehold(opts: { onboarded?: boolean; tz?: string } = {}) {
  const email = `e2e-${randomUUID().slice(0, 8)}@example.test`;
  const password = `pw-${randomUUID()}`;
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const c = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  await c.auth.signInWithPassword({ email, password });
  const { data: householdId, error: e2 } = await c.rpc("create_household", { p_name: "E2E Household", p_timezone: opts.tz ?? "America/New_York", p_owner_name: "Jordan" });
  if (e2) throw e2;
  if (opts.onboarded !== false) await c.rpc("complete_onboarding", { p_household_id: householdId });
  const { data: owner } = await c.from("members").select("id").eq("household_id", householdId).single();
  return { email, password, householdId: householdId as string, ownerMemberId: owner!.id as string, client: c };
}

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(home|onboarding|display)/);
}

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: async ({ page }, provide) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|WebSocket/.test(m.text())) errors.push(m.text()); });
    await provide(errors);
  },
});
export { expect };

/** Pairs a new display through the real UI; returns its page and context (close the context when done). */
export async function pairDisplay(page: Page, browser: import("@playwright/test").Browser, name = "Kitchen", contextOptions: import("@playwright/test").BrowserContextOptions = {}) {
  await page.goto("/settings/devices");
  await page.getByRole("button", { name: "Pair a display" }).click();
  await page.getByLabel("Display name").fill(name);
  await page.getByRole("button", { name: "Create code" }).click();
  const code = (await page.getByTestId("pairing-code").textContent())!.replace("-", "");
  await page.keyboard.press("Escape");
  const context = await browser.newContext(contextOptions);
  const screen = await context.newPage();
  await screen.goto("/pair");
  await screen.getByLabel("Pairing code").fill(code);
  await screen.getByRole("button", { name: "Pair display" }).click();
  await screen.waitForURL(/\/display$/);
  return { screen, context };
}
