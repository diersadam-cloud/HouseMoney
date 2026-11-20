import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { bundledValues } from "@/modules/calculators/assumptions/schema";
import bundled from "@/modules/calculators/assumptions/v2026.11-illustrative.json";
import { calculateAffordability, calculateCashToClose, calculatePayment, downPaymentFromPercent } from "@/modules/calculators/engine";

describe("assumption snapshot", () => {
  it("bundled JSON matches the data migration exactly", () => {
    const sql = readFileSync("supabase/migrations/20261120000500_initial_assumptions.sql", "utf8");
    const json = sql.match(/\$json\$(.*)\$json\$/s)?.[1];
    expect(json).toBeTruthy();
    expect(JSON.parse(json!)).toEqual(bundled);
  });

  it("validates against the schema and produces valid calculator results", () => {
    const p = bundledValues.payment;
    expect(calculatePayment({ ...p, downPayment: downPaymentFromPercent(p.purchasePrice, p.downPaymentPct), mortgageInsuranceMode: "none", mortgageInsurance: 0 }).ok).toBe(true);
    expect(calculateAffordability({ ...bundledValues.affordability, mortgageInsuranceMode: "none", mortgageInsurance: 0 }).ok).toBe(true);
    expect(calculateCashToClose(bundledValues.cashToClose).ok).toBe(true);
  });
});
