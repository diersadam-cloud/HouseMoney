import { describe, expect, it } from "vitest";
import { createECDH, randomBytes } from "node:crypto";
import webpush from "web-push";
import { pushPayload, vapidConfig } from "@/lib/push/deliver";

describe("push payloads", () => {
  it("hides sensitive content on lock screens", () => {
    const n = { id: "n1", title: "Therapy 3pm", body: "Dr. Lee", link: "/calendar", sensitive: true, category: "reminder", priority: "normal" };
    expect(JSON.parse(pushPayload(n))).toEqual({ title: "Private reminder", body: "Open Family Hub to see it.", url: "/notifications", tag: "n1" });
    expect(JSON.parse(pushPayload({ ...n, sensitive: false }))).toMatchObject({ title: "Therapy 3pm", body: "Dr. Lee", url: "/calendar" });
  });
  it("only configures when all three VAPID settings exist", () => {
    expect(vapidConfig({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(vapidConfig({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: "a", VAPID_PRIVATE_KEY: "b", VAPID_SUBJECT: "mailto:x@y.z" } as unknown as NodeJS.ProcessEnv)).not.toBeNull();
  });
  it("builds a real encrypted, VAPID-signed request for a browser subscription", () => {
    const keys = webpush.generateVAPIDKeys();
    const client = createECDH("prime256v1"); client.generateKeys();
    const sub = { endpoint: "https://push.example.test/abc", keys: { p256dh: client.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") } };
    const req = webpush.generateRequestDetails(sub, pushPayload({ id: "n", title: "Hi", body: "there", link: null, sensitive: false, category: "test", priority: "normal" }),
      { vapidDetails: { subject: "mailto:dev@example.test", publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 60 });
    expect(req.endpoint).toBe(sub.endpoint);
    expect(req.headers["Content-Encoding"]).toBe("aes128gcm");
    expect(String(req.headers.Authorization)).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
    expect((req.body as Buffer).length).toBeGreaterThan(100); // ciphertext, not the plain JSON
    expect((req.body as Buffer).includes(Buffer.from("there"))).toBe(false);
  });
});
