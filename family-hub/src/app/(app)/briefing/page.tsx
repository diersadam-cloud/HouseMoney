import { requireContext } from "@/lib/session";
import { loadBriefing } from "@/lib/briefing/load";
import { Card } from "@/components/ui/card";
import { BriefingView } from "@/components/briefing/briefing-view";

export const metadata = { title: "Briefing" };

export default async function BriefingPage() {
  const ctx = await requireContext();
  const b = await loadBriefing(ctx);
  return <Card className="p-6 sm:p-8"><BriefingView b={b} /></Card>;
}
