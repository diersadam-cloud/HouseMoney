import "server-only";
import { publicClient } from "@/lib/supabase/public";
import { log } from "@/lib/log";
import { assumptionValuesSchema, bundledValues, BUNDLED_VERSION_LABEL, type AssumptionSnapshot } from "./schema";

/**
 * Public calculator defaults come from the currently APPROVED snapshot. If no
 * snapshot is approved yet (or the database is unavailable), the bundled
 * illustrative values are used and clearly labeled "pending review".
 */
export async function loadAssumptions(): Promise<AssumptionSnapshot> {
  try {
    const { data, error } = await publicClient()
      .from("calculator_assumption_versions")
      .select("version_label, values, status, decided_at, decided_by_name")
      .eq("status", "approved")
      .maybeSingle();
    if (error) throw error;
    if (data) {
      const parsed = assumptionValuesSchema.safeParse(data.values);
      if (parsed.success) {
        return {
          versionLabel: data.version_label,
          status: "approved",
          approvedAt: data.decided_at,
          approvedBy: data.decided_by_name,
          values: parsed.data,
        };
      }
      log.error("assumptions_invalid_snapshot", { reason: "schema" });
    }
  } catch {
    log.warn("assumptions_load_failed", { reason: "db_unavailable" });
  }
  return { versionLabel: BUNDLED_VERSION_LABEL, status: "pending_review", approvedAt: null, approvedBy: null, values: bundledValues };
}
