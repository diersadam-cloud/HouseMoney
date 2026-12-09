"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Alert, Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { revokeAlexa } from "@/modules/alexa/actions";

export function AlexaLinks({ configured, links, names }: { configured: boolean; links: { id: string; member_id: string; created_at: string; last_used_at: string | null; revoked_at: string | null }[]; names: Record<string, string> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const active = links.filter((l) => !l.revoked_at);
  return (
    <Card className="mt-6 p-5 sm:p-6" data-testid="alexa-card">
      <h2 className="font-display text-xl">Amazon Alexa</h2>
      <p className="mt-1 text-sm text-muted">Ask an Echo &quot;Alexa, ask Family Hub what&apos;s on today&quot;, add to lists, check chores or make announcements on your wall displays. Each person links their own Amazon account in the Alexa app.</p>
      {!configured ? (
        <Alert tone="warning" className="mt-3">Not set up on this server. The owner needs to create the Family Hub skill in the Alexa developer console and add its settings (INTEGRATIONS.md → Amazon Alexa). Live use also needs Family Hub at a public HTTPS address.</Alert>
      ) : active.length === 0 ? (
        <p className="mt-3 text-sm">No Echo accounts linked yet. In the Alexa app, enable the Family Hub skill and sign in.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">{active.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="flex-1 font-semibold">{names[l.member_id] ?? "Someone"}</span>
            <Badge>{l.last_used_at ? `Last used ${new Date(l.last_used_at).toLocaleDateString()}` : "Not used yet"}</Badge>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => { if (confirm("Unlink this Alexa account? The Echo stops working with Family Hub until it's linked again.")) start(async () => { await revokeAlexa(l.id); router.refresh(); }); }}>Unlink</Button>
          </li>
        ))}</ul>
      )}
    </Card>
  );
}
