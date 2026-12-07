import { describe, it, expect, beforeAll } from "vitest";
import { randomBytes } from "node:crypto";
import { encryptSecret, decryptSecret } from "@/lib/security/crypto";

beforeAll(() => {
  process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

describe("secret envelope", () => {
  it("round-trips and never contains plaintext", () => {
    const env = encryptSecret('{"refresh_token":"abc"}', "integration:1");
    expect(env).not.toContain("abc");
    expect(decryptSecret(env, "integration:1")).toBe('{"refresh_token":"abc"}');
  });
  it("rejects swapped records (associated data) and tampering", () => {
    const env = encryptSecret("secret", "integration:1");
    expect(() => decryptSecret(env, "integration:2")).toThrow();
    const parts = env.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join("."), "integration:1")).toThrow();
  });
});
