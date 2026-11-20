import { describe, expect, it } from "vitest";
import {
  amortize,
  calculatePayment,
  monthlyPrincipalAndInterest,
  downPaymentFromPercent,
  downPaymentPercent,
  D,
  type PaymentInputs,
} from "@/modules/calculators/engine";

/** Independent oracle: textbook float formula, written separately from the engine. */
function oraclePayment(P: number, annualPct: number, n: number) {
  const r = annualPct / 100 / 12;
  if (r === 0) return Math.round((P / n) * 100) / 100;
  return Math.round(((P * r) / (1 - Math.pow(1 + r, -n))) * 100) / 100;
}

const base: PaymentInputs = {
  purchasePrice: 375_000,
  downPayment: 75_000,
  annualRatePct: 6,
  termMonths: 360,
  propertyTaxMode: "annualDollars",
  propertyTax: 4_500,
  annualInsurance: 1_800,
  monthlyHoa: 0,
  mortgageInsuranceMode: "none",
  mortgageInsurance: 0,
  maintenanceMode: "none",
  maintenance: 0,
};

describe("principal and interest", () => {
  it("$300,000 at 6% for 360 months is $1,798.65", () => {
    expect(monthlyPrincipalAndInterest(new D(300000), new D(6), 360).toNumber()).toBe(1798.65);
    expect(oraclePayment(300000, 6, 360)).toBe(1798.65);
  });

  it("$120,000 at 0% for 120 months is $1,000", () => {
    expect(monthlyPrincipalAndInterest(new D(120000), new D(0), 120).toNumber()).toBe(1000);
  });

  it("matches the independent oracle across a grid", () => {
    for (const P of [1, 999.99, 50_000, 312_456.78, 2_500_000])
      for (const rate of [0, 0.125, 3.5, 6.875, 12, 30])
        for (const n of [12, 180, 360, 480])
          expect(monthlyPrincipalAndInterest(new D(P), new D(rate), n).toNumber()).toBeCloseTo(oraclePayment(P, rate, n), 2);
  });

  it("zero principal yields zero payment", () => {
    expect(monthlyPrincipalAndInterest(new D(0), new D(6), 360).toNumber()).toBe(0);
  });
});

describe("amortization", () => {
  it("principal repayments reconcile exactly to the original principal", () => {
    for (const [P, rate, n] of [
      [300000, 6, 360],
      [120000, 0, 120],
      [87654.32, 7.25, 180],
      [1000, 29.99, 12],
      [450000.01, 5.5, 480],
    ] as const) {
      const s = amortize(new D(P), new D(rate), n);
      const sum = s.rows.reduce((acc, r) => acc.plus(r.principal), new D(0));
      expect(sum.toNumber()).toBe(P);
      expect(s.totalPrincipal).toBe(P);
      expect(s.rows.at(-1)!.balance).toBe(0);
      expect(s.rows.length).toBe(n);
      // every row: payment = principal + interest
      for (const r of s.rows) expect(new D(r.principal).plus(r.interest).toNumber()).toBe(r.payment);
    }
  });

  it("applies a final-payment adjustment", () => {
    const s = amortize(new D(300000), new D(6), 360);
    expect(s.scheduledPayment).toBe(1798.65);
    expect(Math.abs(s.finalPayment - s.scheduledPayment)).toBeLessThan(5);
    expect(s.totalPaid).toBe(new D(s.totalInterest).plus(300000).toNumber());
  });

  it("0% interest: no interest is ever charged", () => {
    const s = amortize(new D(120000), new D(0), 120);
    expect(s.totalInterest).toBe(0);
    expect(s.rows.every((r) => r.payment === 1000)).toBe(true);
  });

  it("yearly summaries add up", () => {
    const s = amortize(new D(300000), new D(6), 360);
    expect(s.years).toHaveLength(30);
    const p = s.years.reduce((a, y) => a.plus(y.principal), new D(0));
    const i = s.years.reduce((a, y) => a.plus(y.interest), new D(0));
    expect(p.toNumber()).toBe(300000);
    expect(i.toNumber()).toBe(s.totalInterest);
  });
});

