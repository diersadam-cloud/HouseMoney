import { describe, expect, it } from "vitest";
import { addDaysYmd, weekDays, weekStart } from "@/lib/meals/week";

describe("meal week helpers", () => {
  it("finds the week start for Sunday- and Monday-start weeks", () => {
    expect(weekStart("2026-12-09", 0)).toBe("2026-12-06"); // Wed -> Sun
    expect(weekStart("2026-12-09", 1)).toBe("2026-12-07"); // Wed -> Mon
    expect(weekStart("2026-12-06", 1)).toBe("2026-11-30"); // Sun -> previous Mon
    expect(weekStart("2026-12-07", 1)).toBe("2026-12-07");
  });
  it("crosses months, years and DST weekends without drifting", () => {
    expect(addDaysYmd("2026-12-30", 3)).toBe("2027-01-02");
    expect(weekDays("2027-03-08").at(-1)).toBe("2027-03-14");
    expect(addDaysYmd("2026-11-01", -1)).toBe("2026-10-31");
  });
});
