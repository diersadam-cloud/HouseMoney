import { test, expect, makeHousehold, login, admin } from "./fixtures";

test("set up chores, tick them off on a wall display, approve, and spend points", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  const { data: kid } = await h.client.from("members").insert({ household_id: h.householdId, display_name: "Riley", role: "child", kind: "person", color: "#3a5f86" }).select("id").single();
  await login(page, h.email, h.password);

  // Owner creates an assigned chore, an "anyone" chore, and a reward.
  await page.goto("/chores");
  await page.getByRole("link", { name: /Manage chores/ }).click();
  for (const [title, who, pts] of [["Feed the dog", "Riley", "5"], ["Take out bins", "", "3"]] as const) {
    await page.getByRole("button", { name: "New chore" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.getByLabel("Chore").fill(title);
    if (who) await dlg.getByLabel("Who").selectOption({ label: who });
    await dlg.getByLabel("Points", { exact: true }).fill(pts);
    await dlg.getByRole("button", { name: "Add chore" }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByText(title)).toBeVisible();
  }
  await page.getByRole("button", { name: "New reward" }).click();
  await page.getByRole("dialog").getByLabel("Reward").fill("Pick the movie");
  await page.getByRole("dialog").getByLabel("Cost in points").fill("6");
  await page.getByRole("dialog").getByRole("button", { name: "Add reward" }).click();
  await expect(page.getByText("Pick the movie")).toBeVisible();

  // Put the Chores widget on the default dashboard and pair a display.
  const { data: layout } = await admin.from("dashboard_layouts").select("id").eq("household_id", h.householdId).eq("is_default", true).single();
  await admin.from("dashboard_widgets").insert({ household_id: h.householdId, layout_id: layout!.id, widget_type: "chores", col_span: 6, row_span: 4, position: 99 });
  await page.goto("/settings/devices");
  await page.getByRole("button", { name: "Pair a display" }).click();
  await page.getByLabel("Display name").fill("Kitchen");
  await page.getByRole("button", { name: "Create code" }).click();
  const code = (await page.getByTestId("pairing-code").textContent())!.replace("-", "");
  const kiosk = await browser.newContext();
  const screen = await kiosk.newPage();
  await screen.goto("/pair");
  await screen.getByLabel("Pairing code").fill(code);
  await screen.getByRole("button", { name: "Pair display" }).click();
  await screen.waitForURL(/\/display$/);

  // On the display: the assigned chore goes straight to "waiting"; the shared one asks who did it.
  const dog = screen.getByTestId("chore-Feed the dog · Riley");
  await dog.getByRole("button", { name: "Done" }).click();
  await expect(dog.getByText(/waiting for a grown-up/)).toBeVisible();
  const bins = screen.getByTestId("chore-Take out bins");
  await bins.getByRole("button", { name: "Done" }).click();
  await bins.getByRole("group", { name: "Who did it?" }).getByRole("button", { name: /Riley/ }).click();
  await expect(bins.getByText(/Riley — waiting/)).toBeVisible();

  // Owner approves both; Riley has 8 points and gets the movie (6).
  await page.goto("/chores");
  await page.getByRole("button", { name: "Approve Feed the dog by Riley" }).click();
  await expect(page.getByRole("button", { name: "Approve Feed the dog by Riley" })).toBeHidden();
  await page.getByRole("button", { name: "Approve Take out bins by Riley" }).click();
  await expect(page.getByText("Nothing waiting for approval.")).toBeVisible();
  await expect(page.getByTestId("points").getByText("8")).toBeVisible();
  await page.getByLabel("For").selectOption({ label: "Riley (8)" });
  await page.getByRole("button", { name: "Get Pick the movie" }).click();
  await expect(page.getByTestId("points").getByText("2")).toBeVisible();

  // The display shows both chores as done.
  await screen.reload();
  await expect(screen.getByTestId("chore-Feed the dog · Riley").getByLabel("Done")).toBeVisible();

  const { data: ledger } = await admin.from("chore_completions").select("status,member_id").eq("household_id", h.householdId);
  expect(ledger).toEqual(expect.arrayContaining([{ status: "approved", member_id: kid!.id }, { status: "approved", member_id: kid!.id }]));
  expect(consoleErrors).toEqual([]);
  await kiosk.close();
});
