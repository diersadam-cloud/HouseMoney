import { beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { addLogin, newHousehold, pairDevice, signIn, type DB } from "./helpers";
import { choreDueOn, type ChoreFrequency } from "@/lib/chores/schedule";

const todayIn = (tz: string, offset = 0) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offset * 86400_000));

describe("chore schedule parity (SQL app.chore_due_on ↔ src/lib/chores/schedule.ts)", () => {
  it("agrees over 14 months for every frequency", async () => {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      const cases: [ChoreFrequency, number[], string][] = [["once", [], "2026-01-31"], ["daily", [], "2026-01-31"], ["weekly", [0, 3, 6], "2026-01-31"], ["monthly", [], "2026-01-31"], ["monthly", [], "2026-03-15"]];
      for (const [frequency, weekdays, start] of cases) {
        const { rows } = await client.query(
          "select d::date::text as d, app.chore_due_on($1, $2::smallint[], $3::date, d::date) as v from generate_series($3::date - 3, $3::date + 760, interval '1 day') d",
          [frequency, weekdays, start]);
        for (const r of rows) expect(r.v, `${frequency} ${start} ${r.d}`).toBe(choreDueOn({ frequency, weekdays, start_date: start }, r.d));
      }
    } finally {
      await client.end();
    }
  });
});

