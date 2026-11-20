/**
 * Affordability calculator: an ILLUSTRATIVE BUDGET ESTIMATE.
 *
 * This is not a qualification, approval, or loan recommendation. Ratio
 * assumptions are user-editable budgeting assumptions, not lender rules.
 *
 * Method (CALCULATION_METHODS.md, "Affordability"):
 * 1. Housing-payment ceiling = min(
 *      gross monthly income × housing ratio,
 *      gross monthly income × total-debt ratio − existing monthly debts).
 * 2. Solve for the highest whole-dollar purchase price whose total monthly
 *    housing cost (P&I + taxes + insurance + HOA + mortgage insurance) is at or
 *    below the ceiling. Costs are piecewise linear in price, so the solution is
 *    computed in closed form, floored to whole dollars, and then verified
 *    against the cent-rounded breakdown (stepping down if rounding exceeds it).
 * 3. Optionally repeat with a comfortable monthly ownership budget that also
 *    includes a maintenance allowance, and report the tighter constraint.
 *
 * A result above the supported range is reported as such, never as a number.
 */
import { D, type Dec, ZERO, TWELVE, HUNDRED, cents, floorDollars, minDec } from "./decimal";
import {
  housingBreakdown,
  linearCostModel,
  monthlyMaintenance,
  validateHousingInputs,
  validateMaintenance,
  type HousingCostInputs,
  type MaintenanceInputs,
  type MonthlyHousingBreakdown,
} from "./housing";
import { LIMITS, Validator, type EngineResult } from "./validation";
import { CALCULATION_ENGINE_VERSION } from "./version";

export type AffordabilityInputs = HousingCostInputs &
  MaintenanceInputs & {
    grossAnnualIncome: number;
    monthlyDebts: number;
    downPayment: number;
    housingRatioPct: number;
    totalDebtRatioPct: number;
    /** Optional comfortable total monthly ownership budget (includes maintenance). null/undefined = not used. */
    ownershipBudgetMonthly?: number | null;
  };

export type InfeasibleReason =
  | "no_income"
  | "debts_exceed_ratio"
  | "fixed_costs_exceed_budget"
  | "loan_costs_exceed_budget"
  | "budget_zero";

export type SolveResult =
  | {
      status: "ok";
      maxPrice: number;
      loanAmount: number;
      allCash: boolean;
      monthly: MonthlyHousingBreakdown;
      monthlyMaintenance: number;
      /** Amount counted against the budget being solved. */
      budgetUsed: number;
    }
  | { status: "infeasible"; reason: InfeasibleReason }
  | { status: "above_supported_range" };

export type SensitivityRow = {
  housingRatioPct: number;
  totalDebtRatioPct: number;
  paymentCeiling: number;
  result: SolveResult;
  isUserSelection: boolean;
};

export type AffordabilityResult = {
  engineVersion: string;
  label: "Illustrative budget estimate";
  grossMonthlyIncome: number;
  housingRatioLimit: number;
  totalDebtRatioLimit: number;
  paymentCeiling: number;
  bindingRatio: "housing" | "totalDebt";
  ratioResult: SolveResult;
  ownershipBudget: number | null;
  ownershipResult: SolveResult | null;
  tighterConstraint: "ratio" | "ownership" | "equal" | null;
  sensitivity: SensitivityRow[];
  notes: string[];
};

/** Example ratio pairs shown for comparison. These are budgeting examples, not lender rules. */
export const EXAMPLE_RATIO_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [25, 33],
  [28, 36],
  [31, 43],
];

export function validateAffordabilityInputs(i: Partial<AffordabilityInputs>): Validator {
  const v = new Validator();
  v.money("grossAnnualIncome", "Gross annual income", i.grossAnnualIncome);
  v.money("monthlyDebts", "Monthly debt payments", i.monthlyDebts, LIMITS.maxMonthlyAmount);
  v.money("downPayment", "Down payment", i.downPayment);
  v.number("housingRatioPct", "Housing ratio", i.housingRatioPct, { min: LIMITS.minRatioPct, max: LIMITS.maxRatioPct });
  v.number("totalDebtRatioPct", "Total debt ratio", i.totalDebtRatioPct, {
    min: LIMITS.minRatioPct,
    max: LIMITS.maxRatioPct,
  });
  if (i.ownershipBudgetMonthly !== null && i.ownershipBudgetMonthly !== undefined) {
    v.money("ownershipBudgetMonthly", "Monthly ownership budget", i.ownershipBudgetMonthly, LIMITS.maxMonthlyAmount);
  }
  validateHousingInputs(v, i);
  validateMaintenance(v, i);
  return v;
}

