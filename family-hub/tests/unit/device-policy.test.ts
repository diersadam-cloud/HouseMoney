import { describe, expect, it } from "vitest";
import { announcementAllowed, DEFAULT_POLICY, resolvePolicy, targetBrightness, targetVolume } from "@/lib/devices/policy";

const at = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

describe("device policy", () => {
  it("merges household defaults with device overrides and drops invalid sections", () => {
    const p = resolvePolicy({ volume: { level: 40, max: 80 }, screen: { brightness: 50 } }, { volume: { level: 70 }, screen: { brightness: "loud" } });
    expect(p.volume).toMatchObject({ level: 70, max: 80, min: 0 });
    expect(p.screen.brightness).toBe(DEFAULT_POLICY.screen.brightness); // invalid device value -> section falls back
    expect(resolvePolicy(null, undefined)).toEqual(DEFAULT_POLICY);
  });
  it("targets the scheduled level, the night level, and clamps to min/max", () => {
    const p = resolvePolicy({ volume: { level: 50, min: 10, max: 70, schedule: [{ time: "07:00", level: 90 }, { time: "18:00", level: 40 }], night: { enabled: true, level: 5, start: "21:00", end: "06:30" } } }, {});
    expect(targetVolume(p, at("08:00"))).toMatchObject({ level: 70, reason: "scheduled at 07:00" }); // 90 clamped to max
    expect(targetVolume(p, at("19:00")).level).toBe(40);
    expect(targetVolume(p, at("23:30"))).toMatchObject({ level: 10, reason: "night level" }); // 5 clamped to min
    expect(targetVolume(p, at("06:45")).level).toBe(40); // before the first entry: yesterday's last
  });
  it("dims and warms the screen at night", () => {
    const p = resolvePolicy({ screen: { brightness: 80, night: { enabled: true, brightness: 10, start: "21:00", end: "06:30" } } }, {});
    expect(targetBrightness(p, at("12:00"))).toEqual({ level: 80, warm: false, night: false });
    expect(targetBrightness(p, at("22:00"))).toEqual({ level: 10, warm: true, night: true });
  });
  it("holds announcements during quiet hours unless urgent", () => {
    const p = resolvePolicy({ announcements: { quietStart: "21:30", quietEnd: "07:00" } }, {});
    expect(announcementAllowed(p, at("22:00"), "normal")).toBe(false);
    expect(announcementAllowed(p, at("22:00"), "urgent")).toBe(true);
    expect(announcementAllowed(p, at("12:00"), "low")).toBe(true);
  });
});
