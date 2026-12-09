import { describe, expect, it } from "vitest";
import { addLogin, newHousehold } from "./helpers";

describe("allowance and point adjustments", () => {
  it("bonuses/penalties change points; conversion uses the rate and needs enough points; only managers write", async () => {
    const h = await newHousehold("allowance");
    const teen = await addLogin(h.owner.client, h.householdId, "teen");
    const pts = async () => Number(((await h.owner.client.rpc("chore_points", { p_household_id: h.householdId })).data ?? []).find((p) => p.member_id === teen.memberId)?.balance);
    expect((await h.owner.client.rpc("adjust_points", { p_member_id: teen.memberId, p_points: 30, p_reason: "Helped with groceries" })).error).toBeNull();
    expect((await h.owner.client.rpc("adjust_points", { p_member_id: teen.memberId, p_points: -5, p_reason: "Left bike out" })).error).toBeNull();
    expect(await pts()).toBe(25);
    expect((await teen.client.rpc("adjust_points", { p_member_id: teen.memberId, p_points: 100, p_reason: "nice try" })).error).not.toBeNull();

    expect((await h.owner.client.rpc("convert_points", { p_member_id: teen.memberId, p_points: 10, p_kind: "money" })).error?.message).toMatch(/rate/);
    await h.owner.client.from("allowance_settings").upsert({ household_id: h.householdId, money_per_point: 0.1, minutes_per_point: 5 });
    expect((await h.owner.client.rpc("convert_points", { p_member_id: teen.memberId, p_points: 10, p_kind: "money" })).data).toBe(1);
    expect((await h.owner.client.rpc("convert_points", { p_member_id: teen.memberId, p_points: 6, p_kind: "screen_time" })).data).toBe(30);
    expect(await pts()).toBe(9);
    expect((await h.owner.client.rpc("convert_points", { p_member_id: teen.memberId, p_points: 10, p_kind: "money" })).error?.message).toMatch(/Not enough/);
    expect((await h.owner.client.rpc("record_allowance", { p_member_id: teen.memberId, p_kind: "screen_time", p_amount: -20, p_note: "Saturday games" })).error).toBeNull();
    const { data: ledger } = await teen.client.from("allowance_ledger").select("kind,amount,points").eq("member_id", teen.memberId).order("created_at");
    expect(ledger).toEqual([{ kind: "money", amount: 1, points: 10 }, { kind: "screen_time", amount: 30, points: 6 }, { kind: "screen_time", amount: -20, points: null }]);
    expect((await teen.client.from("allowance_ledger").insert({ household_id: h.householdId, member_id: teen.memberId, kind: "money", amount: 999 } as never)).error).not.toBeNull();
    expect((await teen.client.from("allowance_settings").update({ money_per_point: 100 }).eq("household_id", h.householdId).select("household_id")).data).toEqual([]);
  });
});
