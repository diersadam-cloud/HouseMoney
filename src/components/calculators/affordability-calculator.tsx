"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card, CardBody } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { NumberInput, SegmentedChoice, TermSelect, errorFor, parseNumber, money } from "./inputs";
import { Breakdown, ErrorSummary, Stat } from "./outputs";
import { PrintButton, PrintReport, useCalculatorMeasurement, type ReportLine } from "./report";
import { COLORS } from "./payment-calculator";
import {
  calculateAffordability,
  INFEASIBLE_MESSAGES,
  type MaintenanceMode,
  type MortgageInsuranceMode,
  type SolveResult,
  type TaxMode,
} from "@/modules/calculators/engine";
import type { AssumptionValues } from "@/modules/calculators/assumptions/schema";
import { formatUsd } from "@/lib/utils";

export const TEASER_KEY = "hm:affordability-teaser";

function describe(r: SolveResult): string {
  if (r.status === "ok") return formatUsd(r.maxPrice, false);
  if (r.status === "above_supported_range") return "Above supported range";
  return "No price fits";
}

export function AffordabilityCalculator({ defaults, rateLabel, miBasis, miRate }: {
  defaults: AssumptionValues["affordability"];
  rateLabel: string;
  miBasis: string;
  miRate: number;
}) {
  const [edits, setEdits] = useState(0);
  const [income, setIncome] = useState(money(defaults.grossAnnualIncome));
  const [debts, setDebts] = useState(money(defaults.monthlyDebts));
  const [down, setDown] = useState(money(defaults.downPayment));
  const [rate, setRate] = useState(String(defaults.annualRatePct));
  const [term, setTerm] = useState(String(defaults.termMonths));
  const [taxMode, setTaxMode] = useState<TaxMode>(defaults.propertyTaxMode);
  const [tax, setTax] = useState(String(defaults.propertyTax));
  const [insurance, setInsurance] = useState(money(defaults.annualInsurance));
  const [hoa, setHoa] = useState(money(defaults.monthlyHoa));
  const [miMode, setMiMode] = useState<MortgageInsuranceMode>("none");
  const [mi, setMi] = useState("");
  const [hr, setHr] = useState(String(defaults.housingRatioPct));
  const [dti, setDti] = useState(String(defaults.totalDebtRatioPct));
  const [useBudget, setUseBudget] = useState(false);
  const [budget, setBudget] = useState("");
  const [maintMode, setMaintMode] = useState<MaintenanceMode>(defaults.maintenanceMode);
  const [maint, setMaint] = useState(String(defaults.maintenance));

  // Values handed over from the homepage teaser stay in this browser tab only.
  // Read once after mount (sessionStorage is unavailable during server rendering).
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(TEASER_KEY);
      if (!raw) return;
      sessionStorage.removeItem(TEASER_KEY);
      const t = JSON.parse(raw) as { income?: string; debts?: string; down?: string };
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of browser-only storage
      if (t.income) setIncome(t.income);
      if (t.debts) setDebts(t.debts);
      if (t.down) setDown(t.down);
      setEdits(1);
    } catch {
      /* ignore */
    }
  }, []);

  const touch = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setEdits((n) => n + 1);
  };

  const result = useMemo(
    () =>
      calculateAffordability({
        grossAnnualIncome: parseNumber(income),
        monthlyDebts: parseNumber(debts),
        downPayment: parseNumber(down),
        annualRatePct: parseNumber(rate),
        termMonths: Number(term),
        propertyTaxMode: taxMode,
        propertyTax: parseNumber(tax),
        annualInsurance: parseNumber(insurance),
        monthlyHoa: parseNumber(hoa),
        mortgageInsuranceMode: miMode,
        mortgageInsurance: miMode === "none" ? 0 : parseNumber(mi),
        housingRatioPct: parseNumber(hr),
        totalDebtRatioPct: parseNumber(dti),
        ownershipBudgetMonthly: useBudget ? parseNumber(budget) : null,
        maintenanceMode: maintMode,
        maintenance: maintMode === "none" ? 0 : parseNumber(maint),
      }),
    [income, debts, down, rate, term, taxMode, tax, insurance, hoa, miMode, mi, hr, dti, useBudget, budget, maintMode, maint],
  );
  useCalculatorMeasurement("affordability", result.ok, edits);

  const errors = result.ok ? [] : result.errors;
  const e = (f: string) => errorFor(errors, f);
  const v = result.ok ? result.value : null;
  const r = v?.ratioResult;

  const reportInputs: ReportLine[] = [
    ["Gross annual income", formatUsd(parseNumber(income) || 0, false)],
    ["Monthly non-housing debt payments", formatUsd(parseNumber(debts) || 0)],
    ["Down payment available", formatUsd(parseNumber(down) || 0, false)],
    ["Interest rate (fixed, annual — not APR)", `${rate}%`],
    ["Loan term", `${Number(term) / 12} years`],
    ["Property taxes", taxMode === "percentOfPrice" ? `${tax}% of price per year` : `${formatUsd(parseNumber(tax) || 0)} per year`],
    ["Homeowners insurance", `${formatUsd(parseNumber(insurance) || 0)} per year`],
    ["HOA dues", `${formatUsd(parseNumber(hoa) || 0)} per month`],
    ["Mortgage insurance", miMode === "none" ? "Not included" : miMode === "monthlyDollars" ? `${formatUsd(parseNumber(mi) || 0)}/mo` : `${mi}% of loan/yr (illustrative)`],
    ["Housing ratio assumption", `${hr}% of gross monthly income`],
    ["Total-debt ratio assumption", `${dti}% of gross monthly income`],
    ["Comfortable ownership budget", useBudget ? `${formatUsd(parseNumber(budget) || 0)}/mo incl. maintenance` : "Not used"],
  ];
  const reportOutputs: ReportLine[] = v
    ? [
        ["Label", v.label],
        ["Gross monthly income", formatUsd(v.grossMonthlyIncome)],
        ["Housing-payment ceiling (lower of two limits)", formatUsd(v.paymentCeiling)],
        ["Ratio-based estimated price", describe(v.ratioResult)],
        ...(v.ratioResult.status === "ok"
          ? ([
              ["Estimated loan amount", formatUsd(v.ratioResult.loanAmount, false)],
              ["Estimated monthly housing payment", formatUsd(v.ratioResult.budgetUsed)],
            ] as ReportLine[])
          : []),
        ...(v.ownershipResult ? ([["Ownership-budget estimated price", describe(v.ownershipResult)]] as ReportLine[]) : []),
      ]
    : [["Result", "Inputs need attention"]];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
      <Card className="no-print">
        <CardBody className="space-y-5">
          <h2 className="font-sans text-base font-bold uppercase tracking-[0.12em] text-muted">Your finances</h2>
          <NumberInput label="Gross annual income" value={income} onChange={touch(setIncome)} error={e("grossAnnualIncome")} hint="Before taxes, for everyone on the loan." slider={{ min: 0, max: 400000, step: 1000 }} />
          <NumberInput label="Monthly debt payments" value={debts} onChange={touch(setDebts)} error={e("monthlyDebts")} hint="Minimum payments on car loans, student loans, cards — not rent." />
          <NumberInput label="Down payment you can put in" value={down} onChange={touch(setDown)} error={e("downPayment")} hint="Keep closing costs and reserves separate." />
          <NumberInput label="Interest rate" kind="percent" value={rate} onChange={touch(setRate)} error={e("annualRatePct")} hint={rateLabel} slider={{ min: 0, max: 12, step: 0.125 }} />
          <TermSelect value={term} onChange={touch(setTerm)} error={e("termMonths")} />

          <details className="group rounded-xl border border-line p-4 open:bg-paper/50">
            <summary className="cursor-pointer font-semibold text-navy">Taxes, insurance, HOA & mortgage insurance</summary>
            <div className="mt-4 space-y-5">
              <SegmentedChoice
                legend="Property taxes entered as"
                value={taxMode}
                onChange={(m) => {
                  touch(setTaxMode)(m);
                  setTax(m === "percentOfPrice" ? "1.1" : "4000");
                }}
                options={[
                  { value: "percentOfPrice", label: "% of price" },
                  { value: "annualDollars", label: "$ per year" },
                ]}
                hint="A percentage scales with the price being solved for; a dollar amount stays fixed."
              />
              <NumberInput label={taxMode === "percentOfPrice" ? "Property tax rate (per year)" : "Property taxes (per year)"} kind={taxMode === "percentOfPrice" ? "percent" : "money"} value={tax} onChange={touch(setTax)} error={e("propertyTax")} />
              <NumberInput label="Homeowners insurance (per year)" value={insurance} onChange={touch(setInsurance)} error={e("annualInsurance")} />
              <NumberInput label="HOA dues (per month)" value={hoa} onChange={touch(setHoa)} error={e("monthlyHoa")} />
              <SegmentedChoice
                legend="Mortgage insurance"
                value={miMode}
                onChange={(m) => {
                  touch(setMiMode)(m);
                  setMi(m === "annualPercentOfLoan" ? String(miRate) : "");
                }}
                options={[
                  { value: "none", label: "None" },
                  { value: "monthlyDollars", label: "I have a quote" },
                  { value: "annualPercentOfLoan", label: "Illustrative" },
                ]}
              />
              {miMode === "monthlyDollars" && <NumberInput label="Mortgage insurance (per month)" value={mi} onChange={touch(setMi)} error={e("mortgageInsurance")} />}
              {miMode === "annualPercentOfLoan" && <NumberInput label="Illustrative annual rate (of loan)" kind="percent" value={mi} onChange={touch(setMi)} error={e("mortgageInsurance")} hint={miBasis} />}
            </div>
          </details>

          <details className="group rounded-xl border border-line p-4 open:bg-paper/50" open>
            <summary className="cursor-pointer font-semibold text-navy">Budgeting ratios (editable assumptions)</summary>
            <div className="mt-4 space-y-4">
              <p className="text-sm text-muted">These are budgeting assumptions, not lender rules. Lenders set their own limits by loan program.</p>
              <div className="grid grid-cols-2 gap-3">
                <NumberInput label="Housing ratio" kind="percent" value={hr} onChange={touch(setHr)} error={e("housingRatioPct")} />
                <NumberInput label="Total-debt ratio" kind="percent" value={dti} onChange={touch(setDti)} error={e("totalDebtRatioPct")} />
              </div>
            </div>
          </details>

          <div className="space-y-4 rounded-xl border border-line p-4">
            <label className="flex items-start gap-3">
              <input type="checkbox" checked={useBudget} onChange={(ev) => { touch(setUseBudget)(ev.target.checked); if (!budget) setBudget("2500"); }} className="mt-1 size-4 accent-teal" />
              <span>
                <span className="font-semibold text-navy">Compare with my comfortable monthly budget</span>
                <span className="block text-sm text-muted">What you&apos;d actually like to spend on owning, including maintenance.</span>
              </span>
            </label>
            {useBudget && (
              <>
                <NumberInput label="Comfortable monthly ownership budget" value={budget} onChange={touch(setBudget)} error={e("ownershipBudgetMonthly")} />
                <SegmentedChoice
                  legend="Maintenance allowance"
                  value={maintMode}
                  onChange={(m) => {
                    touch(setMaintMode)(m);
                    setMaint(m === "annualPercentOfPrice" ? "1" : m === "monthlyDollars" ? "250" : "0");
                  }}
                  options={[
                    { value: "none", label: "None" },
                    { value: "annualPercentOfPrice", label: "% of price" },
                    { value: "monthlyDollars", label: "$ per month" },
                  ]}
                />
                {maintMode !== "none" && (
                  <NumberInput label={maintMode === "annualPercentOfPrice" ? "Maintenance (per year, % of price)" : "Maintenance (per month)"} kind={maintMode === "annualPercentOfPrice" ? "percent" : "money"} value={maint} onChange={touch(setMaint)} error={e("maintenance")} />
                )}
              </>
            )}
          </div>
        </CardBody>
      </Card>

      <div id="results" className="space-y-6" aria-live="polite">
        <ErrorSummary errors={errors} />
        {v && r && (
          <>
            <Card>
              <CardBody className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Badge tone="amber">{v.label}</Badge>
                    <h2 className="mt-2 text-2xl font-semibold">Ratio-based price range</h2>
                  </div>
                  <PrintButton />
                </div>
                {r.status === "ok" ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Stat emphasis label="Estimated home price" value={formatUsd(r.maxPrice, false)} sub={r.allCash ? "Covered by your down payment — no loan assumed" : `With ${formatUsd(parseNumber(down) || 0, false)} down`} />
                      <Stat label="Monthly housing ceiling" value={formatUsd(v.paymentCeiling)} sub={v.bindingRatio === "housing" ? `Limited by the ${hr}% housing ratio` : `Limited by the ${dti}% total-debt ratio`} />
                    </div>
                    <Breakdown
                      caption="Monthly payment at the estimated price"
                      totalLabel="Monthly housing payment at this price"
                      items={[
                        { label: "Principal & interest", value: r.monthly.principalAndInterest, color: COLORS.pi },
                        { label: "Property taxes", value: r.monthly.propertyTax, color: COLORS.tax },
                        { label: "Homeowners insurance", value: r.monthly.homeownersInsurance, color: COLORS.ins },
                        { label: "HOA dues", value: r.monthly.hoa, color: COLORS.hoa },
                        { label: "Mortgage insurance", value: r.monthly.mortgageInsurance, color: COLORS.mi },
                      ]}
                    />
                  </>
                ) : r.status === "above_supported_range" ? (
                  <Alert tone="warning" title="Above this calculator's supported range">
                    The result would exceed {formatUsd(100_000_000, false)}, the largest price this educational tool supports, so we don&apos;t show a number.
                  </Alert>
                ) : (
                  <Alert tone="warning" title="No price fits these assumptions">
                    {INFEASIBLE_MESSAGES[r.reason]}
                  </Alert>
                )}
                <div className="rounded-xl bg-paper p-4 text-sm">
                  <p className="font-semibold text-navy">How the ceiling was set</p>
                  <ul className="num mt-2 space-y-1 text-ink">
                    <li>Gross monthly income: {formatUsd(v.grossMonthlyIncome)}</li>
                    <li>Housing limit ({hr}%): {formatUsd(v.housingRatioLimit)}</li>
                    <li>Total-debt limit ({dti}%) minus {formatUsd(parseNumber(debts) || 0)} of debts: {formatUsd(v.totalDebtRatioLimit)}</li>
                    <li className="font-semibold text-navy">Ceiling = the lower of the two: {formatUsd(v.paymentCeiling)}</li>
                  </ul>
                </div>
              </CardBody>
            </Card>

            {v.ownershipResult && (
              <Card>
                <CardBody className="space-y-4">
                  <h2 className="text-xl font-semibold">Ratio estimate vs. your comfortable budget</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Stat label="Ratio-based price" value={describe(v.ratioResult)} sub="Excludes maintenance" />
                    <Stat label="Comfortable-budget price" value={describe(v.ownershipResult)} sub="Includes the maintenance allowance" />
                  </div>
                  <p className="text-[0.95rem]">
                    {v.tighterConstraint === "equal" && "Both approaches land on the same price."}
                    {v.tighterConstraint === "ownership" && <><strong>Your comfortable budget is the tighter constraint.</strong> Shopping at or below it leaves room in the ratio-based estimate.</>}
                    {v.tighterConstraint === "ratio" && <><strong>The ratio assumptions are the tighter constraint.</strong> Your comfortable budget would allow more than the ratios you selected.</>}
                  </p>
                  {v.ownershipResult.status === "ok" && (
                    <p className="text-sm text-muted">
                      The comfortable-budget figure includes {formatUsd(v.ownershipResult.monthlyMaintenance)}/mo of maintenance plus the same payment components as above.
                    </p>
                  )}
                  {v.ownershipResult.status === "infeasible" && <p className="text-sm text-muted">{INFEASIBLE_MESSAGES[v.ownershipResult.reason]}</p>}
                </CardBody>
              </Card>
            )}

            <Card>
              <CardBody className="space-y-4">
                <h2 className="text-xl font-semibold">How the ratio assumptions change the estimate</h2>
                <p className="text-sm text-muted">Same income, debts, down payment, and costs — different budgeting ratios. These pairs are examples for comparison, not lender rules.</p>
                <div className="overflow-x-auto">
                  <table className="num w-full min-w-[26rem] text-[0.95rem]">
                    <caption className="sr-only">Estimated price under different ratio assumptions</caption>
                    <thead>
                      <tr className="border-b border-line text-left text-navy">
                        <th scope="col" className="py-2 pr-3">Housing / total-debt ratio</th>
                        <th scope="col" className="py-2 pr-3 text-right">Monthly ceiling</th>
                        <th scope="col" className="py-2 text-right">Estimated price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...v.sensitivity].sort((a, b) => a.housingRatioPct - b.housingRatioPct).map((s) => (
                        <tr key={`${s.housingRatioPct}-${s.totalDebtRatioPct}`} className="border-b border-line/60">
                          <th scope="row" className="py-2 pr-3 text-left font-normal">
                            {s.housingRatioPct}% / {s.totalDebtRatioPct}% {s.isUserSelection && <Badge tone="teal" className="ml-1">Yours</Badge>}
                          </th>
                          <td className="py-2 pr-3 text-right">{formatUsd(s.paymentCeiling)}</td>
                          <td className="py-2 text-right font-semibold text-navy">{describe(s.result)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardBody>
            </Card>

            <Alert tone="warning" title="Separate cash you'll need">
              Closing costs, prepaid items, moving, and an emergency cushion need funding beyond the down payment.{" "}
              <Link href="/tools/cash-to-close" className="font-semibold text-teal-dark underline">Estimate cash to close</Link>.
            </Alert>
            <p className="text-sm text-muted">
              This estimate does not decide whether you qualify for a loan, and it isn&apos;t a recommendation to borrow this much. Lenders apply their own
              criteria, including credit, assets, and program rules.
            </p>
          </>
        )}
      </div>

      {v && r && (
        <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden">
          <a href="#results" className="flex items-center justify-between text-navy">
            <span className="text-sm">Illustrative price estimate</span>
            <span className="num font-display text-xl font-semibold">{describe(r)}</span>
          </a>
        </div>
      )}

      <PrintReport
        title="Affordability — illustrative budget estimate"
        inputs={reportInputs}
        outputs={reportOutputs}
        assumptions={[
          "Housing-payment ceiling = the lower of (gross monthly income × housing ratio) and (gross monthly income × total-debt ratio − monthly debts).",
          "Estimated price = the highest whole-dollar price whose principal, interest, taxes, insurance, HOA, and mortgage insurance fit within the ceiling.",
          "Ratios are user-editable budgeting assumptions, not lender rules or eligibility criteria.",
          "Maintenance is included only in the comfortable-budget comparison.",
          "Closing costs, prepaids, and reserves need separate funding.",
        ]}
      />
    </div>
  );
}
