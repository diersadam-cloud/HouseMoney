import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type DB = SupabaseClient<Database>;
export interface PushTarget { endpoint: string; keys: { p256dh: string; auth: string } }
/** Sends one encrypted push. Resolves with the push service's status code, or throws with `statusCode`. */
export type PushSender = (target: PushTarget, payload: string) => Promise<{ statusCode: number }>;

export function vapidConfig(env: NodeJS.ProcessEnv = process.env) {
  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, privateKey = env.VAPID_PRIVATE_KEY, subject = env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

export function webPushSender(cfg: NonNullable<ReturnType<typeof vapidConfig>>): PushSender {
  return (target, payload) => webpush.sendNotification(target, payload, { vapidDetails: cfg, TTL: 60 * 60 * 12, urgency: "normal" });
}

// Categories people can switch off per device. Anything else is always delivered.
export const PUSH_CATEGORIES = { reminder: "Event reminders", intercom: "Intercom messages", chores: "Chores and reward approvals", maintenance: "House maintenance", test: "Test notifications" } as const;
const ADULT = new Set(["owner", "admin", "adult"]);

export function pushPayload(n: { id: string; title: string; body: string | null; link: string | null; sensitive: boolean; category: string; priority: string }) {
  // Lock screens are visible to anyone nearby: sensitive notifications say only that there is one.
  return JSON.stringify(n.sensitive
    ? { title: "Private reminder", body: "Open Family Hub to see it.", url: "/notifications", tag: n.id }
    : { title: n.title, body: n.body ?? "", url: n.link ?? "/notifications", tag: n.id, urgent: n.priority === "urgent" });
}

/**
 * Delivers one notification to every subscribed device of the people it's for.
 * Gone subscriptions (404/410) are disabled; others are disabled after 5 failures in a row.
 */
export async function deliverPush(admin: DB, notificationId: string, send: PushSender | null, now = new Date()): Promise<string> {
  const { data: n } = await admin.from("notifications").select("id,household_id,member_id,category,priority,title,body,link,sensitive,expires_at").eq("id", notificationId).maybeSingle();
  if (!n) return "notification gone";
  const record = (status: "sent" | "failed" | "skipped", lastError: string | null) =>
    admin.from("notification_deliveries").upsert({ notification_id: n.id, household_id: n.household_id, channel: "web_push", status, last_error: lastError, delivered_at: status === "sent" ? now.toISOString() : null }, { onConflict: "notification_id,channel" });
  if (n.expires_at && new Date(n.expires_at) < now) { await record("skipped", "expired before delivery"); return "expired"; }

  let q = admin.from("push_subscriptions").select("id,endpoint,p256dh,auth,categories,failure_count, members!inner(id,role,is_active)").eq("household_id", n.household_id).is("disabled_at", null).eq("members.is_active", true);
  if (n.member_id) q = q.eq("member_id", n.member_id);
  const { data: subs } = await q;
  const targets = (subs ?? []).filter((s) => (!n.sensitive || ADULT.has(s.members.role)) && (!(n.category in PUSH_CATEGORIES) || s.categories.includes(n.category)));
  if (!targets.length) { await record("skipped", "no subscribed devices"); return "no devices"; }
  if (!send) { await record("skipped", "push not configured (VAPID keys missing)"); return "not configured"; }

  const payload = pushPayload(n);
  let ok = 0, failed = 0;
  let lastError: string | null = null;
  for (const s of targets) {
    try {
      await send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
      ok++;
      await admin.from("push_subscriptions").update({ last_success_at: now.toISOString(), failure_count: 0 }).eq("id", s.id);
    } catch (e) {
      failed++;
      const code = (e as { statusCode?: number }).statusCode;
      lastError = `push service ${code ?? "error"}: ${(e as Error).message}`.slice(0, 500);
      const gone = code === 404 || code === 410;
      await admin.from("push_subscriptions").update({ failure_count: s.failure_count + 1, disabled_at: gone || s.failure_count + 1 >= 5 ? now.toISOString() : null }).eq("id", s.id);
    }
  }
  await record(ok ? "sent" : "failed", ok ? null : lastError);
  return `${ok} sent, ${failed} failed`;
}
