"use client";
import { useEffect } from "react";

/** Sends uncaught browser errors to the server's error log (a few per page, de-duplicated). */
export function ErrorReporter() {
  useEffect(() => {
    const sent = new Set<string>();
    const send = (kind: "error" | "unhandledrejection", message: string, stack?: string) => {
      const key = `${kind}:${message}`;
      if (!message || sent.has(key) || sent.size >= 5) return;
      sent.add(key);
      void fetch("/api/client-error", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, message: message.slice(0, 1000), stack: stack?.slice(0, 4000), path: location.pathname }), keepalive: true }).catch(() => undefined);
    };
    const onError = (e: ErrorEvent) => send("error", e.message, e.error?.stack);
    const onRejection = (e: PromiseRejectionEvent) => { const r = e.reason as { message?: string; stack?: string } | string; send("unhandledrejection", typeof r === "string" ? r : r?.message ?? "Unhandled promise rejection", typeof r === "string" ? undefined : r?.stack); };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => { window.removeEventListener("error", onError); window.removeEventListener("unhandledrejection", onRejection); };
  }, []);
  return null;
}
