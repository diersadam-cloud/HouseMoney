import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { isLimited, recordFailure } from "@/lib/security/rate-limit";

describe("failure-only limiter (pairing)", () => {
  it("successes don't count; failures lock out after the limit until the window ends", () => {
    const key = `t:${Math.random()}`;
    for (let i = 0; i < 50; i++) expect(isLimited(key, 10).limited).toBe(false); // checking alone never counts
    for (let i = 0; i < 9; i++) recordFailure(key, 60_000);
    expect(isLimited(key, 10).limited).toBe(false);
    recordFailure(key, 60_000);
    expect(isLimited(key, 10)).toMatchObject({ limited: true });
    expect(isLimited(key, 10).retryAfterMs).toBeGreaterThan(0);
  });
});
