import { describe, expect, it } from "vitest";
import pg from "pg";
import { admin, newHousehold } from "./helpers";

const day = (offset: number) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + offset * 86400_000));

describe("chore streaks", () => {
  it("counts consecutive fully-done days, ignores empty days, and doesn't break on an unfinished today", async () => {
    const h = await newHousehold("streaks");
    const kid = (await h.owner.client.from("members").insert({ household_id: h.householdId, role: "child", display_name: "test-Kid" }).select("id").single()).data!.id;
    const { data: chore } = await h.owner.client.from("chores").insert({ household_id: h.householdId, title: "test-Feed fish", assignee_member_id: kid, frequency: "weekly", weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: day(-20) }).select("id").single();
    // created_at is protected by a trigger; backdate it directly (test-only, local database).
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    try {
      await db.query("set session_replication_role = replica");
      await db.query("update public.chores set created_at = now() - interval '20 days' where id = $1", [chore!.id]);
    } finally { await db.end(); }
    const done = (offsets: number[]) => admin.from("chore_completions").insert(offsets.map((o) => ({ chore_id: chore!.id, household_id: h.householdId, member_id: kid, occurrence_date: day(o), status: "approved", points: 1 })));
    // Days -12..-8 done (5 in a row), -7 missed, -3..-1 done.
    await done([-12, -11, -10, -9, -8, -6, -5, -4, -3, -2, -1].filter((o) => o !== -6 && o !== -5 && o !== -4));
    const streak = async () => (await h.owner.client.rpc("chore_streaks", { p_household_id: h.householdId })).data!.find((s) => s.member_id === kid)!;
    expect(await streak()).toEqual({ member_id: kid, current_streak: 3, best_streak: 5 });
    // Finishing today extends the streak.
    await done([0]);
    expect((await streak()).current_streak).toBe(4);
    // Other households can't read it.
    const other = await newHousehold("streaks-other");
    expect((await other.owner.client.rpc("chore_streaks", { p_household_id: h.householdId })).error).not.toBeNull();
  });
});
