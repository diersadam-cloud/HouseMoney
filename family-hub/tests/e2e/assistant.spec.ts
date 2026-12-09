import { test, expect, makeHousehold, login, admin } from "./fixtures";
import { startFakeAnthropic } from "../fixtures/fake-anthropic";

// Runs against a scripted TEST DOUBLE of the Messages API (ANTHROPIC_BASE_URL); no real model is called.
test("assistant answers from household data and asks before changing anything", async ({ page, consoleErrors }) => {
  const fake = await startFakeAnthropic();
  try {
    const h = await makeHousehold();
    const { data: list } = await h.client.from("lists").insert({ household_id: h.householdId, name: "Groceries", kind: "grocery", visibility: "household" }).select("id").single();
    await h.client.from("list_items").insert({ list_id: list!.id, household_id: h.householdId, title: "Milk", position: 1 });
    await login(page, h.email, h.password);
    await page.goto("/assistant");
    test.skip(await page.getByText("The assistant isn't set up yet").isVisible(), "Start the app with ANTHROPIC_API_KEY and ANTHROPIC_BASE_URL=http://127.0.0.1:55990 to run this test.");
    const chat = page.getByTestId("assistant-chat");
    const msg = chat.getByLabel("Message");

    await msg.fill("What's on the grocery list?");
    await chat.getByRole("button", { name: "Send" }).click();
    await expect(chat.getByTestId("msg-assistant").last()).toHaveText("Groceries: Milk");

    await msg.fill("Add bread please");
    await chat.getByRole("button", { name: "Send" }).click();
    const pending = chat.getByTestId("assistant-pending");
    await expect(pending).toContainText("Add bread to the grocery list");
    expect((await admin.from("list_items").select("title").eq("list_id", list!.id)).data).toHaveLength(1);
    await pending.getByRole("button", { name: "No" }).click();
    await expect(chat.getByTestId("msg-assistant").last()).toHaveText("Okay, I didn't add anything.");

    await msg.fill("Add bread please");
    await chat.getByRole("button", { name: "Send" }).click();
    await chat.getByTestId("assistant-pending").getByRole("button", { name: "Yes, do it" }).click();
    await expect(chat.getByTestId("msg-assistant").last()).toHaveText("Added bread to Groceries.");
    expect((await admin.from("list_items").select("title,source").eq("list_id", list!.id).order("position")).data).toEqual([{ title: "Milk", source: null }, { title: "bread", source: "assistant" }]);

    // Requests carried the configured model, effort, refusal fallback and the household context — and replayed history unchanged.
    const first = fake.requests[0]!;
    expect(first.body).toMatchObject({ model: "claude-opus-5-5", output_config: { effort: "medium" }, fallbacks: "default" });
    expect(String(first.headers["anthropic-beta"])).toContain("server-side-fallback-2026-07-01");
    expect(JSON.stringify((first.body.messages as unknown[])[0])).toContain("[Context: today is");
    const lastReq = fake.requests[fake.requests.length - 1]!.body.messages as unknown[];
    expect(lastReq.slice(0, 2)).toEqual((fake.requests[1]!.body.messages as unknown[]).slice(0, 2));

    // The transcript survives a reload; the chat is listed; usage was counted; the action was audited.
    await page.reload();
    await expect(page.getByTestId("msg-user")).toHaveCount(3);
    await expect(page.getByRole("navigation", { name: "Recent chats" })).toContainText("What's on the grocery list?");
    const { data: usage } = await admin.from("assistant_usage").select("requests").eq("household_id", h.householdId).single();
    expect(usage!.requests).toBe(fake.requests.length);
    const { data: audit } = await admin.from("audit_logs").select("details").eq("household_id", h.householdId).eq("action", "assistant.action");
    expect(audit).toEqual([{ details: { done: ["Add bread to the grocery list"] } }]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await fake.close();
  }
});
