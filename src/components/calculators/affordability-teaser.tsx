"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { NumberInput, parseNumber, money } from "./inputs";
import { TEASER_KEY } from "./affordability-calculator";
import { calculateAffordability } from "@/modules/calculators/engine";
import type { AssumptionValues } from "@/modules/calculators/assumptions/schema";
import { formatUsd } from "@/lib/utils";
import { track } from "@/lib/measure";

export function AffordabilityTeaser({ defaults }: { defaults: AssumptionValues["affordability"] }) {
  const router = useRouter();
  const [income, setIncome] = useState(money(defaults.grossAnnualIncome));
  const [debts, setDebts] = useState(money(defaults.monthlyDebts));
  const [down, setDown] = useState(money(defaults.downPayment));
  const [started, setStarted] = useState(false);
  const onEdit = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    if (!started) {
      setStarted(true);
      track("calculator_started", "affordability");
    }
  };
  const r = useMemo(
    () =>
      calculateAffordability({
        ...defaults,
        grossAnnualIncome: parseNumber(income),
        monthlyDebts: parseNumber(debts),
        downPayment: parseNumber(down),
        mortgageInsuranceMode: "none",
        mortgageInsurance: 0,
        ownershipBudgetMonthly: null,
      }),
    [defaults, income, debts, down],
  );
  const result = r.ok ? r.value.ratioResult : null;
  const go = () => {
    try {
      sessionStorage.setItem(TEASER_KEY, JSON.stringify({ income, debts, down }));
    } catch {
      /* private mode: the full calculator just starts from defaults */
    }
    router.push("/tools/affordability");
  };
  return (
    <div className="rounded-2xl bg-white p-5 shadow-card ring-1 ring-line/70 sm:p-6">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-teal-dark">Quick budget check</p>
      <div className="mt-4 space-y-4">
        <NumberInput label="Gross annual income" value={income} onChange={onEdit(setIncome)} error={!r.ok ? r.errors.find((e) => e.field === "grossAnnualIncome")?.message : undefined} />
        <div className="grid grid-cols-2 gap-3">
          <NumberInput label="Monthly debts" value={debts} onChange={onEdit(setDebts)} error={!r.ok ? r.errors.find((e) => e.field === "monthlyDebts")?.message : undefined} />
          <NumberInput label="Down payment" value={down} onChange={onEdit(setDown)} error={!r.ok ? r.errors.find((e) => e.field === "downPayment")?.message : undefined} />
        </div>
      </div>
      <div className="mt-5 rounded-xl bg-navy p-4 text-paper" aria-live="polite">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-amber">Illustrative budget estimate</p>
        <p className="num mt-1 font-display text-3xl font-semibold">
          {result?.status === "ok" ? `About ${formatUsd(Math.floor(result.maxPrice / 1000) * 1000, false)}` : result?.status === "above_supported_range" ? "Above supported range" : r.ok ? "No price fits yet" : "—"}
        </p>
        <p className="mt-1 text-sm text-paper/80">
          Using {defaults.housingRatioPct}%/{defaults.totalDebtRatioPct}% budgeting ratios, a {defaults.annualRatePct}% example rate, and estimated taxes and insurance. Not an approval.
        </p>
      </div>
      <button type="button" onClick={go} className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-teal px-5 font-semibold text-white hover:bg-teal-dark">
        Find your homebuying budget <ArrowRight aria-hidden className="size-4" />
      </button>
    </div>
  );
}
