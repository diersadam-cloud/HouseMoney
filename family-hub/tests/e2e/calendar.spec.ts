import { test, expect, makeHousehold, login } from "./fixtures";

test("create a recurring event, see it in views, edit one occurrence, and get a conflict warning", async ({ page, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  await page.goto("/calendar?view=week");
  await page.getByRole("button", { name: "New event" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("What").fill("Soccer practice");
  await dialog.getByLabel("Starts").fill("2027-01-05T17:00");
  await dialog.getByLabel("Ends").fill("2027-01-05T18:30");
  await dialog.getByLabel("Repeat").selectOption("weekly");
  await dialog.getByLabel("Ends", { exact: true }).last().selectOption("count").catch(() => {});
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/calendar?view=agenda&date=2027-01-01");
  await expect(page.getByText("Soccer practice")).toHaveCount(4); // Jan 5, 12, 19, 26 within 30 days

  // Edit just the second occurrence
  await page.getByText("Soccer practice").nth(1).click();
  await page.getByRole("dialog").getByLabel("What").fill("Soccer — away game");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Soccer — away game")).toHaveCount(1);
  await expect(page.getByText("Soccer practice")).toHaveCount(3);

  // Overlapping event for the same person warns about the conflict
  await page.goto("/calendar?view=day&date=2027-01-05");
  await page.getByRole("button", { name: "New event" }).click();
  const d2 = page.getByRole("dialog");
  await d2.getByLabel("What").fill("Dentist");
  await d2.getByLabel("Starts").fill("2027-01-05T17:30");
  await d2.getByLabel("Ends").fill("2027-01-05T18:00");
  await expect(d2.getByText("Scheduling conflict")).toBeVisible();
  await d2.getByRole("button", { name: "Save" }).click();
  await expect(d2).toBeHidden();
  await expect(page.getByRole("button", { name: /Dentist/ })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
