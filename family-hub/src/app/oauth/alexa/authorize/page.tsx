import { redirect } from "next/navigation";
import { getContext } from "@/lib/session";
import { alexaConfig, redirectAllowed } from "@/lib/alexa/oauth";
import { approveAlexa } from "@/modules/alexa/actions";
import { Wordmark } from "@/components/brand/logo";

export const metadata = { title: "Link Alexa" };

/** OAuth authorization page Amazon opens during account linking in the Alexa app. */
export default async function AlexaAuthorize({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const cfg = alexaConfig();
  const ok = cfg && q.client_id === cfg.clientId && q.response_type === "code" && q.redirect_uri && redirectAllowed(cfg, q.redirect_uri);
  if (!ok) {
    return <main className="mx-auto max-w-lg p-8"><Wordmark /><h1 className="mt-8 text-3xl">Can&apos;t link Alexa</h1><p className="mt-2 text-muted">This linking request isn&apos;t valid for this Family Hub. Start again from the Alexa app.</p></main>;
  }
  const ctx = await getContext();
  if (!ctx) {
    const here = `/oauth/alexa/authorize?${new URLSearchParams(Object.entries(q).filter(([, v]) => v != null) as [string, string][]).toString()}`;
    redirect(`/login?next=${encodeURIComponent(here)}`);
  }
  if (ctx.isDevice || !ctx.member?.user_id) {
    return <main className="mx-auto max-w-lg p-8"><Wordmark /><h1 className="mt-8 text-3xl">Sign in as yourself</h1><p className="mt-2 text-muted">Alexa links to a person&apos;s account, not a wall display. Open this on your phone.</p></main>;
  }
  return (
    <main className="mx-auto max-w-lg p-6 sm:p-10">
      <Wordmark />
      <h1 className="mt-8 text-3xl">Link Alexa to Family Hub?</h1>
      <p className="mt-2 text-muted">Echo devices linked to your Amazon account will act as <strong className="text-ink">{ctx.member.display_name}</strong> in <strong className="text-ink">{ctx.household.name}</strong>, with your permissions.</p>
      <ul className="mt-6 list-disc space-y-1 pl-6">
        <li>Read today&apos;s family calendar (shared calendars only; private events are never read aloud)</li>
        <li>Say what&apos;s for dinner</li>
        <li>Read and add to your lists</li>
        <li>Tell you your chores and mark them done</li>
        <li>Make announcements on your wall displays</li>
      </ul>
      <p className="mt-4 text-sm text-muted">You can unlink at any time in Settings → Integrations, or in the Alexa app.</p>
      <form action={approveAlexa} className="mt-8 flex gap-3">
        {(["client_id", "redirect_uri", "state"] as const).map((k) => <input key={k} type="hidden" name={k} value={q[k] ?? ""} />)}
        <button name="decision" value="allow" className="h-12 flex-1 rounded-full bg-accent font-semibold text-accent-ink">Allow</button>
        <button name="decision" value="deny" className="h-12 flex-1 rounded-full border border-line font-semibold">Cancel</button>
      </form>
    </main>
  );
}
