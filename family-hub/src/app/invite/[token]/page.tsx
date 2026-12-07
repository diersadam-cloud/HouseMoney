import { redirect } from "next/navigation";
import { getUserId } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { Wordmark } from "@/components/brand/logo";
import { Alert } from "@/components/ui/badge";
import { AcceptInvite } from "./accept";

export const metadata = { title: "Join a household" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{48}$/.test(token)) redirect("/login");
  if (!(await getUserId())) redirect(`/signup?next=${encodeURIComponent(`/invite/${token}`)}`);
  const supabase = await createUserClient();
  const { data } = await supabase.rpc("invitation_preview", { p_token: token });
  const inv = data?.[0];
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <Wordmark className="mb-10" />
      {inv ? (
        <>
          <h1 className="mb-2 text-4xl">Join {inv.household_name}</h1>
          <p className="mb-8 text-muted">You&apos;ve been invited as {inv.role === "admin" ? "an administrator" : `a ${inv.role}`}{inv.profile_name ? ` for the profile “${inv.profile_name}”` : ""}.</p>
          <AcceptInvite token={token} needsName={!inv.profile_name} />
        </>
      ) : (
        <Alert tone="warning" title="This invitation can't be used">It may have expired, been revoked or already been accepted. Ask for a new link.</Alert>
      )}
    </main>
  );
}