describe("chores, points and rewards", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let teen: Awaited<ReturnType<typeof addLogin>>;
  let guest: Awaited<ReturnType<typeof addLogin>>;
  let display: Awaited<ReturnType<typeof pairDevice>>;
  let kidAtDisplay: DB;
  let kidId: string;
  let other: Awaited<ReturnType<typeof newHousehold>>;

  const chore = async (fields: Record<string, unknown>) => {
    const { data, error } = await h.owner.client.from("chores")
      .insert({ household_id: h.householdId, title: "test-chore", frequency: "daily", start_date: todayIn("America/New_York", -30), ...fields } as never)
      .select("id").single();
    if (error) throw error;
    return (data as { id: string }).id;
  };
  const balance = async (member: string) =>
    Number(((await h.owner.client.rpc("chore_points", { p_household_id: h.householdId })).data ?? []).find((p) => p.member_id === member)?.balance ?? 0);
  const status = async (id: string) => (await h.owner.client.from("chore_completions").select("status").eq("id", id).single()).data?.status;

  beforeAll(async () => {
    h = await newHousehold("chores");
    teen = await addLogin(h.owner.client, h.householdId, "teen");
    guest = await addLogin(h.owner.client, h.householdId, "guest");
    display = await pairDevice(h.owner.client, h.householdId, "test-Kitchen");
    other = await newHousehold("chores-other");
    kidId = (await h.owner.client.from("members").insert({ household_id: h.householdId, role: "child", display_name: "test-Kid" }).select("id").single()).data!.id;
    const s = await display.client.rpc("start_profile_session", { p_member_id: kidId });
    kidAtDisplay = await signIn(display.email, display.password, { "x-fh-profile": s.data![0]!.token });
  });

  it("only chores:create can define chores; everyone in the household can see them", async () => {
    expect((await teen.client.from("chores").insert({ household_id: h.householdId, title: "test-x" } as never)).error).not.toBeNull();
    const id = await chore({ title: "test-Visible" });
    for (const c of [teen.client, display.client, kidAtDisplay]) expect((await c.from("chores").select("id").eq("id", id)).data).toHaveLength(1);
    expect((await guest.client.from("chores").select("id").eq("id", id)).data).toEqual([]); // guests have no chores access by default
    expect((await other.owner.client.from("chores").select("id").eq("id", id)).data).toEqual([]);
    expect((await h.owner.client.from("chores").insert({ household_id: h.householdId, title: "test-x", assignee_member_id: other.ownerMemberId } as never)).error?.message).toMatch(/assignee/);
    expect((await h.owner.client.from("chores").insert({ household_id: h.householdId, title: "test-x", frequency: "weekly", weekdays: [] } as never)).error?.message).toMatch(/at least one day/);
  });

  it("kids mark their own chores; approval earns points; rejections can be redone", async () => {
    const id = await chore({ title: "test-Feed the dog", points: 5, assignee_member_id: kidId });
    const { data: c1, error } = await kidAtDisplay.rpc("complete_chore", { p_chore_id: id });
    expect(error).toBeNull();
    expect(await status(c1!)).toBe("pending");
    expect(await balance(kidId)).toBe(0);
    expect((await kidAtDisplay.rpc("complete_chore", { p_chore_id: id })).error?.message).toMatch(/Already done/);
    // Kids can't approve; the owner can.
    expect((await kidAtDisplay.rpc("review_chore_completion", { p_completion_id: c1!, p_approve: true })).error).not.toBeNull();
    expect((await h.owner.client.rpc("review_chore_completion", { p_completion_id: c1!, p_approve: false })).error).toBeNull();
    const { data: c2 } = await kidAtDisplay.rpc("complete_chore", { p_chore_id: id });
    await h.owner.client.rpc("review_chore_completion", { p_completion_id: c2!, p_approve: true });
    expect(await balance(kidId)).toBe(5);
    // Approved completions can't be undone by the kid.
    expect((await kidAtDisplay.rpc("undo_chore_completion", { p_completion_id: c2! })).error).not.toBeNull();
  });

  it("people can't mark someone else's chores; a shared display can mark for the assignee", async () => {
    const id = await chore({ title: "test-Dishes", points: 3, assignee_member_id: kidId });
    expect((await teen.client.rpc("complete_chore", { p_chore_id: id })).error?.message).toMatch(/assigned to someone else/);
    const anyone = await chore({ title: "test-Take out bins", points: 2 });
    expect((await teen.client.rpc("complete_chore", { p_chore_id: anyone, p_member_id: kidId })).error?.message).toMatch(/your own/);
    // Display without a profile: marks for the assignee (pending), and can undo its own mark.
    const { data: c, error } = await display.client.rpc("complete_chore", { p_chore_id: id });
    expect(error).toBeNull();
    const row = (await h.owner.client.from("chore_completions").select("member_id,status,marked_by_device").eq("id", c!).single()).data;
    expect(row).toEqual({ member_id: kidId, status: "pending", marked_by_device: display.deviceId });
    expect((await display.client.rpc("undo_chore_completion", { p_completion_id: c! })).error).toBeNull();
    // For an "anyone" chore the display must say who did it.
    expect((await display.client.rpc("complete_chore", { p_chore_id: anyone })).error?.message).toMatch(/Choose who/);
    // Guests can't mark anything.
    expect((await guest.client.rpc("complete_chore", { p_chore_id: anyone })).error).not.toBeNull();
  });

  it("chores without approval count immediately; adults marking for kids are approved", async () => {
    const quick = await chore({ title: "test-Make bed", points: 1, requires_approval: false });
    const { data: t } = await teen.client.rpc("complete_chore", { p_chore_id: quick });
    expect(await status(t!)).toBe("approved");
    const helped = await chore({ title: "test-Homework", points: 4, assignee_member_id: kidId });
    const { data: a } = await h.owner.client.rpc("complete_chore", { p_chore_id: helped });
    expect(await status(a!)).toBe("approved");
  });

  it("only today and the past week, and only on days the chore is due", async () => {
    const id = await chore({ title: "test-Weekly", frequency: "once", start_date: todayIn("America/New_York", -2) });
    expect((await h.owner.client.rpc("complete_chore", { p_chore_id: id })).error?.message).toMatch(/isn't due/);
    expect((await h.owner.client.rpc("complete_chore", { p_chore_id: id, p_date: todayIn("America/New_York", -2) })).error).toBeNull();
    const daily = await chore({ title: "test-Daily" });
    expect((await h.owner.client.rpc("complete_chore", { p_chore_id: daily, p_date: todayIn("America/New_York", 1) })).error?.message).toMatch(/past week/);
    expect((await h.owner.client.rpc("complete_chore", { p_chore_id: daily, p_date: todayIn("America/New_York", -8) })).error?.message).toMatch(/past week/);
    await h.owner.client.from("chores").update({ active: false }).eq("id", daily);
    expect((await h.owner.client.rpc("complete_chore", { p_chore_id: daily })).error?.message).toMatch(/paused/);
  });

  it("rewards: requests hold points, can't overspend, need a profile; managers approve", async () => {
    const before = await balance(kidId);
    expect(before).toBeGreaterThanOrEqual(9); // 5 (dog) + 4 (homework)
    expect((await kidAtDisplay.from("rewards").insert({ household_id: h.householdId, title: "test-x", cost: 1 })).error).not.toBeNull();
    const { data: movie } = await h.owner.client.from("rewards").insert({ household_id: h.householdId, title: "test-Movie night", cost: 6 }).select("id").single();
    const { data: r1, error } = await kidAtDisplay.rpc("request_reward", { p_reward_id: movie!.id });
    expect(error).toBeNull();
    expect(await balance(kidId)).toBe(before - 6); // held while pending
    expect((await kidAtDisplay.rpc("request_reward", { p_reward_id: movie!.id })).error?.message).toMatch(/Not enough points/);
    expect((await display.client.rpc("request_reward", { p_reward_id: movie!.id, p_member_id: kidId })).error?.message).toMatch(/profile/);
    expect((await teen.client.rpc("request_reward", { p_reward_id: movie!.id, p_member_id: kidId })).error).not.toBeNull();
    // Rejecting releases the points; approving keeps them spent.
    expect((await h.owner.client.rpc("review_reward_redemption", { p_redemption_id: r1!, p_approve: false })).error).toBeNull();
    expect(await balance(kidId)).toBe(before);
    const { data: r2 } = await kidAtDisplay.rpc("request_reward", { p_reward_id: movie!.id });
    await h.owner.client.rpc("review_reward_redemption", { p_redemption_id: r2!, p_approve: true });
    expect(await balance(kidId)).toBe(before - 6);
    expect((await h.owner.client.rpc("review_reward_redemption", { p_redemption_id: r2!, p_approve: false })).error?.message).toMatch(/Already reviewed/);
    // Other households see nothing.
    expect((await other.owner.client.rpc("chore_points", { p_household_id: h.householdId })).error).not.toBeNull();
    expect((await other.owner.client.from("reward_redemptions").select("id").eq("household_id", h.householdId)).data).toEqual([]);
  });

  it("completions and redemptions can't be written directly", async () => {
    const id = await chore({ title: "test-Direct" });
    const bad = await teen.client.from("chore_completions").insert({ chore_id: id, household_id: h.householdId, member_id: teen.memberId, occurrence_date: todayIn("America/New_York"), status: "approved", points: 999 } as never);
    expect(bad.error).not.toBeNull();
    expect((await h.owner.client.from("reward_redemptions").update({ status: "approved" } as never).eq("household_id", h.householdId)).error).not.toBeNull();
  });
});
