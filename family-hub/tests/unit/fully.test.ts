import { describe, expect, it } from "vitest";
import { buildFullyRequest, normalizeFullyUrl, pickDeviceInfo, FullyRemoteError } from "@/lib/devices/fully-remote";
import { brightnessPercent, brightnessRaw } from "@/lib/devices/fully";

describe("Fully Kiosk Remote Admin", () => {
  it("normalizes tablet addresses (default port 2323)", () => {
    expect(normalizeFullyUrl("192.168.1.31")).toBe("http://192.168.1.31:2323");
    expect(normalizeFullyUrl("http://kitchen-tablet.home.arpa:2323/")).toBe("http://kitchen-tablet.home.arpa:2323");
    expect(normalizeFullyUrl("https://kitchen.home.arpa:2323")).toBe("https://kitchen.home.arpa:2323");
    for (const bad of ["ftp://x", "http://u:p@10.0.0.2:2323", "http://10.0.0.2:2323/cmd?x=1"]) expect(() => normalizeFullyUrl(bad)).toThrow(FullyRemoteError);
  });
  it("builds documented REST calls with token or password auth", () => {
    expect(buildFullyRequest("http://10.0.0.2:2323", "getDeviceInfo", { kind: "token", secret: "abc" })).toEqual({ url: "http://10.0.0.2:2323/getDeviceInfo?type=json", headers: { authorization: "Bearer abc" } });
    expect(buildFullyRequest("http://10.0.0.2:2323", "screenOn", { kind: "password", secret: "08 15&x" })).toEqual({ url: "http://10.0.0.2:2323/screenOn?type=json&password=08+15%26x", headers: {} });
  });
  it("keeps only simple, non-secret device info", () => {
    expect(pickDeviceInfo({ batteryLevel: 87, isPlugged: true, deviceModel: "onn. 10", nested: { a: 1 }, remoteAdminPassword: "x", apiToken: "y", huge: "z".repeat(500) }))
      .toEqual({ batteryLevel: 87, isPlugged: true, deviceModel: "onn. 10" });
    expect(pickDeviceInfo(null)).toEqual({});
  });
});

describe("Fully JavaScript interface scales", () => {
  it("converts brightness between Fully's 0–255 and percent", () => {
    expect(brightnessPercent(255)).toBe(100);
    expect(brightnessPercent(128)).toBe(50);
    expect(brightnessPercent(0.5)).toBe(50);
    expect(brightnessPercent(-1)).toBeNull();
    expect(brightnessRaw(100)).toBe(255);
    expect(brightnessRaw(0)).toBe(1);
  });
});
