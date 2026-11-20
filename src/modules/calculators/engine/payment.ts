/**
 * Mortgage payment calculator (educational, fixed-rate only).
 */
import { D, HUNDRED, cents, toMoney } from "./decimal";
import { amortize, type AmortizationSchedule } from "./amortization";
import {
  housingBreakdown,
  monthlyMaintenance,
  validateHousingInputs,
  validateMaintenance,
  type HousingCostInputs,
  type MaintenanceInputs,
  type MonthlyHousingBreakdown,
} from "./housing";
import { Validator, type EngineResult } from "./validation";
import { CALCULATION_ENGINE_VERSION } from "./version";

export type PaymentInputs = HousingCostInputs &
  MaintenanceInputs & {
    purchasePrice: number;
    downPayment: number; // dollars; UI keeps the percent view synchronized
  };

export type PaymentResult = {
  engineVersion: string;
  loanAmount: number;
  downPaymentPct: number;
  loanToValuePct: number;
  monthly: MonthlyHousingBreakdown;
  /** Optional ownership-budget allowance, shown separately from the mortgage payment. */
  monthlyMaintenance: number;
  totalWithMaintenance: number;
  schedule: AmortizationSchedule;
  notes: string[];
};

export function validatePaymentInputs(i: Partial<PaymentInputs>): Validator {
  const v = new Validator();
  const priceOk = v.money("purchasePrice", "Purchase price", i.purchasePrice);
  const downOk = v.money("downPayment", "Down payment", i.downPayment);
  if (priceOk && downOk && (i.downPayment as number) > (i.purchasePrice as number)) {
    v.custom("downPayment", "exceeds_price", "Down payment cannot be more than the purchase price.");
  }
  validateHousingInputs(v, i);
  validateMaintenance(v, i);
  return v;
}

/** Convert a down-payment percentage into dollars (rounded to cents). */
export function downPaymentFromPercent(price: number, pct: number): number {
  if (!Number.isFinite(price) || !Number.isFinite(pct)) return 0;
  return toMoney(new D(price).times(pct).div(HUNDRED));
}

/** Convert down-payment dollars into a percentage of price (4 decimal places). */
export function downPaymentPercent(price: number, down: number): number {
  if (!Number.isFinite(price) || !Number.isFinite(down) || price <= 0) return 0;
  return new D(down).div(price).times(HUNDRED).toDecimalPlaces(4).toNumber();
}

export function calculatePayment(input: Partial<PaymentInputs>): EngineResult<PaymentResult> {
  const v = validatePaymentInputs(input);
  if (!v.ok) return { ok: false, errors: v.errors };
  const i = input as PaymentInputs;

  const price = new D(i.purchasePrice);
  const down = new D(i.downPayment);
  const loan = cents(price.minus(down));
  const monthly = housingBreakdown(price, down, i);
  const maint = cents(monthlyMaintenance(price, i));
  const schedule = amortize(loan, new D(i.annualRatePct), i.termMonths);

  const notes: string[] = [];
  if (loan.isZero()) notes.push("No loan is needed in this scenario, so principal, interest, and mortgage insurance are $0.");
  if (i.annualRatePct === 0 && loan.greaterThan(0))
    notes.push("With a 0% rate, each payment is the loan amount divided by the number of payments.");
  if (schedule.finalPayment !== schedule.scheduledPayment && schedule.rows.length > 0)
    notes.push("The final payment differs slightly from the others because of cent rounding.");

  return {
    ok: true,
    value: {
      engineVersion: CALCULATION_ENGINE_VERSION,
      loanAmount: loan.toNumber(),
      downPaymentPct: price.isZero() ? 0 : down.div(price).times(HUNDRED).toDecimalPlaces(2).toNumber(),
      loanToValuePct: price.isZero() ? 0 : loan.div(price).times(HUNDRED).toDecimalPlaces(2).toNumber(),
      monthly,
      monthlyMaintenance: maint.toNumber(),
      totalWithMaintenance: cents(new D(monthly.totalHousing).plus(maint)).toNumber(),
      schedule,
      notes,
    },
  };
}

