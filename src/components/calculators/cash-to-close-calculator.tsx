"use client";
import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { NumberInput, errorFor, parseNumber } from "./inputs";
import { ErrorSummary, Stat } from "./outputs";
import { PrintButton, PrintReport, useCalculatorMeasurement, type ReportLine } from "./report";
import { calculateCashToClose, FLAG_MESSAGES, LIMITS } from "@/modules/calculators/engine";
import type { AssumptionValues } from "@/modules/calculators/assumptions/schema";
import { cn, formatUsd } from "@/lib/utils";

type Row = { key: number; label: string; amount: string };
let seq = 0;
const toRows = (items: { label: string; amount: number }[]): Row[] => items.map((i) => ({ key: ++seq, label: i.label, amount: String(i.amount) }));

export function CashToCloseCalculator({ defaults }: { defaults: AssumptionValues["cashToClose"] }) {
  const [edits, setEdits] = useState(0);
  const [price, setPrice] = useState(String(defaults.purchasePrice));
  const [down, setDown] = useState(String(defaults.downPayment));
  const [fees, setFees] = useState<Row[]>(() => toRows(defaults.fees));
  const [points, setPoints] = useState(String(defaults.pointsPct));
  const [prepaids, setPrepaids] = useState<Row[]>(() => toRows(defaults.prepaids));
  const [escrow, setEscrow] = useState(String(defaults.initialEscrow));
  const [sellerCredits, setSellerCredits] = useState(String(defaults.sellerCredits));
  const [lenderCredits, setLenderCredits] = useState(String(defaults.lenderCredits));
  const [earnest, setEarnest] = useState(String(defaults.earnestMoney));
  const [reserves, setReserves] = useState(String(defaults.reserves));
  const [moving, setMoving] = useState(String(defaults.movingCosts));

  const touch = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setEdits((n) => n + 1);
  };

  const result = useMemo(
    () =>
      calculateCashToClose({
        purchasePrice: parseNumber(price),
        downPayment: parseNumber(down),
        loanAmount: null,
        fees: fees.map((f) => ({ label: f.label.trim() || "Unlabeled fee", amount: parseNumber(f.amount) })),
        pointsPct: parseNumber(points),
        prepaids: prepaids.map((f) => ({ label: f.label.trim() || "Unlabeled prepaid", amount: parseNumber(f.amount) })),
        initialEscrow: parseNumber(escrow),
        sellerCredits: parseNumber(sellerCredits),
        lenderCredits: parseNumber(lenderCredits),
        earnestMoney: parseNumber(earnest),
        reserves: parseNumber(reserves),
        movingCosts: parseNumber(moving),
      }),
    [price, down, fees, points, prepaids, escrow, sellerCredits, lenderCredits, earnest, reserves, moving],
  );
  useCalculatorMeasurement("cash-to-close", result.ok, edits);

  const errors = result.ok ? [] : result.errors;
  const e = (f: string) => errorFor(errors, f);
  const v = result.ok ? result.value : null;

  const reportInputs: ReportLine[] = [
    ["Purchase price", formatUsd(parseNumber(price) || 0, false)],
    ["Down payment", formatUsd(parseNumber(down) || 0)],
    ...fees.map((f) => [`Fee: ${f.label || "Unlabeled"}`, formatUsd(parseNumber(f.amount) || 0)] as ReportLine),
    ["Points (% of loan principal)", `${points}%`],
    ...prepaids.map((f) => [`Prepaid: ${f.label || "Unlabeled"}`, formatUsd(parseNumber(f.amount) || 0)] as ReportLine),
    ["Initial escrow deposit", formatUsd(parseNumber(escrow) || 0)],
    ["Seller credits", formatUsd(parseNumber(sellerCredits) || 0)],
    ["Lender credits", formatUsd(parseNumber(lenderCredits) || 0)],
    ["Earnest money already deposited", formatUsd(parseNumber(earnest) || 0)],
    ["Reserves (planning)", formatUsd(parseNumber(reserves) || 0)],
    ["Moving costs (planning)", formatUsd(parseNumber(moving) || 0)],
  ];
  const reportOutputs: ReportLine[] = v
    ? [
        ["Loan principal (price − down payment)", formatUsd(v.loanAmount)],
        ["Points cost", formatUsd(v.pointsCost)],
        ["Closing costs before credits", formatUsd(v.closingCostsBeforeCredits)],
        ["Total credits", `−${formatUsd(v.totalCredits)}`],
        ["Total cash commitment", formatUsd(v.totalCashCommitment)],
        ["Earnest money already paid", `−${formatUsd(v.earnestMoney)}`],
        ["Estimated additional cash due at closing", formatUsd(v.additionalCashDue)],
        ["Reserves + moving (separate planning)", formatUsd(v.reserves + v.movingCosts)],
        ...v.flags.map((f) => ["Review flag", FLAG_MESSAGES[f]] as ReportLine),
      ]
    : [["Result", "Inputs need attention"]];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:items-start">
      <Card className="no-print">
        <CardBody className="space-y-6">
          <section className="space-y-4">
            <h2 className="font-sans text-base font-bold uppercase tracking-[0.12em] text-muted">The purchase</h2>
            <NumberInput label="Purchase price" value={price} onChange={touch(setPrice)} error={e("purchasePrice")} />
            <NumberInput label="Down payment" value={down} onChange={touch(setDown)} error={e("downPayment")} />
          </section>
          <LineItems
            title="Transaction fees"
            hint="Lender, appraisal, title, settlement, recording, transfer taxes. Enter each fee once — points and prepaids have their own fields."
            rows={fees}
            onChange={touch(setFees)}
            errors={errors}
            field="fees"
          />
          <NumberInput
            label="Discount points"
            kind="percent"
            suffix="% of loan"
            value={points}
            onChange={touch(setPoints)}
            error={e("pointsPct")}
            hint={v ? `1 point = 1% of the loan principal (${formatUsd(v.loanAmount, false)} here) = ${formatUsd(v.loanAmount / 100)}.` : "1 point = 1% of the loan principal."}
          />
          <LineItems title="Prepaid items" hint="Prepaid interest, first-year insurance premium, and similar items." rows={prepaids} onChange={touch(setPrepaids)} errors={errors} field="prepaids" />
          <NumberInput label="Initial escrow deposit" value={escrow} onChange={touch(setEscrow)} error={e("initialEscrow")} hint="Starting balance for the account that pays future taxes and insurance." />
          <section className="space-y-4">
            <h2 className="font-sans text-base font-bold uppercase tracking-[0.12em] text-muted">Credits & money already paid</h2>
            <div className="grid grid-cols-2 gap-3">
              <NumberInput label="Seller credits" value={sellerCredits} onChange={touch(setSellerCredits)} error={e("sellerCredits")} />
              <NumberInput label="Lender credits" value={lenderCredits} onChange={touch(setLenderCredits)} error={e("lenderCredits")} />
            </div>
            <NumberInput label="Earnest money already deposited" value={earnest} onChange={touch(setEarnest)} error={e("earnestMoney")} />
          </section>
          <section className="space-y-4">
            <h2 className="font-sans text-base font-bold uppercase tracking-[0.12em] text-muted">Separate planning amounts</h2>
            <div className="grid grid-cols-2 gap-3">
              <NumberInput label="Reserves" value={reserves} onChange={touch(setReserves)} error={e("reserves")} optional />
              <NumberInput label="Moving costs" value={moving} onChange={touch(setMoving)} error={e("movingCosts")} optional />
            </div>
          </section>
        </CardBody>
      </Card>

      <div id="results" className="space-y-6" aria-live="polite">
        <ErrorSummary errors={errors} />
        {v && (
          <>
            <Card>
              <CardBody className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2 className="text-2xl font-semibold">Estimated cash to close</h2>
                  <PrintButton />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Stat emphasis label="Additional cash due at closing" value={formatUsd(v.additionalCashDue)} sub="After earnest money already paid" />
                  <Stat label="Total cash commitment" value={formatUsd(v.totalCashCommitment)} sub="Down payment + costs − credits" />
                </div>
                <table className="num w-full text-[0.95rem]">
                  <caption className="sr-only">Cash to close calculation</caption>
                  <tbody>
                    <Line label="Down payment" value={v.downPayment} />
                    <Line label="Transaction fees" value={v.transactionFees} sign="+" />
                    <Line label="Points" value={v.pointsCost} sign="+" />
                    <Line label="Prepaid items" value={v.prepaids} sign="+" />
                    <Line label="Initial escrow deposit" value={v.initialEscrow} sign="+" />
                    <Line label="Seller & lender credits" value={v.totalCredits} sign="−" />
                    <Line label="Total cash commitment" value={v.totalCashCommitment} strong />
                    <Line label="Earnest money already deposited" value={v.earnestMoney} sign="−" />
                    <Line label="Estimated additional cash due at closing" value={v.additionalCashDue} strong />
                  </tbody>
                </table>
                {v.flags.length > 0 && (
                  <div className="space-y-2">
                    {v.flags.map((f) => (
                      <Alert key={f} tone="warning" title="Review this">
                        {FLAG_MESSAGES[f]}
                      </Alert>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
            <Card>
              <CardBody className="space-y-3">
                <h2 className="text-xl font-semibold">Planning beyond closing day</h2>
                <p className="text-sm text-muted">Not part of cash due at closing, but worth setting aside.</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Stat label="Reserves" value={formatUsd(v.reserves)} />
                  <Stat label="Moving" value={formatUsd(v.movingCosts)} />
                  <Stat label="Due at closing + planning" value={formatUsd(v.totalPlanningCash)} />
                </div>
              </CardBody>
            </Card>
            <Alert tone="info" title="Final numbers come from your documents">
              Your Loan Estimate and Closing Disclosure show actual figures. Credit limits and how deposits apply depend on the contract and loan program.{" "}
              <Link href="/learn/down-payment-vs-closing-costs" className="font-semibold text-teal-dark underline">
                Down payment vs. closing costs
              </Link>
            </Alert>
          </>
        )}
      </div>

      {v && (
        <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden">
          <a href="#results" className="flex items-center justify-between text-navy">
            <span className="text-sm">Cash due at closing</span>
            <span className="num font-display text-xl font-semibold">{formatUsd(v.additionalCashDue)}</span>
          </a>
        </div>
      )}

      <PrintReport
        title="Cash-to-close estimate"
        inputs={reportInputs}
        outputs={reportOutputs}
        assumptions={[
          "Total cash commitment = down payment + transaction fees + points + prepaids + initial escrow − seller and lender credits.",
          "Additional cash due at closing = total cash commitment − earnest money already deposited.",
          "Points are calculated as a percentage of the loan principal (purchase price − down payment).",
          "Reserves and moving costs are separate planning amounts, not cash due at closing.",
          "Negative results or credits above costs are flagged for review, not treated as cash back.",
        ]}
      />
    </div>
  );
}

function Line({ label, value, sign, strong }: { label: string; value: number; sign?: "+" | "−"; strong?: boolean }) {
  return (
    <tr className={cn("border-b border-line/60", strong && "bg-paper")}>
      <th scope="row" className={cn("py-2 pl-2 text-left font-normal", strong && "font-semibold text-navy")}>
        {sign && <span aria-hidden className="mr-2 inline-block w-3 text-muted">{sign}</span>}
        {sign === "−" && <span className="sr-only">minus </span>}
        {label}
      </th>
      <td className={cn("py-2 pr-2 text-right", strong ? "text-lg font-semibold text-navy" : "font-medium")}>{formatUsd(value)}</td>
    </tr>
  );
}

function LineItems({
  title,
  hint,
  rows,
  onChange,
  errors,
  field,
}: {
  title: string;
  hint: string;
  rows: Row[];
  onChange: (rows: Row[]) => void;
  errors: { field: string; message: string }[];
  field: string;
}) {
  const hintId = useId();
  const total = rows.reduce((s, r) => s + (Number.isFinite(parseNumber(r.amount)) ? parseNumber(r.amount) : 0), 0);
  return (
    <fieldset className="space-y-3" aria-describedby={hintId}>
      <legend className="font-sans text-base font-bold uppercase tracking-[0.12em] text-muted">{title}</legend>
      <p id={hintId} className="text-[0.82rem] text-muted">{hint}</p>
      <ul className="space-y-2">
        {rows.map((r, idx) => {
          const err = errorFor(errors, `${field}.${idx}.amount`);
          return (
            <li key={r.key} className="grid grid-cols-[1fr_8.5rem_2.75rem] items-start gap-2">
              <label className="sr-only" htmlFor={`${field}-${r.key}-label`}>{title} item {idx + 1} description</label>
              <input id={`${field}-${r.key}-label`} className={inputClass} value={r.label} maxLength={80} placeholder="Description" onChange={(e) => onChange(rows.map((x) => (x.key === r.key ? { ...x, label: e.target.value } : x)))} />
              <div>
                <label className="sr-only" htmlFor={`${field}-${r.key}-amount`}>{title} item {idx + 1} amount</label>
                <div className="relative">
                  <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">$</span>
                  <input
                    id={`${field}-${r.key}-amount`}
                    className={cn(inputClass, "num pl-7")}
                    inputMode="decimal"
                    autoComplete="off"
                    data-calc-input
                    value={r.amount}
                    aria-invalid={err ? true : undefined}
                    aria-describedby={err ? `${field}-${r.key}-err` : undefined}
                    onChange={(e) => onChange(rows.map((x) => (x.key === r.key ? { ...x, amount: e.target.value } : x)))}
                  />
                </div>
                {err && <p id={`${field}-${r.key}-err`} className="mt-1 text-xs font-medium text-danger">{err}</p>}
              </div>
              <button type="button" onClick={() => onChange(rows.filter((x) => x.key !== r.key))} className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-danger-50 hover:text-danger">
                <Trash2 aria-hidden className="size-4" />
                <span className="sr-only">Remove {r.label || `item ${idx + 1}`}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between">
        <Button type="button" variant="ghost" size="sm" disabled={rows.length >= LIMITS.maxLineItems} onClick={() => onChange([...rows, { key: ++seq, label: "", amount: "0" }])}>
          <Plus aria-hidden className="size-4" /> Add item
        </Button>
        <span className="num text-sm text-muted">Subtotal {formatUsd(total)}</span>
      </div>
    </fieldset>
  );
}
