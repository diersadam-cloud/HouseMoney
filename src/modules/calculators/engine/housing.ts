/**
 * Shared monthly housing-cost model used by the payment and affordability
 * calculators. Every component is shown separately to the user.
 */
import { D, type Dec, ZERO, TWELVE, HUNDRED, cents, maxDec } from "./decimal";
import { monthlyPrincipalAndInterest, paymentFactor } from "./amortization";
import { LIMITS, Validator } from "./validation";

export const TAX_MODES = ["annualDollars", "percentOfPrice"] as const;
export type TaxMode = (typeof TAX_MODES)[number];

/**
 * Mortgage insurance:
 * - none: no mortgage insurance.
 * - monthlyDollars: user-entered monthly premium (e.g. from a lender quote).
 * - annualPercentOfLoan: an ILLUSTRATIVE estimate, annual premium as a % of the
 *   original loan amount, divided by 12. The rate is user-visible and editable.
 *   It is never applied automatically and is not a universal PMI rate.
 */
export const MI_MODES = ["none", "monthlyDollars", "annualPercentOfLoan"] as const;
export type MortgageInsuranceMode = (typeof MI_MODES)[number];

export const MAINTENANCE_MODES = ["none", "monthlyDollars", "annualPercentOfPrice"] as const;
export type MaintenanceMode = (typeof MAINTENANCE_MODES)[number];

export type HousingCostInputs = {
  annualRatePct: number;
  termMonths: number;
  propertyTaxMode: TaxMode;
  propertyTax: number; // annual dollars, or annual % of price
  annualInsurance: number;
  monthlyHoa: number;
  mortgageInsuranceMode: MortgageInsuranceMode;
  mortgageInsurance: number; // monthly dollars, or annual % of loan
};

export type MaintenanceInputs = {
  maintenanceMode: MaintenanceMode;
  maintenance: number; // monthly dollars, or annual % of price
};

export type MonthlyHousingBreakdown = {
  principalAndInterest: number;
  propertyTax: number;
  homeownersInsurance: number;
  hoa: number;
  mortgageInsurance: number;
  /** Mortgage payment components + HOA (excludes maintenance). */
  totalHousing: number;
};

export function validateHousingInputs(v: Validator, i: Partial<HousingCostInputs>) {
  v.number("annualRatePct", "Interest rate", i.annualRatePct, { min: 0, max: LIMITS.maxRatePct });
  v.number("termMonths", "Loan term", i.termMonths, {
    min: LIMITS.minTermMonths,
    max: LIMITS.maxTermMonths,
    integer: true,
  });
  if (v.option("propertyTaxMode", "Property tax mode", i.propertyTaxMode, TAX_MODES)) {
    if (i.propertyTaxMode === "percentOfPrice") {
      v.number("propertyTax", "Property tax rate", i.propertyTax, { min: 0, max: LIMITS.maxPropertyTaxPct });
    } else {
      v.money("propertyTax", "Annual property taxes", i.propertyTax);
    }
  }
  v.money("annualInsurance", "Annual homeowners insurance", i.annualInsurance);
  v.money("monthlyHoa", "Monthly HOA dues", i.monthlyHoa, LIMITS.maxMonthlyAmount);
  if (v.option("mortgageInsuranceMode", "Mortgage insurance mode", i.mortgageInsuranceMode, MI_MODES)) {
    if (i.mortgageInsuranceMode === "monthlyDollars") {
      v.money("mortgageInsurance", "Monthly mortgage insurance", i.mortgageInsurance, LIMITS.maxMonthlyAmount);
    } else if (i.mortgageInsuranceMode === "annualPercentOfLoan") {
      v.number("mortgageInsurance", "Mortgage insurance rate", i.mortgageInsurance, {
        min: 0,
        max: LIMITS.maxMiAnnualPct,
      });
    }
  }
}

