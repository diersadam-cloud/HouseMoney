import { describe, expect, it } from "vitest";
import { addLogin, newHousehold } from "./helpers";

describe("pantry", () => {
  it("ticking groceries stocks the pantry; running low goes back on the list once", async () => {
    const h = await newHousehold("pantry");
    const guest = await addLogin(h.owner.client, h.householdId, "guest");
    const { data: list } = await h.owner.client.from("lists").insert({ household_id: h.householdId, name: "Groceries", kind: "grocery" }).select("id").single();
    const { data: todo } = await h.owner.client.from("lists").insert({ household_id: h.householdId, name: "Jobs", kind: "todo" }).select("id").single();
    const { data: milk } = await h.owner.client.from("list_items").insert({ list_id: list!.id, household_id: h.householdId, title: "Milk", quantity: "2 L", category: "Dairy" }).select("id").single();
    const { data: job } = await h.owner.client.from("list_items").insert({ list_id: todo!.id, household_id: h.householdId, title: "Mow lawn" }).select("id").single();
    await h.owner.client.from("list_items").update({ done_at: new Date().toISOString() }).in("id", [milk!.id, job!.id]);
    const names = async () => ((await h.owner.client.from("pantry_items").select("name,quantity,low").eq("household_id", h.householdId)).data ?? []);
    expect(await names()).toEqual([{ name: "Milk", quantity: "2 L", low: false }]); // to-do items don't stock the pantry

    const add = (names: string[], low = false) => h.owner.client.rpc("add_to_grocery_list", { p_household_id: h.householdId, p_list_id: list!.id, p_names: names, p_mark_low: low });
    expect((await add(["milk"], true)).data).toBe(1);
    expect((await add(["Milk", "MILK"], true)).data).toBe(0); // already open on the list
    expect((await names())[0]!.low).toBe(true);
    const { data: again } = await h.owner.client.from("list_items").select("id,category").eq("list_id", list!.id).is("done_at", null).single();
    expect(again!.category).toBe("Dairy"); // aisle remembered from the pantry
    await h.owner.client.from("list_items").update({ done_at: new Date().toISOString() }).eq("id", again!.id);
    expect((await names())[0]!.low).toBe(false); // restocked

    expect((await guest.client.from("pantry_items").select("name").eq("household_id", h.householdId)).data).toHaveLength(1); // guests can look
    expect((await guest.client.from("pantry_items").insert({ household_id: h.householdId, name: "Chips" })).error).not.toBeNull();
    expect((await guest.client.rpc("add_to_grocery_list", { p_household_id: h.householdId, p_list_id: list!.id, p_names: ["chips"] })).error).not.toBeNull();
    const other = await newHousehold("pantry-other");
    expect((await other.owner.client.from("pantry_items").select("id").eq("household_id", h.householdId)).data).toEqual([]);
  });
});
