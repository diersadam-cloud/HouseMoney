import { revalidatePath } from "next/cache";
import { requireContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/badge";

export const metadata = { title: "Notifications" };

async function sendTest() {
  "use server";
  const ctx = await requireContext();
  if (ctx.isDevice || !ctx.member) return;
  const supabase = await createUserClient();
  await supabase.rpc("send_test_notification", { p_household_id: ctx.household.id });
  revalidatePath("/", "layout");
}

/** Notifications stay on the home network: the bell in the app (updated live) and spoken announcements on displays. */
export default async function NotificationSettingsPage() {
  const ctx = await requireContext();
  return (
    <>
      <PageHeader title="Notifications" subtitle="Reminders, approvals and messages appear in Family Hub on your home network." />
      <Card className="space-y-3 p-5 sm:p-6">
        <p>Family Hub runs without the internet, so it can&apos;t send phone push notifications (those go through Google&apos;s and Apple&apos;s servers). Instead:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>The <strong>bell</strong> shows reminders and approvals the moment they happen, on every screen that has Family Hub open.</li>
          <li>Wall displays <strong>speak announcements</strong> and scheduled reminders out loud (Device management → Announcements).</li>
          <li>Keep Family Hub open on your phone (Add to Home Screen) while you&apos;re on the home Wi-Fi to see updates straight away.</li>
        </ul>
        {!ctx.isDevice && ctx.member ? (
          <form action={sendTest}><button className="h-11 rounded-full border border-line px-5 font-semibold hover:bg-ink/5">Send me a test notification</button></form>
        ) : <Alert tone="info">Shared displays show reminders on screen.</Alert>}
      </Card>
    </>
  );
}
