import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { test, expect, makeHousehold, login, admin } from "./fixtures";

const ics = readFileSync(new URL("../fixtures/school.ics", import.meta.url));

test("import an .ics file instead of subscribing to an online feed", async ({ page, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  await page.goto("/settings/calendars");
  await page.getByRole("link", { name: "Import an .ics file" }).click();
  await page.getByLabel("File (.ics, up to 5 MB)").setInputFiles({ name: "school.ics", mimeType: "text/calendar", buffer: ics });
  await page.getByLabel("Add to").selectOption({ label: "A new calendar…" });
  await page.getByLabel("New calendar name").fill("[TEST] School");
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByText(/Imported: 5 added/)).toBeVisible();
  // Importing the same file again updates instead of duplicating.
  await page.getByLabel("File (.ics, up to 5 MB)").setInputFiles({ name: "school.ics", mimeType: "text/calendar", buffer: ics });
  await page.getByLabel("Add to").selectOption({ label: "[TEST] School" });
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByText(/Imported: 0 added, \d+ updated/)).toBeVisible();
  const { data: cal } = await admin.from("calendars").select("id,source,read_only").eq("household_id", h.householdId).eq("name", "[TEST] School").single();
  expect(cal).toMatchObject({ source: "local", read_only: false });
  const { count } = await admin.from("calendar_events").select("id", { count: "exact", head: true }).eq("calendar_id", cal!.id).is("deleted_at", null);
  expect(count).toBe(5);
  // A non-calendar file is refused.
  await page.getByLabel("File (.ics, up to 5 MB)").setInputFiles({ name: "notes.ics", mimeType: "text/calendar", buffer: Buffer.from("hello") });
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByText("That isn't an iCalendar (.ics) file.")).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("an admin resets a forgotten password (no email on the home network)", async ({ page, browser }) => {
  const h = await makeHousehold();
  // An adult with their own login, joined by invitation.
  const email = `e2e-adult-${randomUUID().slice(0, 8)}@example.test`;
  await admin.auth.admin.createUser({ email, password: "first-password-123", email_confirm: true });
  const adult = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const { data: inv } = await h.client.rpc("create_invitation", { p_household_id: h.householdId, p_role: "adult" });
  await adult.auth.signInWithPassword({ email, password: "first-password-123" });
  // Accept the invitation as the adult.
  await adult.rpc("accept_invitation", { p_token: inv![0]!.token, p_display_name: "Sam" });

  await login(page, h.email, h.password);
  await page.goto("/family");
  await page.getByRole("button", { name: "Reset password for Sam" }).click();
  await page.getByRole("textbox", { name: "New password" }).fill("new-password-456");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByText("Password changed. Tell Sam the new password in person.")).toBeVisible();

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await login(p2, email, "new-password-456");
  await expect(p2).toHaveURL(/\/home/);
  await ctx.close();
  const { data: audit } = await admin.from("audit_logs").select("action").eq("household_id", h.householdId).eq("action", "member.password_reset");
  expect(audit).toHaveLength(1);
});
