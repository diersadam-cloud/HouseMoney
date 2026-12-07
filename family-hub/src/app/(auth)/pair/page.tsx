import { redirect } from "next/navigation";
import { getContext, getUserId, isDeviceLogin } from "@/lib/session";
import { PairForm } from "./pair-form";
import { Alert } from "@/components/ui/badge";

export const metadata = { title: "Pair this display" };

export default async function PairPage({ searchParams }: { searchParams: Promise<{ revoked?: string }> }) {
  const { revoked } = await searchParams;
  // A stale session from a revoked display doesn't count as "signed in as a person".
  const signedIn = Boolean(await getUserId()) && !(await isDeviceLogin());
  if (signedIn) {
    const ctx = await getContext();
    if (ctx?.isDevice) redirect("/display");
  }
  return (
    <>
      <h1 className="mb-2 text-4xl">Pair this display</h1>
      <p className="mb-6 text-muted">On a phone or computer, open Family Hub → Settings → Displays &amp; devices → <b>Pair a display</b>, then type the code here.</p>
      {revoked && <Alert tone="warning" className="mb-4">This display was disconnected. Pair it again to continue.</Alert>}
      {signedIn ? (
        <Alert tone="info" title="You're signed in as a person">
          A display needs its own sign-in. Use a separate browser profile for the wall display, or sign out here first.
          <form action="/auth/signout" method="post" className="mt-3"><button className="font-semibold underline">Sign out</button></form>
        </Alert>
      ) : <PairForm />}
    </>
  );
}
