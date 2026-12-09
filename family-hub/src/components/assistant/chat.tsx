"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { Check, Send, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/field";
import { answerAssistant, sendToAssistant } from "@/modules/assistant/actions";
import { cn } from "@/lib/utils";

type Line = { role: "user" | "assistant"; text: string };

export function AssistantChat({ conversationId, initial, initialPending }: { conversationId: string | null; initial: Line[]; initialPending: { summary: string }[] | null }) {
  const [id, setId] = useState(conversationId);
  const [lines, setLines] = useState<Line[]>(initial);
  const [pending, setPending] = useState(initialPending);
  const [text, setText] = useState("");
  const [err, setErr] = useState<string>();
  const [busy, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [lines, pending, busy]);

  const send = () => {
    const t = text.trim();
    if (!t) return;
    setText(""); setErr(undefined);
    setLines((l) => [...l, { role: "user", text: t }]);
    start(async () => {
      const r = await sendToAssistant(id, t);
      if (r.error) { setErr(r.error); return; }
      if (!id && r.conversationId) { setId(r.conversationId); window.history.replaceState(null, "", `/assistant?c=${r.conversationId}`); }
      if (r.reply) setLines((l) => [...l, { role: "assistant", text: r.reply! }]);
      setPending(r.pending ?? null);
    });
  };
  const decideIt = (approve: boolean) => start(async () => {
    const r = await answerAssistant(id!, approve);
    if (r.error) { setErr(r.error); return; }
    setPending(r.pending ?? null);
    if (r.reply) setLines((l) => [...l, { role: "assistant", text: r.reply! }]);
  });

  return (
    <div className="flex min-h-[60vh] flex-col" data-testid="assistant-chat">
      <div className="flex-1 space-y-3 pb-4">
        {lines.length === 0 && (
          <div className="rounded-2xl bg-elevated p-4 text-sm text-muted">
            <p className="font-semibold text-ink"><Sparkles className="mr-1 inline h-4 w-4" />Ask about your family&apos;s week.</p>
            <p className="mt-1">For example: <em>What&apos;s on this weekend?</em> · <em>Plan dinners using what&apos;s already on the meal plan</em> · <em>Add pancake ingredients to the grocery list</em> · <em>Put Riley&apos;s dentist on Tuesday at 3:30</em> · <em>When does the dishwasher warranty end?</em></p>
          </div>
        )}
        {lines.map((l, k) => (
          <div key={k} className={cn("max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3", l.role === "user" ? "ml-auto bg-accent text-accent-ink" : "bg-card shadow-card")} data-testid={`msg-${l.role}`}>{l.text}</div>
        ))}
        {pending && (
          <div className="max-w-[85%] rounded-2xl border border-warning/40 bg-warning-soft p-4" data-testid="assistant-pending">
            <p className="font-semibold">Should I go ahead?</p>
            <ul className="mt-1 list-disc pl-5">{pending.map((p, k) => <li key={k}>{p.summary}</li>)}</ul>
            <div className="mt-3 flex gap-2">
              <Button size="sm" disabled={busy} onClick={() => decideIt(true)}><Check className="h-4 w-4" />Yes, do it</Button>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => decideIt(false)}><X className="h-4 w-4" />No</Button>
            </div>
          </div>
        )}
        {busy && <p className="text-muted" aria-live="polite">Thinking…</p>}
        {err && <Alert tone="danger">{err}</Alert>}
        <div ref={end} />
      </div>
      <form className="sticky bottom-0 flex items-end gap-2 bg-[var(--background)] py-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={4000} aria-label="Message" placeholder={pending ? "Answer the question above first" : "Ask the assistant…"} disabled={!!pending}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <Button type="submit" disabled={busy || !text.trim() || !!pending} aria-label="Send"><Send className="h-4 w-4" /></Button>
      </form>
    </div>
  );
}
