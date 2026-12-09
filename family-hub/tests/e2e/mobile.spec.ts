import { test, expect, makeHousehold, login } from "./fixtures";

test("phone layout: bottom navigation, calendar agenda and settings are usable", async ({ page, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  const nav = page.getByRole("navigation").last();
  await expect(nav.getByRole("link", { name: /Calendar/ })).toBeVisible();
  await nav.getByRole("link", { name: /Calendar/ }).click();
  await page.waitForURL(/\/calendar/);
  await page.getByRole("button", { name: "New event" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("What").fill("Library books due");
  await dialog.getByLabel("All day").check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/calendar?view=agenda");
  await expect(page.getByText("Library books due")).toBeVisible();
  // No horizontal overflow on a phone.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  // Other module pages fit a phone too.
  for (const path of ["/chores", "/meals", "/lists", "/intercom"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(1);
  }
  await nav.getByRole("link", { name: /More/ }).click();
  await page.waitForURL(/\/more/);
  await page.getByRole("main").getByRole("link", { name: /Settings/ }).click();
  await page.waitForURL(/\/settings/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
