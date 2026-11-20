"use client";
import { cn, formatUsd } from "@/lib/utils";
import type { AmortizationSchedule } from "@/modules/calculators/engine";

export function Stat({ label, value, sub, emphasis }: { label: string; value: string; sub?: React.ReactNode; emphasis?: boolean }) {
  return (
    <div className={cn("rounded-xl p-4", emphasis ? "bg-navy text-paper" : "bg-paper")}>
      <p className={cn("text-xs font-semibold uppercase tracking-[0.12em]", emphasis ? "text-amber" : "text-muted")}>{label}</p>
      <p className={cn("num mt-1 font-display font-semibold leading-tight", emphasis ? "text-[2.1rem] text-paper" : "text-2xl text-navy")}>{value}</p>
      {sub && <p className={cn("mt-1 text-sm", emphasis ? "text-paper/85" : "text-muted")}>{sub}</p>}
    </div>
  );
}

export type BreakdownItem = { label: string; value: number; color: string };

/** Stacked bar + table. The table is the accessible text equivalent of the bar. */
export function Breakdown({ items, totalLabel, caption }: { items: BreakdownItem[]; totalLabel: string; caption: string }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  const visible = items.filter((i) => i.value > 0);
  return (
    <div className="space-y-4">
      <div aria-hidden className="flex h-4 w-full overflow-hidden rounded-full bg-paper-200">
        {visible.map((i) => (
          <span key={i.label} className="h-full" style={{ width: `${(i.value / (total || 1)) * 100}%`, background: i.color }} />
        ))}
      </div>
      <table className="w-full text-[0.95rem]">
        <caption className="sr-only">{caption}</caption>
        <tbody>
          {items.map((i) => (
            <tr key={i.label} className="border-b border-line/70 last:border-0">
              <th scope="row" className="py-2 text-left font-normal text-ink">
                <span aria-hidden className="mr-2 inline-block size-2.5 rounded-sm align-middle" style={{ background: i.color }} />
                {i.label}
              </th>
              <td className="num py-2 text-right font-medium text-navy">{formatUsd(i.value)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="pt-3 text-left font-semibold text-navy">
              {totalLabel}
            </th>
            <td className="num pt-3 text-right text-lg font-semibold text-navy">{formatUsd(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Remaining balance by year (SVG), with the full yearly table as its text alternative. */
export function AmortizationChart({ schedule, principal }: { schedule: AmortizationSchedule; principal: number }) {
  if (schedule.rows.length === 0) {
    return <p className="text-sm text-muted">No loan in this scenario, so there is no amortization schedule.</p>;
  }
  const W = 640;
  const H = 220;
  const pad = { l: 56, r: 12, t: 12, b: 28 };
  const years = schedule.years;
  const n = years.length;
  const x = (i: number) => pad.l + (i / Math.max(n, 1)) * (W - pad.l - pad.r);
  let cumInterest = 0;
  const interestPts: string[] = [];
  const scaleMax = Math.max(principal, schedule.totalInterest);
  const y2 = (v: number) => pad.t + (1 - v / (scaleMax || 1)) * (H - pad.t - pad.b);
  const balancePts = [`${x(0)},${y2(principal)}`];
  interestPts.push(`${x(0)},${y2(0)}`);
  years.forEach((yr, i) => {
    cumInterest += yr.interest;
    balancePts.push(`${x(i + 1)},${y2(yr.endingBalance)}`);
    interestPts.push(`${x(i + 1)},${y2(cumInterest)}`);
  });
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * scaleMax);
  return (
    <figure className="space-y-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-labelledby="amort-title amort-desc">
        <title id="amort-title">Loan balance and cumulative interest by year</title>
        <desc id="amort-desc">
          The balance falls from {formatUsd(principal, false)} to $0 over {n} years while cumulative interest rises to{" "}
          {formatUsd(schedule.totalInterest, false)}. The yearly table below lists every value.
        </desc>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y2(t)} y2={y2(t)} stroke="#D9D3C7" strokeWidth="1" />
            <text x={pad.l - 6} y={y2(t) + 4} textAnchor="end" fontSize="11" fill="#4A5563">
              {t >= 1000 ? `$${Math.round(t / 1000)}k` : `$${Math.round(t)}`}
            </text>
          </g>
        ))}
        {[0, Math.floor(n / 2), n].map((i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#4A5563">
            {i === 0 ? "Start" : `Yr ${i}`}
          </text>
        ))}
        <polyline points={balancePts.join(" ")} fill="none" stroke="#087F8C" strokeWidth="3" strokeLinejoin="round" />
        <polyline points={interestPts.join(" ")} fill="none" stroke="#F3B54A" strokeWidth="3" strokeDasharray="6 4" strokeLinejoin="round" />
      </svg>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <span>
          <span aria-hidden className="mr-1.5 inline-block h-1 w-5 rounded bg-teal align-middle" />
          Remaining balance
        </span>
        <span>
          <span aria-hidden className="mr-1.5 inline-block h-1 w-5 rounded bg-amber align-middle" />
          Cumulative interest paid
        </span>
      </figcaption>
    </figure>
  );
}

export function AmortizationTable({ schedule }: { schedule: AmortizationSchedule }) {
  if (schedule.rows.length === 0) return null;
  const cumulative = schedule.years.reduce<number[]>((acc, y) => [...acc, (acc.at(-1) ?? 0) + y.interest], []);
  return (
    <div className="max-h-[28rem] overflow-auto rounded-lg border border-line bg-white print:max-h-none print:overflow-visible">
      <table className="num w-full min-w-[30rem] text-sm">
        <caption className="sr-only">Amortization summary by year</caption>
        <thead className="sticky top-0 bg-paper-200 text-navy">
          <tr>
            <th scope="col" className="px-3 py-2 text-left">Year</th>
            <th scope="col" className="px-3 py-2 text-right">Principal paid</th>
            <th scope="col" className="px-3 py-2 text-right">Interest paid</th>
            <th scope="col" className="px-3 py-2 text-right">Cumulative interest</th>
            <th scope="col" className="px-3 py-2 text-right">Ending balance</th>
          </tr>
        </thead>
        <tbody>
          {schedule.years.map((y, i) => {
            const cum = Math.round((cumulative[i] ?? 0) * 100) / 100;
            return (
              <tr key={y.year} className="border-t border-line/70">
                <th scope="row" className="px-3 py-1.5 text-left font-normal">{y.year}</th>
                <td className="px-3 py-1.5 text-right">{formatUsd(y.principal)}</td>
                <td className="px-3 py-1.5 text-right">{formatUsd(y.interest)}</td>
                <td className="px-3 py-1.5 text-right">{formatUsd(cum)}</td>
                <td className="px-3 py-1.5 text-right">{formatUsd(y.endingBalance)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ErrorSummary({ errors }: { errors: { field: string; message: string }[] }) {
  if (errors.length === 0) return null;
  return (
    <div role="alert" className="rounded-xl border border-danger/30 bg-danger-50 p-4 text-sm">
      <p className="font-semibold text-danger">Check {errors.length === 1 ? "this entry" : `these ${errors.length} entries`} to see results:</p>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-ink">
        {errors.slice(0, 6).map((e) => (
          <li key={e.field + e.message}>{e.message}</li>
        ))}
      </ul>
    </div>
  );
}
