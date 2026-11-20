"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Card, CardBody } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { NumberInput, SegmentedChoice, TermSelect, errorFor, parseNumber, formatInput, money } from "./inputs";
import { AmortizationChart, AmortizationTable, Breakdown, ErrorSummary, Stat } from "./outputs";
import { PrintButton, PrintReport, useCalculatorMeasurement, type ReportLine } from "./report";
import {
  calculatePayment,
  downPaymentFromPercent,
  downPaymentPercent,
  type MaintenanceMode,
  type MortgageInsuranceMode,
  type TaxMode,
  type AmortizationSchedule,
} from "@/modules/calculators/engine";
import type { AssumptionValues } from "@/modules/calculators/assumptions/schema";
import { formatPct, formatUsd } from "@/lib/utils";

export const COLORS = { pi: "#142638", tax: "#087F8C", ins: "#5FB3BC", hoa: "#F3B54A", mi: "#B9822A", maint: "#9AA3AE" };

export function PaymentCalculator({ defaults, rateLabel, miBasis, miRate }: {
  defaults: AssumptionValues["payment"];
  rateLabel: string;
  miBasis: string;
  miRate: number;
}) {
  const initialDown = downPaymentFromPercent(defaults.purchasePrice, defaults.downPaymentPct);
  const [edits, setEdits] = useState(0);
  const [price, setPrice] = useState(money(defaults.purchasePrice));
  const [downSource, setDownSource] = useState<"dollars" | "percent">("percent");
  const [downDollars, setDownDollars] = useState(money(initialDown));
  const [downPct, setDownPct] = useState(String(defaults.downPaymentPct));
  const [rate, setRate] = useState(String(defaults.annualRatePct));
  const [term, setTerm] = useState(String(defaults.termMonths));
  const [taxMode, setTaxMode] = useState<TaxMode>(defaults.propertyTaxMode);
  const [tax, setTax] = useState(String(defaults.propertyTax));
  const [insurance, setInsurance] = useState(money(defaults.annualInsurance));
  const [hoa, setHoa] = useState(money(defaults.monthlyHoa));
  const [miMode, setMiMode] = useState<MortgageInsuranceMode>("none");
  const [mi, setMi] = useState("");
  const [maintMode, setMaintMode] = useState<MaintenanceMode>(defaults.maintenanceMode);
  const [maint, setMaint] = useState(String(defaults.maintenance));

  const touch = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setEdits((n) => n + 1);
  };

  const onPrice = touch((v: string) => {
    setPrice(v);
    const p = parseNumber(v);
    if (downSource === "percent") setDownDollars(formatInput(downPaymentFromPercent(p, parseNumber(downPct)), "money"));
    else setDownPct(formatInput(downPaymentPercent(p, parseNumber(downDollars)), "plain"));
  });
  const onDownDollars = touch((v: string) => {
    setDownSource("dollars");
    setDownDollars(v);
    setDownPct(formatInput(downPaymentPercent(parseNumber(price), parseNumber(v)), "plain"));
  });
  const onDownPct = touch((v: string) => {
    setDownSource("percent");
    setDownPct(v);
    setDownDollars(formatInput(downPaymentFromPercent(parseNumber(price), parseNumber(v)), "money"));
  });

  const result = useMemo(
    () =>
      calculatePayment({
        purchasePrice: parseNumber(price),
        downPayment: parseNumber(downDollars),
        annualRatePct: parseNumber(rate),
        termMonths: Number(term),
        propertyTaxMode: taxMode,
        propertyTax: parseNumber(tax),
        annualInsurance: parseNumber(insurance),
        monthlyHoa: parseNumber(hoa),
        mortgageInsuranceMode: miMode,
        mortgageInsurance: miMode === "none" ? 0 : parseNumber(mi),
        maintenanceMode: maintMode,
        maintenance: maintMode === "none" ? 0 : parseNumber(maint),
      }),
    [price, downDollars, rate, term, taxMode, tax, insurance, hoa, miMode, mi, maintMode, maint],
  );
  useCalculatorMeasurement("mortgage-payment", result.ok, edits);

  const errors = result.ok ? [] : result.errors;
  const e = (f: string) => errorFor(errors, f);
  const v = result.ok ? result.value : null;
  const pctNum = parseNumber(downPct);

  const reportInputs: ReportLine[] = [
    ["Purchase price", formatUsd(parseNumber(price) || 0, false)],
    ["Down payment", `${formatUsd(parseNumber(downDollars) || 0)} (${formatPct(pctNum || 0)})`],
    ["Interest rate (fixed, annual — not APR)", `${rate}%`],
    ["Loan term", `${Number(term) / 12} years`],
    ["Property taxes", taxMode === "percentOfPrice" ? `${tax}% of price per year` : `${formatUsd(parseNumber(tax) || 0)} per year`],
    ["Homeowners insurance", `${formatUsd(parseNumber(insurance) || 0)} per year`],
    ["HOA dues", `${formatUsd(parseNumber(hoa) || 0)} per month`],
    ["Mortgage insurance", miMode === "none" ? "Not included" : miMode === "monthlyDollars" ? `${formatUsd(parseNumber(mi) || 0)} per month (entered)` : `${mi}% of loan per year (illustrative)`],
    ["Maintenance allowance", maintMode === "none" ? "Not included" : maintMode === "monthlyDollars" ? `${formatUsd(parseNumber(maint) || 0)} per month` : `${maint}% of price per year`],
  ];
  const reportOutputs: ReportLine[] = v
    ? [
        ["Loan amount", formatUsd(v.loanAmount)],
        ["Principal & interest", formatUsd(v.monthly.principalAndInterest)],
        ["Property taxes (monthly)", formatUsd(v.monthly.propertyTax)],
        ["Homeowners insurance (monthly)", formatUsd(v.monthly.homeownersInsurance)],
        ["HOA (monthly)", formatUsd(v.monthly.hoa)],
        ["Mortgage insurance (monthly)", formatUsd(v.monthly.mortgageInsurance)],
        ["Estimated monthly housing payment", formatUsd(v.monthly.totalHousing)],
        ["Maintenance allowance (separate)", formatUsd(v.monthlyMaintenance)],
        ["Total interest over the loan", formatUsd(v.schedule.totalInterest)],
        ["Final payment (rounding adjusted)", formatUsd(v.schedule.finalPayment)],
      ]
    : [["Result", "Inputs need attention"]];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
      <Card className="no-print">
        <CardBody className="space-y-5">
          <h2 className="font-sans text-base font-bold uppercase tracking-[0.12em] text-muted">Your numbers</h2>
          <NumberInput label="Home price" value={price} onChange={onPrice} error={e("purchasePrice")} slider={{ min: 50000, max: 1500000, step: 5000 }} />
          <div className="grid grid-cols-[1fr_7.5rem] gap-3">
            <NumberInput label="Down payment" value={downDollars} onChange={onDownDollars} error={e("downPayment")} />
            <NumberInput label="Percent" kind="percent" value={downPct} onChange={onDownPct} />
          </div>
          <NumberInput
            label="Interest rate"
            kind="percent"
            value={rate}
            onChange={touch(setRate)}
            error={e("annualRatePct")}
            hint={<>{rateLabel} This is the note rate, not the APR, which also reflects certain fees.</>}
            slider={{ min: 0, max: 12, step: 0.125 }}
          />
          <TermSelect value={term} onChange={touch(setTerm)} error={e("termMonths")} />
          <SegmentedChoice
            legend="Property taxes entered as"
            value={taxMode}
            onChange={(m) => {
              touch(setTaxMode)(m);
              setTax(m === "percentOfPrice" ? "1.1" : String(Math.round((parseNumber(price) || 0) * 0.011)));
            }}
            options={[
              { value: "percentOfPrice", label: "% of price" },
              { value: "annualDollars", label: "$ per year" },
            ]}
          />
          <NumberInput
            label={taxMode === "percentOfPrice" ? "Property tax rate (per year)" : "Property taxes (per year)"}
            kind={taxMode === "percentOfPrice" ? "percent" : "money"}
            value={tax}
            onChange={touch(setTax)}
            error={e("propertyTax")}
            hint="Check the county assessor or the listing for the actual bill."
          />
          <NumberInput label="Homeowners insurance (per year)" value={insurance} onChange={touch(setInsurance)} error={e("annualInsurance")} />
          <NumberInput label="HOA dues (per month)" value={hoa} onChange={touch(setHoa)} error={e("monthlyHoa")} />
          <SegmentedChoice
            legend="Mortgage insurance"
            value={miMode}
            onChange={(m) => {
              touch(setMiMode)(m);
              setMi(m === "annualPercentOfLoan" ? String(miRate) : m === "monthlyDollars" ? "" : "");
            }}
            options={[
              { value: "none", label: "None" },
              { value: "monthlyDollars", label: "I have a quote" },
              { value: "annualPercentOfLoan", label: "Illustrative" },
            ]}
          />
          {miMode === "monthlyDollars" && (
            <NumberInput label="Mortgage insurance (per month)" value={mi} onChange={touch(setMi)} error={e("mortgageInsurance")} hint="Use the figure from your Loan Estimate or lender quote." />
          )}
          {miMode === "annualPercentOfLoan" && (
            <NumberInput label="Illustrative annual rate (of loan amount)" kind="percent" value={mi} onChange={touch(setMi)} error={e("mortgageInsurance")} hint={miBasis} />
          )}
          {miMode === "none" && Number.isFinite(pctNum) && pctNum < 20 && (
            <p className="rounded-lg bg-amber-100 p-3 text-sm text-ink">
              With less than 20% down, many loans include mortgage insurance. Add your quote, or try the illustrative estimate to see the effect.
            </p>
          )}
          <SegmentedChoice
            legend="Maintenance allowance (shown separately)"
            value={maintMode}
            onChange={(m) => {
              touch(setMaintMode)(m);
              setMaint(m === "annualPercentOfPrice" ? "1" : m === "monthlyDollars" ? "250" : "0");
            }}
            options={[
              { value: "none", label: "Skip" },
              { value: "annualPercentOfPrice", label: "% of price" },
              { value: "monthlyDollars", label: "$ per month" },
            ]}
          />
          {maintMode !== "none" && (
            <NumberInput
              label={maintMode === "annualPercentOfPrice" ? "Maintenance (per year, % of price)" : "Maintenance (per month)"}
              kind={maintMode === "annualPercentOfPrice" ? "percent" : "money"}
              value={maint}
              onChange={touch(setMaint)}
              error={e("maintenance")}
              hint="A budgeting allowance for repairs — not part of the mortgage payment."
            />
          )}
        </CardBody>
      </Card>

      <div id="results" className="space-y-6" aria-live="polite" aria-atomic="false">
        <ErrorSummary errors={errors} />
        {v && (
          <>
            <Card>
              <CardBody className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2 className="text-2xl font-semibold">Estimated monthly payment</h2>
                  <PrintButton />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Stat emphasis label="Monthly housing payment" value={formatUsd(v.monthly.totalHousing)} sub="Principal, interest, taxes, insurance, HOA, and mortgage insurance" />
                  <Stat label="Loan amount" value={formatUsd(v.loanAmount, false)} sub={`${formatPct(v.downPaymentPct)} down · ${formatPct(v.loanToValuePct)} loan-to-value`} />
                </div>
                <Breakdown
                  caption="Monthly housing payment breakdown"
                  totalLabel="Total monthly housing payment"
                  items={[
                    { label: "Principal & interest", value: v.monthly.principalAndInterest, color: COLORS.pi },
                    { label: "Property taxes", value: v.monthly.propertyTax, color: COLORS.tax },
                    { label: "Homeowners insurance", value: v.monthly.homeownersInsurance, color: COLORS.ins },
                    { label: "HOA dues", value: v.monthly.hoa, color: COLORS.hoa },
                    { label: "Mortgage insurance", value: v.monthly.mortgageInsurance, color: COLORS.mi },
                  ]}
                />
                {maintMode !== "none" && (
                  <div className="rounded-xl border border-dashed border-line p-4 text-sm">
                    <p className="font-semibold text-navy">Ownership budget, separate from the mortgage payment</p>
                    <p className="mt-1 text-muted">
                      Maintenance allowance <span className="num font-medium text-navy">{formatUsd(v.monthlyMaintenance)}</span>/mo · Payment +
                      maintenance <span className="num font-semibold text-navy">{formatUsd(v.totalWithMaintenance)}</span>/mo
                    </p>
                  </div>
                )}
                {v.notes.map((n) => (
                  <p key={n} className="text-sm text-muted">{n}</p>
                ))}
              </CardBody>
            </Card>

            <Card>
              <CardBody className="space-y-5">
                <h2 className="text-xl font-semibold">Where the payments go</h2>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Stat label="Total interest" value={formatUsd(v.schedule.totalInterest, false)} />
                  <Stat label="Total principal" value={formatUsd(v.schedule.totalPrincipal, false)} />
                  <Stat label="Final payment" value={formatUsd(v.schedule.finalPayment)} sub="Adjusted for cent rounding" />
                </div>
                <AmortizationChart schedule={v.schedule} principal={v.loanAmount} />
                {v.schedule.rows.length > 0 && (
                  <details className="group">
                    <summary className="cursor-pointer text-sm font-semibold text-teal-dark underline underline-offset-2">Show yearly amortization table</summary>
                    <div className="mt-3">
                      <AmortizationTable schedule={v.schedule} />
                    </div>
                  </details>
                )}
              </CardBody>
            </Card>

            <Alert tone="info" title="What this estimate is (and isn't)">
              An educational fixed-rate estimate. It isn&apos;t a Loan Estimate, a rate quote, or an approval. Actual taxes, insurance,
              and mortgage insurance depend on the property and your lender. See{" "}
              <Link href="/learn/what-your-mortgage-payment-includes" className="font-semibold text-teal-dark underline">
                what your payment includes
              </Link>
              .
            </Alert>
          </>
        )}
      </div>

      {v && (
        <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden">
          <a href="#results" className="flex items-center justify-between text-navy">
            <span className="text-sm">Estimated monthly payment</span>
            <span className="num font-display text-xl font-semibold">{formatUsd(v.monthly.totalHousing)}</span>
          </a>
        </div>
      )}

      <PrintReport
        title="Mortgage payment estimate"
        inputs={reportInputs}
        outputs={reportOutputs}
        assumptions={[
          "Fixed-rate, fully amortizing loan with monthly payments; monthly rate = annual rate ÷ 12.",
          "Payment = P × r ÷ (1 − (1 + r)^−n), rounded to the cent; at 0% interest, P ÷ n.",
          "Interest each month is the balance × monthly rate, rounded to the cent; the final payment repays the exact remaining balance.",
          "Taxes and insurance are spread evenly across 12 months; HOA is entered monthly.",
          "Maintenance is a separate budgeting allowance and is not part of the mortgage payment.",
        ]}
        extra={v && v.schedule.years.length > 0 ? <PrintYearly schedule={v.schedule} /> : null}
      />
    </div>
  );
}

function PrintYearly({ schedule }: { schedule: AmortizationSchedule }) {
  return (
    <div style={{ marginTop: "10pt" }}>
      <p style={{ fontWeight: 700 }}>Amortization by year</p>
      <AmortizationTable schedule={schedule} />
    </div>
  );
}
