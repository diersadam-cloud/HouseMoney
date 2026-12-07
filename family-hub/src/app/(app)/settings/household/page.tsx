import { requirePermission } from "@/lib/session";
import { parseHouseholdSettings } from "@/lib/settings";
import { PageHeader } from "@/components/shell/page-header";
import { HouseholdForms } from "@/components/settings/household-form";

export const metadata = { title: "Household settings" };

export default async function HouseholdSettingsPage() {
  const ctx = await requirePermission("settings", "manage");
  return (
    <>
      <PageHeader title="Household & look" />
      <HouseholdForms household={ctx.household} settings={parseHouseholdSettings(ctx.household.settings)} timezones={Intl.supportedValuesOf("timeZone")} />
    </>
  );
}
