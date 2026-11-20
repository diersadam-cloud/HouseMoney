import { describe, expect, it } from "vitest";
import { calculateAffordability, calculatePayment, type AffordabilityInputs } from "@/modules/calculators/engine";

const base: AffordabilityInputs = {
  grossAnnualIncome: 120_000,
  monthlyDebts: 500,
  downPayment: 40_000,
  annualRatePct: 6,
  termMonths: 360,
  propertyTaxMode: "percentOfPrice",
  propertyTax: 1.1,
  annualInsurance: 1_800,
  monthlyHoa: 0,
  mortgageInsuranceMode: "none",
  mortgageInsurance: 0,
  housingRatioPct: 28,
  totalDebtRatioPct: 36,
  maintenanceMode: "annualPercentOfPrice",
  maintenance: 1,
  ownershipBudgetMonthly: null,
};

function ok<T>(r: { ok: true; value: T } | { ok: false }) {
  if (!r.ok) throw new Error("expected ok");
  return r.value;
}

describe("affordability ceiling", () => {
  it("takes the minimum of the housing and total-debt limits", () => {
    const v = ok(calculateAffordability(base));
    expect(v.grossMonthlyIncome).toBe(10000);
    expect(v.housingRatioLimit).toBe(2800);
    expect(v.totalDebtRatioLimit).toBe(3100);
    expect(v.paymentCeiling).toBe(2800);
    expect(v.bindingRatio).toBe("housing");
    expect(v.label).toBe("Illustrative budget estimate");
  });

  it("total-debt ratio binds when debts are high", () => {
    const v = ok(calculateAffordability({ ...base, monthlyDebts: 1500 }));
    expect(v.paymentCeiling).toBe(2100);
    expect(v.bindingRatio).toBe("totalDebt");
  });
});

describe("solved price", () => {
  it("fits within the ceiling and one more dollar would not", () => {
    const v = ok(calculateAffordability(base));
    if (v.ratioResult.status !== "ok") throw new Error();
    expect(v.ratioResult.budgetUsed).toBeLessThanOrEqual(2800);
    const at = (price: number) =>
      ok(calculatePayment({ ...base, purchasePrice: price, downPayment: 40000, maintenanceMode: "none", maintenance: 0 })).monthly.totalHousing;
    expect(at(v.ratioResult.maxPrice)).toBeLessThanOrEqual(2800);
    expect(at(v.ratioResult.maxPrice + 2)).toBeGreaterThan(2800);
    expect(v.ratioResult.maxPrice).toBeGreaterThan(400_000);
    expect(v.ratioResult.maxPrice).toBeLessThan(440_000);
  });

  it("supports annual-dollar property tax mode", () => {
    const v = ok(calculateAffordability({ ...base, propertyTaxMode: "annualDollars", propertyTax: 4800 }));
    if (v.ratioResult.status !== "ok") throw new Error();
    expect(v.ratioResult.monthly.propertyTax).toBe(400);
    expect(v.ratioResult.budgetUsed).toBeLessThanOrEqual(2800);
  });

  it("higher ratios never lower the estimate", () => {
    const v = ok(calculateAffordability(base));
    const prices = [...v.sensitivity]
      .sort((a, b) => a.housingRatioPct - b.housingRatioPct)
      .map((s) => (s.result.status === "ok" ? s.result.maxPrice : 0));
    expect(prices).toHaveLength(3); // user's 28/36 is deduplicated against the examples
    expect(prices[0]).toBeLessThanOrEqual(prices[1]!);
    expect(prices[1]).toBeLessThanOrEqual(prices[2]!);
  });

  it("works at 0% interest", () => {
    const v = ok(calculateAffordability({ ...base, annualRatePct: 0 }));
    expect(v.ratioResult.status).toBe("ok");
  });
});

describe("infeasible and edge cases", () => {
  it("debts that exceed the total-debt ratio are infeasible", () => {
    const v = ok(calculateAffordability({ ...base, monthlyDebts: 3600 }));
    expect(v.ratioResult).toEqual({ status: "infeasible", reason: "debts_exceed_ratio" });
    expect(v.paymentCeiling).toBe(0);
  });

  it("zero income is infeasible, not zero dollars", () => {
    const v = ok(calculateAffordability({ ...base, grossAnnualIncome: 0 }));
    expect(v.ratioResult).toEqual({ status: "infeasible", reason: "no_income" });
  });

  it("fixed costs above the budget are infeasible", () => {
    const v = ok(calculateAffordability({ ...base, monthlyHoa: 5000 }));
    expect(v.ratioResult).toEqual({ status: "infeasible", reason: "fixed_costs_exceed_budget" });
  });

  it("all-cash: a large down payment yields a no-loan result", () => {
    const v = ok(calculateAffordability({ ...base, downPayment: 5_000_000 }));
    if (v.ratioResult.status !== "ok") throw new Error();
    expect(v.ratioResult.allCash).toBe(true);
    expect(v.ratioResult.loanAmount).toBe(0);
    expect(v.ratioResult.monthly.principalAndInterest).toBe(0);
    expect(v.ratioResult.budgetUsed).toBeLessThanOrEqual(2800);
  });

  it("results beyond the supported range are not reported as a price", () => {
    const v = ok(calculateAffordability({ ...base, grossAnnualIncome: 100_000_000, propertyTaxMode: "annualDollars", propertyTax: 0, annualRatePct: 0, termMonths: 480 }));
    expect(v.ratioResult).toEqual({ status: "above_supported_range" });
  });

  it("rejects invalid ratios and non-finite values", () => {
    for (const bad of [
      { housingRatioPct: 0 },
      { totalDebtRatioPct: 101 },
      { grossAnnualIncome: NaN },
      { monthlyDebts: -1 },
      { ownershipBudgetMonthly: Infinity },
    ]) {
      expect(calculateAffordability({ ...base, ...bad }).ok).toBe(false);
    }
  });
});

describe("ownership budget comparison", () => {
  it("includes maintenance and identifies the tighter constraint", () => {
    const v = ok(calculateAffordability({ ...base, ownershipBudgetMonthly: 2500 }));
    if (v.ownershipResult?.status !== "ok" || v.ratioResult.status !== "ok") throw new Error();
    expect(v.ownershipResult.monthlyMaintenance).toBeGreaterThan(0);
    expect(v.ownershipResult.budgetUsed).toBeLessThanOrEqual(2500);
    expect(v.ownershipResult.maxPrice).toBeLessThan(v.ratioResult.maxPrice);
    expect(v.tighterConstraint).toBe("ownership");
  });

  it("ratio result excludes maintenance", () => {
    const v = ok(calculateAffordability(base));
    if (v.ratioResult.status !== "ok") throw new Error();
    expect(v.ratioResult.monthlyMaintenance).toBe(0);
  });

  it("generous ownership budget leaves the ratio as the tighter constraint", () => {
    const v = ok(calculateAffordability({ ...base, ownershipBudgetMonthly: 9000 }));
    expect(v.tighterConstraint).toBe("ratio");
  });
});
