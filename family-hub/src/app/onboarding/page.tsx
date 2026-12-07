import { redirect } from "next/navigation";
import { getContext, getUserId, isDeviceLogin } from "@/lib/session";
import { parseHouseholdSettings } from "@/lib/settings";
import { OnboardingWizard } from "@/components/onboarding/wizard";
import { Wordmark } from "@/components/brand/logo";

export const metadata = { title: "Set up your household" };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  if (!(await getUserId())) redirect("/login?next=/onboarding");
  const ctx = await getContext();
  if (ctx?.isDevice) redirect("/display");
  if (!ctx && (await isDeviceLogin())) redirect("/pair?revoked=1");
  if (ctx && !ctx.can("settings", "manage")) redirect("/home");
  const { step } = await searchParams;
  const n = Math.min(4, Math.max(0, Number(step) || 0));
  return (
    <main>
      <div className="mx-auto max-w-2xl px-5 pt-8"><Wordmark /></div>
      <OnboardingWizard
        household={ctx?.household ?? null}
        me={ctx?.member ?? null}
        members={ctx?.members ?? []}
        settings={parseHouseholdSettings(ctx?.household.settings)}
        timezones={Intl.supportedValuesOf("timeZone")}
        step={n}
      />
    </main>
  );
}
