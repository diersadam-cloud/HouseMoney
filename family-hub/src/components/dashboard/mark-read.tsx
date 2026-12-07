"use client";
import { useTransition } from "react";
import { Check } from "lucide-react";
import { markNotificationRead } from "@/modules/notifications/actions";

export function MarkReadButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" aria-label="Mark as done" disabled={pending} onClick={() => start(async () => { await markNotificationRead(id); })}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line hover:bg-ok-soft disabled:opacity-50">
      <Check className="h-5 w-5" />
    </button>
  );
}
