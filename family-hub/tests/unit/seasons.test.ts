import { describe, expect, it } from "vitest";
import { activeSeason, seasonFor } from "@/lib/theme/seasons";

describe("seasons", () => {
  it("uses meteorological seasons, flipped in the southern hemisphere", () => {
    expect(seasonFor("2026-12-09", 40.7)).toBe("winter");
    expect(seasonFor("2026-04-01", 40.7)).toBe("spring");
    expect(seasonFor("2026-07-04", null)).toBe("summer");
    expect(seasonFor("2026-10-31", 51.5)).toBe("autumn");
    expect(seasonFor("2026-12-09", -33.9)).toBe("summer"); // Sydney
    expect(seasonFor("2026-04-01", -33.9)).toBe("autumn");
  });
  it("respects off and fixed settings", () => {
    expect(activeSeason("off", "2026-12-09", 40)).toBeNull();
    expect(activeSeason("spring", "2026-12-09", 40)).toBe("spring");
    expect(activeSeason("auto", "2026-12-09", 40)).toBe("winter");
  });
});