/**
 * Highest whole-dollar price whose monthly cost is ≤ budget.
 * `includeMaintenance` adds the maintenance allowance to the cost being tested.
 */
export function solveMaxPrice(
  budget: Dec,
  down: Dec,
  i: HousingCostInputs & MaintenanceInputs,
  includeMaintenance: boolean,
): SolveResult {
  if (budget.lessThanOrEqualTo(0)) return { status: "infeasible", reason: "budget_zero" };
  const m = linearCostModel(i, includeMaintenance ? i : undefined);

  if (m.fixed.greaterThan(budget)) return { status: "infeasible", reason: "fixed_costs_exceed_budget" };

  const costAtDown = m.fixed.plus(m.priceRate.times(down));
  let exact: Dec;
  if (costAtDown.greaterThan(budget)) {
    // Budget is exhausted before the down payment is fully used: an all-cash price below the down payment.
    exact = budget.minus(m.fixed).div(m.priceRate); // priceRate > 0 here because costAtDown > fixed
  } else if (costAtDown.plus(m.loanFixed).greaterThan(budget)) {
    // Any loan would trigger fixed mortgage-insurance costs that exceed the budget.
    exact = down;
    if (down.isZero()) return { status: "infeasible", reason: "loan_costs_exceed_budget" };
  } else {
    const slope = m.priceRate.plus(m.loanRate);
    exact = down.plus(budget.minus(costAtDown).minus(m.loanFixed).div(slope));
  }

  if (exact.greaterThan(LIMITS.maxAmount)) return { status: "above_supported_range" };

  let price = floorDollars(exact);
  const cost = (p: Dec) => {
    const b = housingBreakdown(p, down, i);
    const maint = includeMaintenance ? cents(monthlyMaintenance(p, i)) : ZERO;
    return { b, maint, total: new D(b.totalHousing).plus(maint) };
  };

  // Verify against cent-rounded components; step down if rounding pushed the total over budget.
  let c = cost(price);
  const slope = m.priceRate.plus(m.loanRate);
  for (let guard = 0; c.total.greaterThan(budget) && guard < 1000; guard++) {
    const excess = c.total.minus(budget);
    const step = slope.greaterThan(0) ? Math.max(1, excess.div(slope).ceil().toNumber()) : 1;
    price = price.minus(step);
    if (price.lessThan(0)) return { status: "infeasible", reason: "fixed_costs_exceed_budget" };
    c = cost(price);
  }
  if (c.total.greaterThan(budget)) return { status: "infeasible", reason: "fixed_costs_exceed_budget" };

  const loan = price.greaterThan(down) ? price.minus(down) : ZERO;
  return {
    status: "ok",
    maxPrice: price.toNumber(),
    loanAmount: cents(loan).toNumber(),
    allCash: loan.isZero(),
    monthly: c.b,
    monthlyMaintenance: c.maint.toNumber(),
    budgetUsed: cents(c.total).toNumber(),
  };
}

function ceilingFor(gmi: Dec, debts: Dec, hr: number, dti: number) {
  const housingLimit = gmi.times(hr).div(HUNDRED);
  const totalLimit = gmi.times(dti).div(HUNDRED).minus(debts);
  return {
    housingLimit,
    totalLimit,
    ceiling: minDec(housingLimit, totalLimit),
    binding: (totalLimit.lessThan(housingLimit) ? "totalDebt" : "housing") as "housing" | "totalDebt",
  };
}

