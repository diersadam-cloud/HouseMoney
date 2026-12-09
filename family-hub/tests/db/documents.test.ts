import { describe, expect, it } from "vitest";
import { addLogin, admin, newHousehold, pairDevice } from "./helpers";

describe("documents", () => {
  it("adults-only documents are hidden from teens and displays; file columns are server-only; storage is closed to API roles", async () => {
    const h = await newHousehold("docs");
    const teen = await addLogin(h.owner.client, h.householdId, "teen");
    const display = await pairDevice(h.owner.client, h.householdId);
    const ins = (c: typeof teen.client, title: string, visibility = "household") => c.from("documents").insert({ household_id: h.householdId, title, visibility, category: "warranty" }).select("id").single();
    const shared = await ins(h.owner.client, "[TEST] Dishwasher");
    const secret = await ins(h.owner.client, "[TEST] Passport", "adults");
    expect(shared.error).toBeNull();
    expect(secret.error).toBeNull();
    expect((await ins(teen.client, "[TEST] teen adults-only", "adults")).error).not.toBeNull();
    const titles = async (c: typeof teen.client) => ((await c.from("documents").select("title").eq("household_id", h.householdId).order("title")).data ?? []).map((d) => d.title);
    expect(await titles(h.owner.client)).toEqual(["[TEST] Dishwasher", "[TEST] Passport"]);
    expect(await titles(teen.client)).toEqual(["[TEST] Dishwasher"]);
    expect(await titles(display.client)).toEqual(["[TEST] Dishwasher"]);
    expect((await teen.client.from("documents").delete().eq("id", shared.data!.id).select("id")).data).toEqual([]);
    expect((await h.owner.client.from("documents").update({ file_path: "other-hh/x.pdf" } as never).eq("id", shared.data!.id)).error).not.toBeNull();

    const key = `${h.householdId}/documents/${shared.data!.id}.pdf`;
    expect((await admin.storage.from("household-files").upload(key, new TextEncoder().encode("%PDF-1.4 test"), { contentType: "application/pdf" })).error).toBeNull();
    expect((await h.owner.client.storage.from("household-files").download(key)).error).not.toBeNull();
    expect((await h.owner.client.storage.from("household-files").upload(`${h.householdId}/x.pdf`, new TextEncoder().encode("%PDF-"), { contentType: "application/pdf" })).error).not.toBeNull();
    expect((await admin.storage.from("household-files").upload(`${h.householdId}/x.html`, new TextEncoder().encode("<html>"), { contentType: "text/html" })).error).not.toBeNull();
    await admin.storage.from("household-files").remove([key]);
  });

  it("reminds adults (once) before a warranty ends", async () => {
    const h = await newHousehold("docs-remind");
    const adult = await addLogin(h.owner.client, h.householdId, "adult");
    const teen = await addLogin(h.owner.client, h.householdId, "teen");
    const soon = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);
    const later = new Date(Date.now() + 200 * 86400_000).toISOString().slice(0, 10);
    await h.owner.client.from("documents").insert([
      { household_id: h.householdId, title: "[TEST] TV warranty", category: "warranty", expires_on: soon, remind_days_before: 30 },
      { household_id: h.householdId, title: "[TEST] Far away", category: "warranty", expires_on: later, remind_days_before: 30 },
    ]);
    await admin.rpc("run_document_reminders");
    await admin.rpc("run_document_reminders");
    const { data } = await admin.from("notifications").select("member_id,title").eq("household_id", h.householdId).eq("category", "documents");
    const to = (data ?? []).map((n) => n.member_id).sort();
    expect(to).toEqual([adult.memberId, h.ownerMemberId].sort());
    expect(to).not.toContain(teen.memberId);
    expect(data![0]!.title).toBe("Expiring soon: [TEST] TV warranty");
    expect((await h.owner.client.rpc("run_document_reminders" as never)).error).not.toBeNull();
  });
});
