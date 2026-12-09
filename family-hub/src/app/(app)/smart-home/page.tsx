import { requirePermission } from "@/lib/session";
import { isAdultRole } from "@/lib/permissions/defaults";
import { loadSmartPanel } from "@/lib/smarthome/panel";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/badge";
import { SmartPanelView } from "@/components/smarthome/panel";
import { SmartHomeSetup } from "@/components/smarthome/setup";

export const metadata = { title: "Smart home" };
export const dynamic = "force-dynamic";

export default async function SmartHomePage() {
  const ctx = await requirePermission("smarthome", "view");
  const panel = await loadSmartPanel(ctx);
  const canSetup = ctx.can("integrations", "manage") && !!ctx.member && !ctx.isDevice;
  return (
    <>
      <PageHeader title="Smart home" subtitle={panel.connected ? `Lights, locks and more from ${panel.connectionName}.` : "Control your Home Assistant devices from Family Hub."} />
      {panel.error && <Alert tone="warning" className="mb-4">{panel.error} {panel.entities.length > 0 && "Showing the last state seen."}</Alert>}
      {!panel.connected && !canSetup && <Alert tone="info" className="mb-4">Home Assistant isn&apos;t connected yet. A household admin can connect it here.</Alert>}
      {panel.connected && (
        <Card className="p-5 sm:p-6">
          <SmartPanelView entities={panel.entities} canControl={ctx.can("smarthome", "edit") && panel.live} isAdult={isAdultRole(ctx.role)} large={ctx.isDevice} />
        </Card>
      )}
      {canSetup && (
        <Card className="mt-6 p-5 sm:p-6">
          <h2 className="mb-3 font-display text-xl">Set up</h2>
          <SmartHomeSetup connected={panel.connected} entities={panel.entities} />
        </Card>
      )}
    </>
  );
}
