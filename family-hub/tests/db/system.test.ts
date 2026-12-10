import { describe, expect, it } from "vitest";
import { addLogin, admin, newHousehold, pairDevice } from "./helpers";

describe("server monitoring tables", () => {
  it("errors are de-duplicated; only owners/admins read monitoring data; only the server writes it", async () => {
    const h = await newHousehold("sys");
    const adult = await addLogin(h.owner.client, h.householdId, "adult");
    const display = await pairDevice(h.owner.client, h.householdId);
    const fp = `test-${crypto.randomUUID().slice(0, 8)}`;
    for (let i = 0; i < 3; i++) await admin.rpc("record_app_error", { p_source: "client", p_fingerprint: fp, p_message: `[TEST] boom ${i}`, p_detail: {}, p_path: "/home", p_household_id: h.householdId });
    const { data: mine } = await h.owner.client.from("app_errors").select("message,occurrences").eq("fingerprint", fp).single();
    expect(mine).toEqual({ message: "[TEST] boom 2", occurrences: 3 });
    expect((await adult.client.from("app_errors").select("id").eq("fingerprint", fp)).data).toEqual([]);
    expect((await display.client.from("app_errors").select("id").eq("fingerprint", fp)).data).toEqual([]);
    expect((await h.owner.client.rpc("record_app_error", { p_source: "client", p_fingerprint: "x", p_message: "x", p_detail: {}, p_path: "/", p_household_id: h.householdId })).error).not.toBeNull();
    expect((await h.owner.client.from("system_backups").insert({ status: "succeeded" } as never)).error).not.toBeNull();
    expect((await h.owner.client.rpc("system_storage_stats")).data?.[0]?.database_bytes).toBeGreaterThan(0);
    expect((await adult.client.rpc("system_storage_stats")).error).not.toBeNull();
    await admin.from("app_errors").delete().eq("fingerprint", fp);
  });
});
