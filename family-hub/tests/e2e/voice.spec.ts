import { test, expect, makeHousehold, login, admin, pairDisplay } from "./fixtures";

const todayNY = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(new Date());

// Typed commands go through the same path as recognised speech (the headless browser has no microphone).
test("voice commands on a wall display: lists, chores, announcements, timers, navigation", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  const { data: kid } = await h.client.from("members").insert({ household_id: h.householdId, display_name: "Riley", role: "child", kind: "person", color: "#3a5f86" }).select("id").single();
  await h.client.from("chores").insert({ household_id: h.householdId, title: "Feed the dog", assignee_member_id: kid!.id, frequency: "daily", start_date: todayNY(), requires_approval: false, points: 5 });
  await h.client.from("lists").insert({ household_id: h.householdId, name: "Groceries", kind: "grocery", visibility: "household" });
  await login(page, h.email, h.password);
  const { screen } = await pairDisplay(page, browser);

  await screen.getByRole("button", { name: "Voice" }).click();
  const panel = screen.getByTestId("voice-panel");
  const say = async (cmd: string, reply: string | RegExp) => {
    await panel.getByLabel("Command", { exact: true }).fill(cmd);
    await panel.getByRole("button", { name: "Send command" }).click();
    await expect(panel.getByTestId("voice-reply")).toHaveText(reply);
  };
  await say("Add milk, eggs and bread to the grocery list", "Added milk, eggs and bread to Groceries.");
  await say("we're out of milk", "milk is already on Groceries.");
  await say("what's on the grocery list", "On Groceries: Milk, Eggs and Bread.");
  await say("what chores does Riley have", "Riley still has Feed the dog.");
  await say("I finished feed the dog", "Who finished it? Say, for example: Riley finished feed the dog.");
  await say("Riley finished feed the dog", "Marked Feed the dog done. Nice work!");
  await say("what chores does Riley have", "All of Riley's chores are done today.");
  await say("what's for dinner", "Nothing is planned for today yet.");
  await say("announce dinner is ready", "Announcing to everyone.");
  await say("turn on the kitchen light", "I couldn't find kitchen light.");
  await say("the weather is lovely", /^Sorry, I don't know how to do that yet\./);

  const { data: done } = await admin.from("chore_completions").select("member_id,status").eq("household_id", h.householdId);
  expect(done).toEqual([{ member_id: kid!.id, status: "approved" }]);
  const { data: ann } = await admin.from("announcements").select("text,target_all").eq("household_id", h.householdId);
  expect(ann).toEqual([{ text: "dinner is ready", target_all: true }]);

  await say("set a tea timer for 3 seconds", "Tea timer set for 3 seconds.");
  const timer = screen.getByTestId("voice-timer");
  await expect(timer).toContainText("tea");
  await expect(timer).toContainText("done!", { timeout: 10_000 });
  // Timers survive a reload (they're kept on the device).
  await screen.reload();
  await expect(screen.getByTestId("voice-timer")).toContainText("done!");
  await screen.getByRole("button", { name: "Dismiss tea timer" }).click();
  await expect(screen.getByTestId("voice-timer")).toHaveCount(0);

  await screen.getByRole("button", { name: "Voice" }).click();
  await screen.getByTestId("voice-panel").getByLabel("Command", { exact: true }).fill("show the calendar");
  await screen.getByTestId("voice-panel").getByRole("button", { name: "Send command" }).click();
  await screen.waitForURL(/\/calendar$/);
  expect(consoleErrors).toEqual([]);
});
