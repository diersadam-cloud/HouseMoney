import { formatDate } from "@/lib/utils";
import type { AssumptionSnapshot } from "@/modules/calculators/assumptions/schema";
import { CALCULATION_ENGINE_VERSION } from "@/modules/calculators/engine";

/** Shows which starting-value snapshot and engine version produced the defaults. */
export function AssumptionNote({ snapshot }: { snapshot: AssumptionSnapshot }) {
  return (
    <p className="text-xs leading-relaxed text-muted">
      Starting values: snapshot <span className="font-mono">{snapshot.versionLabel}</span>{" "}
      {snapshot.status === "approved" ? (
        <>— reviewed {formatDate(snapshot.approvedAt)}{snapshot.approvedBy ? ` by ${snapshot.approvedBy}` : ""}.</>
      ) : (
        <>— illustrative examples awaiting editorial review.</>
      )}{" "}
      They are examples to edit, not market data. Calculation engine v{CALCULATION_ENGINE_VERSION}.{" "}
      <a href="/editorial-policy#calculators" className="text-teal-dark underline underline-offset-2">
        How we calculate
      </a>
    </p>
  );
}
