"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { toggleItem } from "@/modules/lists/actions";
import { cn } from "@/lib/utils";

/** Tap-to-tick for dashboard/display widgets. */
export function TickButton({ id, title, disabled }: { id: string; title: string; disabled?: boolean }) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={`Tick off ${title}`} disabled={disabled || pending || done}
      onClick={() => start(async () => { setDone(true); const r = await toggleItem(id, true); if (r.error) setDone(false); router.refresh(); })}
      className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition", done ? "border-ok bg-ok text-white" : "border-line bg-card hover:border-accent")}>
      {done && <Check className="h-5 w-5" />}
    </button>
  );
}
