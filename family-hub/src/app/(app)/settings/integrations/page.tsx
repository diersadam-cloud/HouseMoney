import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { googleConfigured } from "@/lib/env";
import { PageHeader } from "@/components/shell/page-header";
import { IntegrationsManager } from "@/components/settings/integrations-manager";
import { Alert } from "@/components/ui/badge";
import { AlexaLinks } from "@/components/settings/alexa-links";
import { alexaConfig } from "@/lib/alexa/oauth";

export const metadata = { title: "Integrations & health" };

const ERRORS: Record<string, string> = {
  google_not_configured: "Google Calendar isn't configured on this server yet. An administrator needs to add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (see INTEGRATIONS.md).",
  google_denied: "Google access was not granted.",
  google_scopes: "Google didn't grant calendar access. Try again and allow the requested permissions.",
  google_no_refresh: "Google didn't return a long-lived token. Remove Family Hub from your Google account's third-party access and connect again.",
  google_error: "Connecting to Google failed. Try again.",
  oauth_state: "The sign-in link expired or was already used. Start again.",
  forbidden: "You don't have permission to connect accounts.",
};

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ error?: string; connected?: string }> }) {
  const ctx = await requirePermission("integrations", "view");
  const { error, connected } = await searchParams;
  const supabase = await createUserClient();
  const [{ data: integrations }, { data: calendars }, { data: health }, { data: runs }, { data: alexa }] = await Promise.all([
    supabase.from("integrations").select("id,provider,display_name,account_label,status,member_id,last_success_at,last_error_at,last_error,created_at").eq("household_id", ctx.household.id).order("created_at"),
    supabase.from("calendars").select("id,name,color,integration_id,read_only,visibility,last_synced_at").eq("household_id", ctx.household.id).not("integration_id", "is", null),
    supabase.from("integration_health").select("check_key,status,detail,corrective_action,checked_at,latency_ms").eq("household_id", ctx.household.id).order("checked_at", { ascending: false }).limit(200),
    supabase.from("calendar_sync_runs").select("integration_id,direction,status,created_count,updated_count,deleted_count,skipped_count,error,started_at").eq("household_id", ctx.household.id).order("started_at", { ascending: false }).limit(50),
    supabase.from("alexa_links").select("id,member_id,created_at,last_used_at,revoked_at").eq("household_id", ctx.household.id).order("created_at"),
  ]);
  const latest = new Map<string, NonNullable<typeof health>[number]>();
  for (const h of health ?? []) if (!latest.has(h.check_key)) latest.set(h.check_key, h);
  return (
    <>
      <PageHeader title="Integrations & health" subtitle="Connected accounts and feeds, with the result of their most recent real check. Nothing here is marked healthy until a live request succeeds." />
      {error && <Alert tone="danger" className="mb-4">{ERRORS[error] ?? "Something went wrong."}</Alert>}
      {connected && <Alert tone="ok" className="mb-4">Google account connected. Choose which calendars to show below.</Alert>}
      <IntegrationsManager
        integrations={integrations ?? []}
        calendars={calendars ?? []}
        health={[...latest.values()]}
        runs={runs ?? []}
        googleConfigured={googleConfigured()}
        canCreate={ctx.can("integrations", "create") && !!ctx.member && !ctx.isDevice}
        canManageAll={ctx.can("integrations", "manage")}
        canShare={ctx.can("calendar", "create")}
        myMemberId={ctx.member?.id ?? null}
        autoOpen={connected ?? null}
        members={ctx.members.map((m) => ({ id: m.id, name: m.display_name }))}
      />
      <AlexaLinks configured={Boolean(alexaConfig())} links={alexa ?? []} names={Object.fromEntries(ctx.members.map((m) => [m.id, m.display_name]))} />
    </>
  );
}
