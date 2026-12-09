import { test, expect, makeHousehold, login } from "./fixtures";

test("babysitter pass: house info shared by link, no account, until turned off", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  await h.client.from("members").insert({ household_id: h.householdId, display_name: "Riley", role: "child", kind: "person", color: "#3a5f86", allergies: ["peanuts"] });
  await login(page, h.email, h.password);
  await page.goto("/settings/guests");
  await page.getByLabel("Contact 1 name").fill("Jordan");
  await page.getByLabel("Contact 1 relation").fill("Parent");
  await page.getByLabel("Contact 1 phone").fill("+1 555 0100");
  await page.getByLabel("Wi-Fi network").fill("HomeNet");
  await page.getByLabel("Wi-Fi password").fill("guest-pass-123");
  await page.getByLabel("Riley").fill("7:30 pm");
  await page.getByRole("button", { name: "Save house info" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.getByLabel("Who is it for").fill("Sam the sitter");
  await page.getByRole("button", { name: "Create pass" }).click();
  const link = await page.getByLabel("Guest link").inputValue();
  expect(link).toMatch(/\/guest\/[A-Za-z0-9_-]{30,}$/);

  // The sitter opens it on their phone without an account.
  const sitterCtx = await browser.newContext();
  const sitter = await sitterCtx.newPage();
  await sitter.goto(new URL(link).pathname);
  const v = sitter.getByTestId("guest-view");
  await expect(v).toContainText("For Sam the sitter");
  await expect(v.getByRole("link", { name: "+1 555 0100" })).toHaveAttribute("href", "tel:+15550100");
  await expect(v).toContainText("Allergic to peanuts");
  await expect(v).toContainText("Bedtime 7:30 pm");
  await expect(v).toContainText("guest-pass-123");

  await page.reload();
  await page.getByTestId("guest-passes").getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByTestId("guest-passes")).toContainText("Turned off");
  await sitter.reload();
  await expect(sitter.getByRole("heading", { name: "This link isn't active" })).toBeVisible();
  expect(consoleErrors).toEqual([]);
  await sitterCtx.close();
});
