import { beforeAll, describe, expect, it } from "vitest";
import { addLogin, admin, newHousehold, pairDevice } from "./helpers";
import { handlers } from "@/lib/jobs/handlers";

const day = (offset: number) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offset * 86400_000));

describe("home maintenance", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let adult: Awaited<ReturnType<typeof addLogin>>;
  let teen: Awaited<ReturnType<typeof addLogin>>;
  let filter: string;

  beforeAll(async () => {
    h = await newHousehold("maint");
    adult = await addLogin(h.owner.client, h.householdId, "adult");
    teen = await addLogin(h.owner.client, h.householdId, "teen");
    const { data, error } = await adult.client.from("maintenance_tasks").insert({ household_id: h.householdId, title: "test-Furnace filter", interval_days: 90, next_due: day(2), area: "Basement" }).select("id").single();
    if (error) throw error;
    filter = data.id;
  });

  it("teens and displays can see the schedule but not change it; other households see nothing", async () => {
    const d = await pairDevice(h.owner.client, h.householdId, "test-Hall");
    for (const c of [teen.client, d.client]) expect((await c.from("maintenance_tasks").select("id").eq("id", filter)).data).toHaveLength(1);
    expect((await teen.client.rpc("complete_maintenance", { p_task_id: filter })).error).not.toBeNull();
    expect((await teen.client.from("maintenance_tasks").insert({ household_id: h.householdId, title: "test-x", next_due: day(1) })).error).not.toBeNull();
    const other = await newHousehold("maint-other");
    expect((await other.owner.client.from("maintenance_tasks").select("id").eq("id", filter)).data).toEqual([]);
  });

  it("reminds adults before it's due (once), then again when overdue", async () => {
    const run = () => handlers["maintenance.reminders"]!({}, { admin, fetcher: fetch, now: () => new Date() }, { household_id: null, id: 0 });
    await run();
    const notes = async () => (await admin.from("notifications").select("member_id,title,priority").eq("household_id", h.householdId).eq("category", "maintenance").order("title")).data!;
    const first = await notes();
    expect(first.map((n) => n.member_id).sort()).toEqual([adult.memberId, h.ownerMemberId].sort()); // adults who can edit, not the teen
    expect(first[0]!.title).toBe("Coming up: test-Furnace filter");
    await run();
    expect(await notes()).toHaveLength(2); // deduped
    await admin.from("maintenance_tasks").update({ next_due: day(-1) }).eq("id", filter);
    await run();
    expect((await notes()).filter((n) => n.title.startsWith("Overdue")).map((n) => n.priority)).toEqual(["high", "high"]);
  });

  it("completing logs it and schedules the next one; one-off tasks finish", async () => {
    const { data: next, error } = await adult.client.rpc("complete_maintenance", { p_task_id: filter, p_notes: "MERV 11", p_cost_cents: 1899 });
    expect(error).toBeNull();
    expect(next).toBe(new Date(Date.parse(`${day(0)}T12:00:00Z`) + 90 * 86400_000).toISOString().slice(0, 10));
    const { data: log } = await h.owner.client.from("maintenance_logs").select("done_by_member,notes,cost_cents").eq("task_id", filter).single();
    expect(log).toEqual({ done_by_member: adult.memberId, notes: "MERV 11", cost_cents: 1899 });
    const { data: once } = await adult.client.from("maintenance_tasks").insert({ household_id: h.householdId, title: "test-Clean gutters", next_due: day(0) }).select("id").single();
    await adult.client.rpc("complete_maintenance", { p_task_id: once!.id });
    expect((await adult.client.from("maintenance_tasks").select("active").eq("id", once!.id).single()).data!.active).toBe(false);
    expect((await adult.client.rpc("complete_maintenance", { p_task_id: filter, p_done_on: day(3) })).error?.message).toMatch(/future/);
  });
});
