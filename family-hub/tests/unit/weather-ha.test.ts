import { describe, expect, it } from "vitest";
import { describeCondition } from "@/lib/weather/codes";

describe("Home Assistant weather conditions", () => {
  it("maps every documented condition to a label and icon", () => {
    for (const c of ["sunny", "clear-night", "partlycloudy", "cloudy", "fog", "rainy", "pouring", "lightning", "lightning-rainy", "snowy", "snowy-rainy", "hail", "windy", "windy-variant", "exceptional"]) {
      expect(describeCondition(c).label).not.toBe("Unknown");
    }
    expect(describeCondition("clear-night").icon).toBe("moon");
    expect(describeCondition("something-new")).toEqual({ label: "something new", icon: "cloud" });
    expect(describeCondition(null).label).toBe("Unknown");
  });
});
