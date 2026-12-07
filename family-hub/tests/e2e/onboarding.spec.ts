import { test, expect } from "./fixtures";
import { randomUUID } from "node:crypto";

test("a new administrator signs up, onboards and lands on a real dashboard", async ({ page, consoleErrors }) => {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(`e2e-signup-${randomUUID().slice(0, 8)}@example.test`);
  await page.getByLabel("Password").fill("a-long-test-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/onboarding/);
  await page.getByLabel("Household name").fill("The Okafor Family");
  await page.getByLabel("Your name").fill("Ada");
  await page.getByLabel("Time zone").selectOption("America/Chicago");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Where is home?" })).toBeVisible();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page.getByRole("heading", { name: "Who lives here?" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Tobi");
  await page.getByLabel("Birthday").fill("2017-03-02");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByText("Tobi")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "You're all set" })).toBeVisible();
  await page.getByRole("button", { name: "Go to my dashboard" }).click();
  await page.waitForURL(/\/home/);
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening|night), Ada/ })).toBeVisible();
  await expect(page.getByText("Nothing scheduled today")).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
