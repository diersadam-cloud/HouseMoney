import { test, expect, makeHousehold, login, pairDisplay } from "./fixtures";

const todayNY = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(new Date());

test("children get the simple view on a display; a grown-up can turn it off", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  const { data: kid } = await h.client.from("members").insert({ household_id: h.householdId, display_name: "Riley", role: "child", kind: "person", color: "#3a5f86", avatar_emoji: "🦊" }).select("id").single();
  await h.client.from("chores").insert({ household_id: h.householdId, title: "Feed the fish", emoji: "🐟", assignee_member_id: kid!.id, frequency: "daily", start_date: todayNY(), requires_approval: false, points: 3 });
  await login(page, h.email, h.password);
  const { screen, context } = await pairDisplay(page, browser);

  await screen.getByRole("button", { name: "Who's here?" }).click();
  await screen.getByRole("dialog").getByRole("button", { name: /Riley/ }).click();
  await screen.waitForURL(/\/home$/);
  const kidHome = screen.getByTestId("kid-home");
  await expect(kidHome.getByRole("heading", { name: "Hi Riley!" })).toBeVisible();
  await expect(kidHome).toContainText("1 job to do today");
  // A short menu: no Family, Settings or Intercom.
  const nav = screen.getByRole("navigation", { name: "Main" }).first();
  await expect(nav.getByRole("link", { name: "Chores" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Settings" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Family" })).toHaveCount(0);

  await kidHome.getByTestId("chore-Feed the fish").getByRole("button", { name: "Done" }).click();
  await expect(kidHome).toContainText("All your jobs are done", { timeout: 15_000 });
  await expect(kidHome.getByLabel("3 points")).toBeVisible();

  // A grown-up turns the simple view off for Riley.
  await page.goto("/family");
  await page.getByRole("button", { name: "Edit Riley" }).click();
  await page.getByRole("dialog").getByLabel("Simple kids' view").selectOption("off");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await screen.goto("/home");
  await expect(screen.getByTestId("kid-home")).toHaveCount(0);
  await expect(screen.getByRole("heading", { level: 1 })).toContainText("Riley");
  expect(consoleErrors).toEqual([]);
  await context.close();
});
