import { beforeAll, describe, expect, it } from "vitest";
import { addLogin, newHousehold, pairDevice } from "./helpers";

describe("lists", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let adult: Awaited<ReturnType<typeof addLogin>>;
  let teen: Awaited<ReturnType<typeof addLogin>>;
  let guest: Awaited<ReturnType<typeof addLogin>>;
  let display: Awaited<ReturnType<typeof pairDevice>>;
  let other: Awaited<ReturnType<typeof newHousehold>>;
  let groceries: string, gifts: string, mine: string;

  beforeAll(async () => {
    h = await newHousehold("lists");
    adult = await addLogin(h.owner.client, h.householdId, "adult");
    teen = await addLogin(h.owner.client, h.householdId, "teen");
    guest = await addLogin(h.owner.client, h.householdId, "guest");
    display = await pairDevice(h.owner.client, h.householdId, "test-Hall");
    other = await newHousehold("lists-other");
    const mk = async (name: string, kind: string, visibility: string, c = h.owner.client) => {
      const { data, error } = await c.from("lists").insert({ household_id: h.householdId, name, kind, visibility }).select("id,owner_member_id,created_by_member").single();
      if (error) throw error;
      return data;
    };
    groceries = (await mk("test-Groceries", "grocery", "household")).id;
    gifts = (await mk("test-Gift ideas", "todo", "adults")).id;
    const p = await mk("test-My stuff", "todo", "private", teen.client);
    expect(p.owner_member_id).toBe(teen.memberId);
    expect(p.created_by_member).toBe(teen.memberId);
    mine = p.id;
  });

  const names = async (c: typeof h.owner.client) =>
    ((await c.from("lists").select("name").eq("household_id", h.householdId).order("name")).data ?? []).map((l) => l.name);

  it("visibility: household for all, adults for adults, private for the owner only", async () => {
    expect(await names(h.owner.client)).toEqual(["test-Gift ideas", "test-Groceries"]);
    expect(await names(adult.client)).toEqual(["test-Gift ideas", "test-Groceries"]);
    expect(await names(teen.client)).toEqual(["test-Groceries", "test-My stuff"]);
    expect(await names(guest.client)).toEqual(["test-Groceries"]);
    expect(await names(display.client)).toEqual(["test-Groceries"]);
    expect(await names(other.owner.client)).toEqual([]);
  });

  it("children of the role matrix: who can add, tick off and remove items", async () => {
    const add = (c: typeof h.owner.client, list: string, title: string) => c.from("list_items").insert({ list_id: list, household_id: h.householdId, title }).select("id,household_id,created_by_member").single();
    const milk = await add(teen.client, groceries, "test-Milk");
    expect(milk.error).toBeNull();
    expect(milk.data!.household_id).toBe(h.householdId);
    expect(milk.data!.created_by_member).toBe(teen.memberId);
    expect((await add(display.client, groceries, "test-Eggs")).error).toBeNull(); // displays have lists:edit
    // A forged household id is replaced with the list's own.
    const forged = await teen.client.from("list_items").insert({ list_id: groceries, household_id: other.householdId, title: "test-Forged" }).select("household_id").single();
    expect(forged.data?.household_id).toBe(h.householdId);
    expect((await add(guest.client, groceries, "test-Chips")).error).not.toBeNull();
    expect((await add(teen.client, gifts, "test-Peek")).error).not.toBeNull(); // can't see adults list
    expect((await add(other.owner.client, groceries, "test-x")).error).not.toBeNull();

    // Ticking off records who did it; it can't be forged.
    const { data: done } = await adult.client.from("list_items").update({ done_at: new Date().toISOString() }).eq("id", milk.data!.id).select("done_by_member").single();
    expect(done!.done_by_member).toBe(adult.memberId);
    const { data: undone } = await teen.client.from("list_items").update({ done_at: null }).eq("id", milk.data!.id).select("done_by_member").single();
    expect(undone!.done_by_member).toBeNull();
    expect((await teen.client.from("list_items").update({ done_by_member: adult.memberId } as never).eq("id", milk.data!.id)).error).not.toBeNull();

    // Items can't be moved into a list the user can't see, or into another household.
    expect((await teen.client.from("list_items").update({ list_id: gifts }).eq("id", milk.data!.id).select("id")).data ?? []).toEqual([]);
    expect((await h.owner.client.from("list_items").update({ household_id: other.householdId } as never).eq("id", milk.data!.id)).error).not.toBeNull();
    // Assignees must be people in this household.
    expect((await h.owner.client.from("list_items").update({ assignee_member_id: other.ownerMemberId }).eq("id", milk.data!.id)).error?.message).toMatch(/assignee/);
    expect((await h.owner.client.from("list_items").update({ assignee_member_id: teen.memberId }).eq("id", milk.data!.id)).error).toBeNull();
  });

  it("only the owner or someone with lists:delete can rename, share or delete a list", async () => {
    expect((await teen.client.from("lists").update({ name: "test-Renamed" }).eq("id", groceries).select("id")).data).toEqual([]);
    expect((await adult.client.from("lists").update({ name: "test-Groceries" }).eq("id", groceries).select("id")).data).toHaveLength(1);
    expect((await teen.client.from("lists").update({ name: "test-Mine" }).eq("id", mine).select("id")).data).toHaveLength(1);
    // Can't make someone else's shared list private to yourself unless admin.
    expect((await adult.client.from("lists").update({ visibility: "private" }).eq("id", groceries)).error?.message).toMatch(/your own/);
    // Display without a profile can't create lists (no acting member).
    expect((await display.client.from("lists").insert({ household_id: h.householdId, name: "test-x" })).error).not.toBeNull();
    expect((await teen.client.from("lists").delete().eq("id", groceries).select("id")).data).toEqual([]);
    expect((await teen.client.from("lists").delete().eq("id", mine).select("id")).data).toHaveLength(1);
  });
});
