"use client";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BellRing, Smartphone, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/field";
import { removePushSubscription, savePushSubscription, sendTestPush, setPushCategories } from "@/modules/push/actions";

export interface DeviceSub { id: string; user_agent: string | null; categories: string[]; created_at: string; last_success_at: string | null; failure_count: number; disabled_at: string | null }

const b64ToBytes = (b64: string) => {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const describeUA = (ua: string | null) => {
  if (!ua) return "Unknown browser";
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${br} on ${os}`;
};

export function PushSettings({ vapidKey, subs, categories }: { vapidKey: string | null; subs: DeviceSub[]; categories: Record<string, string> }) {
  const router = useRouter();
  const [support, setSupport] = useState<"checking" | "ok" | "unsupported" | "ios-install">("checking");
  const [perm, setPerm] = useState<NotificationPermission | "unknown">("unknown");
  const [msg, setMsg] = useState<{ tone: "ok" | "danger" | "info"; text: string }>();
  const [pending, start] = useTransition();

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches;
    const ios = /iPhone|iPad/.test(navigator.userAgent);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection runs once in the browser
    setSupport(!("serviceWorker" in navigator) || !("PushManager" in window) ? (ios && !standalone ? "ios-install" : "unsupported") : "ok");
    if ("Notification" in window) setPerm(Notification.permission);
  }, []);

  const enable = () => start(async () => {
    try {
      const p = await Notification.requestPermission();
      setPerm(p);
      if (p !== "granted") { setMsg({ tone: "danger", text: "Notifications are blocked for this site. Allow them in the browser's site settings, then try again." }); return; }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vapidKey!) });
      const j = sub.toJSON();
      const r = await savePushSubscription({ endpoint: j.endpoint, keys: j.keys, userAgent: navigator.userAgent });
      setMsg(r.error ? { tone: "danger", text: r.error } : { tone: "ok", text: "This device will get notifications." });
      router.refresh();
    } catch (e) {
      setMsg({ tone: "danger", text: `This browser couldn't turn on notifications: ${(e as Error).message}` });
    }
  });

  return (
    <div className="space-y-6">
      {!vapidKey ? (
        <Alert tone="warning" title="Push notifications aren't set up on this server">
          An administrator needs to add the notification keys (see DEPLOYMENT.md → Push notifications). Until then, reminders still appear in the app and on displays.
        </Alert>
      ) : support === "ios-install" ? (
        <Alert tone="info" title="Add Family Hub to your Home Screen first">On iPhone and iPad, notifications work after you tap Share → Add to Home Screen and open Family Hub from there.</Alert>
      ) : support === "unsupported" ? (
        <Alert tone="info">This browser doesn&apos;t support notifications.</Alert>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending || support !== "ok"} onClick={enable}><BellRing className="h-4 w-4" />{perm === "granted" ? "Turn on for this device" : "Allow notifications on this device"}</Button>
          {subs.length > 0 && <Button variant="secondary" disabled={pending} onClick={() => start(async () => {
            const r = await sendTestPush();
            setMsg(r.error ? { tone: "danger", text: r.error } : { tone: "info", text: "Test sent. It should arrive within a minute (the background worker delivers it)." });
          })}>Send a test</Button>}
        </div>
      )}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <section>
        <h2 className="mb-2 font-display text-xl">Your devices</h2>
        {subs.length === 0 ? <p className="text-muted">No devices yet.</p> : (
          <ul className="space-y-3">
            {subs.map((s) => (
              <li key={s.id} className="rounded-2xl border border-line bg-card p-4" data-testid="push-device">
                <div className="flex flex-wrap items-center gap-2">
                  <Smartphone className="h-5 w-5 text-muted" />
                  <p className="flex-1 font-semibold">{describeUA(s.user_agent)}</p>
                  {s.disabled_at ? <Badge tone="warning">Stopped working — turn it on again</Badge> : s.last_success_at ? <Badge tone="ok">Delivered {new Date(s.last_success_at).toLocaleDateString()}</Badge> : <Badge>Nothing sent yet</Badge>}
                  <Button size="sm" variant="ghost" aria-label="Remove this device" disabled={pending} onClick={() => start(async () => { await removePushSubscription(s.id); router.refresh(); })}><Trash2 className="h-4 w-4" />Remove</Button>
                </div>
                <CategoryToggles sub={s} categories={categories} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function CategoryToggles({ sub, categories }: { sub: DeviceSub; categories: Record<string, string> }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [cats, setCats] = useOptimistic(sub.categories, (_cur: string[], next: string[]) => next);
  return (
    <fieldset className="mt-3 grid gap-2 sm:grid-cols-2">
      <legend className="sr-only">What to send to this device</legend>
      {Object.entries(categories).filter(([k]) => k !== "test").map(([k, label]) => (
        <Checkbox key={k} label={label} checked={cats.includes(k)}
          onChange={(e) => {
            const next = e.target.checked ? [...cats, k] : cats.filter((c) => c !== k);
            start(async () => { setCats(next); await setPushCategories(sub.id, next); router.refresh(); });
          }} />
      ))}
    </fieldset>
  );
}