function solveForRatios(gmi: Dec, debts: Dec, hr: number, dti: number, i: AffordabilityInputs): SolveResult {
  if (gmi.isZero()) return { status: "infeasible", reason: "no_income" };
  const { totalLimit, ceiling } = ceilingFor(gmi, debts, hr, dti);
  if (totalLimit.lessThanOrEqualTo(0)) return { status: "infeasible", reason: "debts_exceed_ratio" };
  return solveMaxPrice(cents(ceiling), new D(i.downPayment), i, false);
}

export function calculateAffordability(input: Partial<AffordabilityInputs>): EngineResult<AffordabilityResult> {
  const v = validateAffordabilityInputs(input);
  if (!v.ok) return { ok: false, errors: v.errors };
  const i = input as AffordabilityInputs;

  const gmi = new D(i.grossAnnualIncome).div(TWELVE);
  const debts = new D(i.monthlyDebts);
  const { housingLimit, totalLimit, ceiling, binding } = ceilingFor(gmi, debts, i.housingRatioPct, i.totalDebtRatioPct);
  const ratioResult = solveForRatios(gmi, debts, i.housingRatioPct, i.totalDebtRatioPct, i);

  const ownershipBudget =
    i.ownershipBudgetMonthly === null || i.ownershipBudgetMonthly === undefined ? null : i.ownershipBudgetMonthly;
  const ownershipResult =
    ownershipBudget === null ? null : solveMaxPrice(new D(ownershipBudget), new D(i.downPayment), i, true);

  let tighter: AffordabilityResult["tighterConstraint"] = null;
  if (ownershipResult) {
    const a = ratioResult.status === "ok" ? ratioResult.maxPrice : ratioResult.status === "infeasible" ? -1 : Infinity;
    const b =
      ownershipResult.status === "ok" ? ownershipResult.maxPrice : ownershipResult.status === "infeasible" ? -1 : Infinity;
    tighter = a === b ? "equal" : a < b ? "ratio" : "ownership";
  }

  const pairs: Array<[number, number, boolean]> = [[i.housingRatioPct, i.totalDebtRatioPct, true]];
  for (const [h, t] of EXAMPLE_RATIO_PAIRS) {
    if (!(h === i.housingRatioPct && t === i.totalDebtRatioPct)) pairs.push([h, t, false]);
  }
  const sensitivity: SensitivityRow[] = pairs.map(([h, t, isUser]) => ({
    housingRatioPct: h,
    totalDebtRatioPct: t,
    paymentCeiling: Math.max(0, cents(ceilingFor(gmi, debts, h, t).ceiling).toNumber()),
    result: solveForRatios(gmi, debts, h, t, i),
    isUserSelection: isUser,
  }));

  const notes = [
    "Closing costs, prepaid items, and cash reserves need separate funding beyond the down payment.",
    "Ratios are budgeting assumptions you can edit. Lenders apply their own criteria.",
  ];
  if (ratioResult.status === "ok" && ratioResult.allCash)
    notes.push("Your down payment covers the full estimated price, so no loan is assumed.");

  return {
    ok: true,
    value: {
      engineVersion: CALCULATION_ENGINE_VERSION,
      label: "Illustrative budget estimate",
      grossMonthlyIncome: cents(gmi).toNumber(),
      housingRatioLimit: cents(housingLimit).toNumber(),
      totalDebtRatioLimit: cents(totalLimit).toNumber(),
      paymentCeiling: Math.max(0, cents(ceiling).toNumber()),
      bindingRatio: binding,
      ratioResult,
      ownershipBudget,
      ownershipResult,
      tighterConstraint: tighter,
      sensitivity,
      notes,
    },
  };
}

export const INFEASIBLE_MESSAGES: Record<InfeasibleReason, string> = {
  no_income: "Enter a gross income above $0 to estimate a ratio-based budget.",
  debts_exceed_ratio:
    "Your existing monthly debts already meet or exceed the total-debt ratio you selected, so no housing payment fits within it.",
  fixed_costs_exceed_budget:
    "The fixed costs you entered (such as insurance, HOA, or flat property taxes) are larger than the monthly budget, so no price fits.",
  loan_costs_exceed_budget:
    "The flat monthly mortgage insurance you entered would exceed the budget with any loan, and there is no down payment to buy without one.",
  budget_zero: "The monthly budget is $0, so no price fits.",
};