describe("calculatePayment", () => {
  it("separates every monthly component", () => {
    const r = calculatePayment(base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.loanAmount).toBe(300000);
    expect(r.value.monthly.principalAndInterest).toBe(1798.65);
    expect(r.value.monthly.propertyTax).toBe(375);
    expect(r.value.monthly.homeownersInsurance).toBe(150);
    expect(r.value.monthly.totalHousing).toBe(2323.65);
    expect(r.value.monthlyMaintenance).toBe(0);
  });

  it("increasing the down payment never increases the loan payment", () => {
    let prev = Infinity;
    for (let down = 0; down <= 375_000; down += 12_500) {
      const r = calculatePayment({ ...base, downPayment: down, mortgageInsuranceMode: "annualPercentOfLoan", mortgageInsurance: 0.5 });
      if (!r.ok) throw new Error("unexpected");
      const loanPayment = r.value.monthly.principalAndInterest + r.value.monthly.mortgageInsurance;
      expect(loanPayment).toBeLessThanOrEqual(prev);
      prev = loanPayment;
    }
  });

  it("fully cash-funded purchase: P&I and mortgage insurance are zero", () => {
    const r = calculatePayment({ ...base, downPayment: 375_000, mortgageInsuranceMode: "monthlyDollars", mortgageInsurance: 120 });
    expect(r.ok && r.value.monthly.principalAndInterest).toBe(0);
    expect(r.ok && r.value.monthly.mortgageInsurance).toBe(0);
    expect(r.ok && r.value.schedule.rows.length).toBe(0);
    expect(r.ok && r.value.monthly.totalHousing).toBe(525);
  });

  it("keeps maintenance separate from the mortgage payment", () => {
    const r = calculatePayment({ ...base, maintenanceMode: "annualPercentOfPrice", maintenance: 1 });
    if (!r.ok) throw new Error();
    expect(r.value.monthlyMaintenance).toBe(312.5);
    expect(r.value.monthly.totalHousing).toBe(2323.65);
    expect(r.value.totalWithMaintenance).toBe(2636.15);
  });

  it("supports property tax as a percentage of price", () => {
    const r = calculatePayment({ ...base, propertyTaxMode: "percentOfPrice", propertyTax: 1.2 });
    expect(r.ok && r.value.monthly.propertyTax).toBe(375);
  });

  it("rejects invalid inputs with field errors", () => {
    const cases: Array<[Partial<PaymentInputs>, string]> = [
      [{ ...base, purchasePrice: -1 }, "purchasePrice"],
      [{ ...base, purchasePrice: NaN }, "purchasePrice"],
      [{ ...base, purchasePrice: Infinity }, "purchasePrice"],
      [{ ...base, purchasePrice: 100_000_001 }, "purchasePrice"],
      [{ ...base, downPayment: 400_000 }, "downPayment"],
      [{ ...base, downPayment: -5 }, "downPayment"],
      [{ ...base, annualRatePct: 31 }, "annualRatePct"],
      [{ ...base, annualRatePct: -0.1 }, "annualRatePct"],
      [{ ...base, termMonths: 360.5 }, "termMonths"],
      [{ ...base, termMonths: 6 }, "termMonths"],
      [{ ...base, monthlyHoa: Number.NEGATIVE_INFINITY }, "monthlyHoa"],
      [{ ...base, propertyTaxMode: "weekly" as never }, "propertyTaxMode"],
      [{ ...base, annualInsurance: undefined }, "annualInsurance"],
    ];
    for (const [input, field] of cases) {
      const r = calculatePayment(input);
      expect(r.ok, field).toBe(false);
      if (!r.ok) expect(r.errors.map((e) => e.field)).toContain(field);
    }
  });

  it("handles a zero-price scenario without dividing by zero", () => {
    const r = calculatePayment({ ...base, purchasePrice: 0, downPayment: 0 });
    expect(r.ok && r.value.monthly.principalAndInterest).toBe(0);
    expect(r.ok && r.value.downPaymentPct).toBe(0);
  });
});

describe("down payment synchronization helpers", () => {
  it("round-trips dollars and percent", () => {
    expect(downPaymentFromPercent(375000, 20)).toBe(75000);
    expect(downPaymentPercent(375000, 75000)).toBe(20);
    expect(downPaymentFromPercent(333333, 3.5)).toBe(11666.66);
    expect(downPaymentPercent(0, 1000)).toBe(0);
    expect(downPaymentFromPercent(NaN, 5)).toBe(0);
  });
});
