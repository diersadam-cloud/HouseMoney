import { describe, expect, it } from "vitest";
import { choreDueOn, describeSchedule } from "@/lib/chores/schedule";

describe("choreDueOn", () => {
  it("never before the start date", () => {
    expect(choreDueOn({ frequency: "daily", weekdays: [], start_date: "2026-12-10" }, "2026-12-09")).toBe(false);
    expect(choreDueOn({ frequency: "daily", weekdays: [], start_date: "2026-12-10" }, "2026-12-10")).toBe(true);
  });
  it("once is due only on its date", () => {
    const c = { frequency: "once" as const, weekdays: [], start_date: "2026-12-10" };
    expect(choreDueOn(c, "2026-12-10")).toBe(true);
    expect(choreDueOn(c, "2026-12-11")).toBe(false);
  });
  it("weekly uses weekdays (0 = Sunday)", () => {
    const c = { frequency: "weekly" as const, weekdays: [1, 3], start_date: "2026-12-01" };
    expect(choreDueOn(c, "2026-12-07")).toBe(true); // Monday
    expect(choreDueOn(c, "2026-12-09")).toBe(true); // Wednesday
    expect(choreDueOn(c, "2026-12-08")).toBe(false);
  });
  it("monthly clamps the 31st to the end of shorter months, including leap Februaries", () => {
    const c = { frequency: "monthly" as const, weekdays: [], start_date: "2026-01-31" };
    expect(choreDueOn(c, "2026-02-28")).toBe(true);
    expect(choreDueOn(c, "2026-04-30")).toBe(true);
    expect(choreDueOn(c, "2026-05-30")).toBe(false);
    expect(choreDueOn(c, "2026-05-31")).toBe(true);
    expect(choreDueOn(c, "2028-02-29")).toBe(true);
    expect(choreDueOn(c, "2028-02-28")).toBe(false);
  });
  it("describes schedules", () => {
    expect(describeSchedule({ frequency: "weekly", weekdays: [3, 1], start_date: "2026-01-01" })).toBe("Every Mon, Wed");
    expect(describeSchedule({ frequency: "monthly", weekdays: [], start_date: "2026-01-15" })).toBe("Monthly on day 15");
  });
});
