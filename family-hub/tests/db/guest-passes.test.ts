import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { addLogin, admin, newHousehold } from "./helpers";

// Tokens are unique per run (the stored hash is unique across all households).
const run = Math.random().toString(36).slice(2);
const hash = (t: string) => createHash("sha256").update(`${run}:${t}`).digest("hex");

describe("guest passes", () => {
  it("show only chosen info, stop at expiry or when turned off, and are adults-only to manage", async () => {
    const h = await newHousehold("guests");
    const teen = await addLogin(h.owner.client, h.householdId, "teen");
    await h.owner.client.from("members").insert({ household_id: h.householdId, display_name: "test-Kid", role: "child", allergies: ["peanuts"], birthday: "2019-05-01" });
    await h.owner.client.from("house_info").upsert({ household_id: h.householdId, emergency_contacts: [{ name: "Mom", relation: "Mom", phone: "+1 555 0100" }], wifi_name: "Home", wifi_password: "s3cret", notes: "Lights out at 8" });
    expect((await teen.client.from("house_info").select("wifi_password").eq("household_id", h.householdId)).data).toEqual([]); // teens can't read the Wi-Fi password in the app
    expect((await teen.client.rpc("create_guest_pass", { p_household_id: h.householdId, p_label: "x", p_hours: 2, p_include: {} as never, p_token_hash: hash("t-teen") })).error).not.toBeNull();

    const { data: id, error: createErr } = await h.owner.client.rpc("create_guest_pass", { p_household_id: h.householdId, p_label: "Sam", p_hours: 3, p_include: { contacts: true, kids: true, wifi: false, notes: true, schedule: false, meals: false } as never, p_token_hash: hash("token-abc") });
    expect(createErr).toBeNull();
    expect((await h.owner.client.rpc("create_guest_pass", { p_household_id: h.householdId, p_label: "x", p_hours: 500, p_include: {} as never, p_token_hash: hash("t2") })).error?.message).toMatch(/7 days/);
    const view = (await admin.rpc("guest_pass_view", { p_token_hash: hash("token-abc") })).data as Record<string, unknown>;
    expect(view).toMatchObject({ label: "Sam", contacts: [{ name: "Mom", phone: "+1 555 0100" }], notes: "Lights out at 8" });
    expect(view.wifi).toBeUndefined(); // not chosen
    expect(view.people).toEqual(expect.arrayContaining([expect.objectContaining({ name: "test-Kid", allergies: ["peanuts"], age: expect.any(Number) }), expect.objectContaining({ name: "teen" })])); // children and teens, not adults
    expect((await admin.rpc("guest_pass_view", { p_token_hash: hash("wrong") })).data).toBeNull();
    // The token is never stored or readable; guests can't call the view directly.
    expect((await h.owner.client.from("guest_passes").select("token_hash")).error).not.toBeNull();
    expect((await teen.client.rpc("guest_pass_view" as never, { p_token_hash: hash("token-abc") } as never)).error).not.toBeNull();

    expect((await h.owner.client.rpc("revoke_guest_pass", { p_id: id! })).error).toBeNull();
    expect((await admin.rpc("guest_pass_view", { p_token_hash: hash("token-abc") })).data).toBeNull();
    const { data: id2 } = await h.owner.client.rpc("create_guest_pass", { p_household_id: h.householdId, p_label: "Later", p_hours: 1, p_include: {} as never, p_token_hash: hash("token-exp") });
    expect((await admin.from("guest_passes").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", id2!)).error).toBeNull();
    expect((await admin.rpc("guest_pass_view", { p_token_hash: hash("token-exp") })).data).toBeNull();
  });
});