export function validateMaintenance(v: Validator, i: Partial<MaintenanceInputs>) {
  if (v.option("maintenanceMode", "Maintenance mode", i.maintenanceMode, MAINTENANCE_MODES)) {
    if (i.maintenanceMode === "monthlyDollars") {
      v.money("maintenance", "Monthly maintenance allowance", i.maintenance, LIMITS.maxMonthlyAmount);
    } else if (i.maintenanceMode === "annualPercentOfPrice") {
      v.number("maintenance", "Maintenance allowance rate", i.maintenance, {
        min: 0,
        max: LIMITS.maxMaintenancePct,
      });
    }
  }
}

function monthlyTax(price: Dec, i: HousingCostInputs): Dec {
  if (i.propertyTaxMode === "percentOfPrice") return price.times(i.propertyTax).div(HUNDRED).div(TWELVE);
  return new D(i.propertyTax).div(TWELVE);
}

function monthlyMi(loan: Dec, i: HousingCostInputs): Dec {
  if (loan.lessThanOrEqualTo(0)) return ZERO; // no loan, no mortgage insurance
  if (i.mortgageInsuranceMode === "monthlyDollars") return new D(i.mortgageInsurance);
  if (i.mortgageInsuranceMode === "annualPercentOfLoan") return loan.times(i.mortgageInsurance).div(HUNDRED).div(TWELVE);
  return ZERO;
}

export function monthlyMaintenance(price: Dec, m: MaintenanceInputs): Dec {
  if (m.maintenanceMode === "monthlyDollars") return new D(m.maintenance);
  if (m.maintenanceMode === "annualPercentOfPrice") return price.times(m.maintenance).div(HUNDRED).div(TWELVE);
  return ZERO;
}

/** Monthly housing breakdown at a given price and down payment. Components rounded to cents. */
export function housingBreakdown(price: Dec, downPayment: Dec, i: HousingCostInputs): MonthlyHousingBreakdown {
  const loan = maxDec(price.minus(downPayment), ZERO);
  const pi = monthlyPrincipalAndInterest(loan, new D(i.annualRatePct), i.termMonths);
  const tax = cents(monthlyTax(price, i));
  const ins = cents(new D(i.annualInsurance).div(TWELVE));
  const hoa = cents(new D(i.monthlyHoa));
  const mi = cents(monthlyMi(loan, i));
  const total = pi.plus(tax).plus(ins).plus(hoa).plus(mi);
  return {
    principalAndInterest: pi.toNumber(),
    propertyTax: tax.toNumber(),
    homeownersInsurance: ins.toNumber(),
    hoa: hoa.toNumber(),
    mortgageInsurance: mi.toNumber(),
    totalHousing: total.toNumber(),
  };
}

/**
 * Linear model of monthly cost as a function of price H, used by the
 * affordability solver. For H ≤ down payment (no loan):
 *   cost(H) = fixed + priceRate × H
 * For H > down payment:
 *   cost(H) = fixed + priceRate × H + loanRate × (H − down) [+ fixed monthly MI]
 * Unrounded; the solver verifies rounded results afterwards.
 */
export function linearCostModel(i: HousingCostInputs, maintenance?: MaintenanceInputs) {
  let fixed = new D(i.annualInsurance).div(TWELVE).plus(i.monthlyHoa);
  let priceRate = ZERO;
  if (i.propertyTaxMode === "percentOfPrice") priceRate = priceRate.plus(new D(i.propertyTax).div(HUNDRED).div(TWELVE));
  else fixed = fixed.plus(new D(i.propertyTax).div(TWELVE));
  if (maintenance) {
    if (maintenance.maintenanceMode === "monthlyDollars") fixed = fixed.plus(maintenance.maintenance);
    if (maintenance.maintenanceMode === "annualPercentOfPrice")
      priceRate = priceRate.plus(new D(maintenance.maintenance).div(HUNDRED).div(TWELVE));
  }
  let loanRate = paymentFactor(new D(i.annualRatePct), i.termMonths);
  let loanFixed = ZERO; // costs that switch on only when a loan exists
  if (i.mortgageInsuranceMode === "annualPercentOfLoan")
    loanRate = loanRate.plus(new D(i.mortgageInsurance).div(HUNDRED).div(TWELVE));
  if (i.mortgageInsuranceMode === "monthlyDollars") loanFixed = new D(i.mortgageInsurance);
  return { fixed, priceRate, loanRate, loanFixed };
}
