import { test, expect, makeHousehold, login } from "./fixtures";

test("theme presets and seasonal decorations", async ({ page, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  await page.goto("/settings/household");
  await page.getByRole("group", { name: "Themes" }).getByRole("button", { name: "Lake" }).click();
  await page.getByLabel("Seasonal decorations").selectOption("spring");
  await page.getByRole("button", { name: "Save look" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  const { data } = await h.client.from("households").select("settings").eq("id", h.householdId).single();
  expect((data!.settings as { appearance: Record<string, unknown> }).appearance).toMatchObject({ accent: "#3a5f86", background: "#eef1f0", seasonal: "spring" });
  await page.goto("/home");
  await expect(page.getByTestId("season-spring")).toBeAttached();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim())).toBe("#3a5f86");
  expect(consoleErrors).toEqual([]);
});
