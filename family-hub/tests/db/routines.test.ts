import { beforeAll, describe, expect, it } from "vitest";
import { addLogin, newHousehold, pairDevice, signIn, type DB } from "./helpers";

describe("routines", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let teen: Awaited<ReturnType<typeof addLogin>>;
  let display: Awaited<ReturnType<typeof pairDevice>>;
  let kidAtDisplay: DB;
  let kidId: string;
  let routineId: string;
  let steps: string[];

  const points = async (m: string) => Number(((await h.owner.client.rpc("chore_points", { p_household_id: h.householdId })).data ?? []).find((p) => p.member_id === m)?.balance ?? 0);

  beforeAll(async () => {
    h = await newHousehold("routines");
    teen = await addLogin(h.owner.client, h.householdId, "teen");
    display = await pairDevice(h.owner.client, h.householdId, "test-Hall");
    kidId = (await h.owner.client.from("members").insert({ household_id: h.householdId, role: "child", display_name: "test-Kid" }).select("id").single()).data!.id;
    const s = await display.client.rpc("start_profile_session", { p_member_id: kidId });
    kidAtDisplay = await signIn(display.email, display.password, { "x-fh-profile": s.data![0]!.token });
    const { data: r, error } = await h.owner.client.from("routines").insert({ household_id: h.householdId, member_id: kidId, title: "test-Morning", bonus_points: 3 }).select("id").single();
    if (error) throw error;
    routineId = r.id;
    const { data: st } = await h.owner.client.from("routine_steps").insert(["Brush teeth", "Get dressed", "Backpack"].map((title, position) => ({ routine_id: r.id, household_id: h.householdId, title, position }))).select("id,position");
    steps = st!.sort((a, b) => a.position - b.position).map((x) => x.id);
  });

  it("only chores:create defines routines; steps follow the routine's household", async () => {
    expect((await teen.client.from("routines").insert({ household_id: h.householdId, member_id: teen.memberId, title: "test-x" })).error).not.toBeNull();
    const other = await newHousehold("routines-other");
    expect((await other.owner.client.from("routines").select("id").eq("id", routineId)).data).toEqual([]);
    expect((await h.owner.client.from("routines").insert({ household_id: h.householdId, member_id: other.ownerMemberId, title: "test-x" })).error?.message).toMatch(/Unknown person/);
  });

  it("finishing every step awards the bonus once; unticking takes it back", async () => {
    expect((await kidAtDisplay.rpc("check_routine_step", { p_step_id: steps[0]! })).data).toBe(false);
    expect((await display.client.rpc("check_routine_step", { p_step_id: steps[1]! })).data).toBe(false); // shared display, no profile
    expect(await points(kidId)).toBe(0);
    expect((await kidAtDisplay.rpc("check_routine_step", { p_step_id: steps[2]! })).data).toBe(true);
    expect(await points(kidId)).toBe(3);
    // Ticking an already-ticked step again changes nothing.
    await kidAtDisplay.rpc("check_routine_step", { p_step_id: steps[2]! });
    expect(await points(kidId)).toBe(3);
    await kidAtDisplay.rpc("check_routine_step", { p_step_id: steps[1]!, p_checked: false });
    expect(await points(kidId)).toBe(0);
    await kidAtDisplay.rpc("check_routine_step", { p_step_id: steps[1]! });
    expect(await points(kidId)).toBe(3);
  });

  it("other people can't tick someone else's routine; paused routines can't be ticked", async () => {
    expect((await teen.client.rpc("check_routine_step", { p_step_id: steps[0]!, p_checked: false })).error?.message).toMatch(/someone else/);
    await h.owner.client.from("routines").update({ active: false }).eq("id", routineId);
    expect((await kidAtDisplay.rpc("check_routine_step", { p_step_id: steps[0]! })).error?.message).toMatch(/paused/);
    await h.owner.client.from("routines").update({ active: true }).eq("id", routineId);
    // Direct writes to checks/completions are impossible.
    expect((await kidAtDisplay.from("routine_completions").insert({ routine_id: routineId, household_id: h.householdId, member_id: kidId, date: "2026-01-01", points: 999 } as never)).error).not.toBeNull();
  });
});
