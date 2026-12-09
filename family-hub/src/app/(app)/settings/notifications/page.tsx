import { requireContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/badge";
import { PushSettings } from "@/components/push/push-settings";
import { PUSH_CATEGORIES } from "@/lib/push/deliver";

export const metadata = { title: "Notifications" };

export default async function NotificationSettingsPage() {
  const ctx = await requireContext();
  if (ctx.isDevice || !ctx.member?.user_id) {
    return <><PageHeader title="Notifications" /><Alert tone="info">Phone notifications are for people with their own login. Shared displays show reminders on screen instead.</Alert></>;
  }
  const supabase = await createUserClient();
  const { data } = await supabase.from("push_subscriptions").select("id,user_agent,categories,created_at,last_success_at,failure_count,disabled_at").order("created_at");
  return (
    <>
      <PageHeader title="Notifications" subtitle="Get reminders, intercom messages and approvals on your phone or computer, even when Family Hub isn't open." />
      <Card className="p-5 sm:p-6">
        <PushSettings vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null} subs={data ?? []} categories={PUSH_CATEGORIES} />
      </Card>
    </>
  );
}
