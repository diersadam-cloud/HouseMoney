"use client";
import { useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/measure";
import { CALCULATION_ENGINE_VERSION } from "@/modules/calculators/engine";

export type ReportLine = [label: string, value: string];

export const REPORT_LIMITATIONS = [
  "This is an educational estimate, not a loan offer, Loan Estimate, prequalification, preapproval, or approval.",
  "House Money is a publisher, not a lender or broker. Lenders apply their own criteria and pricing.",
  "Rates shown are values you entered or illustrative examples — not current market rates. Interest rate is not the same as APR.",
  "Taxes, insurance, HOA dues, mortgage insurance, and closing costs vary by property, location, lender, and transaction.",
  "Your entries stay in this browser. House Money does not receive, store, or log them.",
];

/**
 * Print-only calculation report. Generated entirely in the browser and printed
 * with the browser's print / "Save as PDF" feature. Nothing is uploaded.
 */
export function PrintReport({
  title,
  inputs,
  outputs,
  assumptions,
  extra,
}: {
  title: string;
  inputs: ReportLine[];
  outputs: ReportLine[];
  assumptions: string[];
  extra?: React.ReactNode;
}) {
  const [stamp, setStamp] = useState("");
  useEffect(() => {
    const update = () => setStamp(new Date().toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" }));
    update();
    window.addEventListener("beforeprint", update);
    return () => window.removeEventListener("beforeprint", update);
  }, []);
  return (
    <section className="print-only" aria-hidden="true">
      <div className="mb-4 border-b-2 border-black pb-2">
        <p style={{ fontWeight: 700, fontSize: "14pt" }}>House Money — {title}</p>
        <p style={{ fontSize: "9pt" }}>
          Illustrative educational report · Generated {stamp} · Calculation engine v{CALCULATION_ENGINE_VERSION}
        </p>
      </div>
      <ReportTable heading="Your inputs" lines={inputs} />
      <ReportTable heading="Results" lines={outputs} />
      {extra}
      <div className="print-break-avoid" style={{ marginTop: "12pt" }}>
        <p style={{ fontWeight: 700 }}>Assumptions</p>
        <ul style={{ fontSize: "9.5pt", paddingLeft: "14pt", listStyle: "disc" }}>
          {assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>
      <div className="print-break-avoid" style={{ marginTop: "12pt" }}>
        <p style={{ fontWeight: 700 }}>Limitations</p>
        <ul style={{ fontSize: "9.5pt", paddingLeft: "14pt", listStyle: "disc" }}>
          {REPORT_LIMITATIONS.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function ReportTable({ heading, lines }: { heading: string; lines: ReportLine[] }) {
  return (
    <div className="print-break-avoid" style={{ marginTop: "10pt" }}>
      <p style={{ fontWeight: 700 }}>{heading}</p>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10pt" }}>
        <tbody>
          {lines.map(([k, v]) => (
            <tr key={k} style={{ borderBottom: "1px solid #ccc" }}>
              <td style={{ padding: "3pt 0" }}>{k}</td>
              <td style={{ padding: "3pt 0", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PrintButton({ disabled }: { disabled?: boolean }) {
  return (
    <Button type="button" variant="secondary" onClick={() => window.print()} disabled={disabled} className="no-print">
      <Printer aria-hidden className="size-4" /> Print or save as PDF
    </Button>
  );
}

/**
 * Aggregate calculator measurement:
 * - calculator_started: the visitor changed any input (once per tab).
 * - calculator_completed: a valid result was on screen 2s after the visitor's
 *   latest edit (once per tab). No values are ever sent.
 */
export function useCalculatorMeasurement(calculator: string, hasValidResult: boolean, editCount: number) {
  const done = useRef(false);
  useEffect(() => {
    if (editCount === 1) track("calculator_started", calculator);
  }, [editCount, calculator]);
  useEffect(() => {
    if (editCount === 0 || !hasValidResult || done.current) return;
    const t = setTimeout(() => {
      done.current = true;
      track("calculator_completed", calculator);
    }, 2000);
    return () => clearTimeout(t);
  }, [editCount, hasValidResult, calculator]);
}
