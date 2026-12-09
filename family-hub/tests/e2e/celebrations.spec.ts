import { test, expect, makeHousehold, login, admin, pairDisplay } from "./fixtures";

const todayNY = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

test("birthday takeover on the display and confetti when every chore is done", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  const today = todayNY();
  const born = `${Number(today.slice(0, 4)) - 9}${today.slice(4)}`;
  const { data: kid } = await h.client.from("members").insert({ household_id: h.householdId, display_name: "Riley", role: "child", kind: "person", color: "#3a5f86", birthday: born }).select("id").single();
  await h.client.from("chores").insert({ household_id: h.householdId, title: "Make bed", assignee_member_id: kid!.id, frequency: "daily", start_date: today, requires_approval: false });
  const { data: layout } = await admin.from("dashboard_layouts").select("id").eq("household_id", h.householdId).eq("is_default", true).single();
  await admin.from("dashboard_widgets").insert({ household_id: h.householdId, layout_id: layout!.id, widget_type: "chores", col_span: 6, row_span: 4, position: 99 });
  await login(page, h.email, h.password);
  const { screen, context } = await pairDisplay(page, browser);

  const party = screen.getByRole("dialog", { name: "Birthday" });
  await expect(party).toContainText("Happy birthday, Riley!");
  await expect(party).toContainText("Riley is 9 today");
  await expect(screen.getByTestId("confetti")).toBeAttached();
  await party.getByRole("button", { name: "Close" }).click();
  await screen.reload();
  await expect(screen.getByText("Happy birthday, Riley!")).toBeVisible(); // banner stays all day
  await expect(party).toBeHidden(); // takeover only once per day

  // Finishing the last chore of the day celebrates on the chores page.
  await page.goto("/chores");
  await page.getByTestId("chore-Make bed").getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Every chore is done today" })).toBeVisible();
  await expect(page.getByTestId("confetti")).toBeAttached();
  expect(consoleErrors).toEqual([]);
  await context.close();
});
