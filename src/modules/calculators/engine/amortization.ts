/**
 * Fixed-rate, fully amortizing loan math.
 *
 * Conventions (documented in CALCULATION_METHODS.md):
 * - Monthly periodic rate r = annual nominal rate / 12.
 * - Scheduled payment M = P × r / (1 − (1 + r)^(−n)); when r = 0, M = P / n.
 * - M is rounded half-up to the cent.
 * - Each period's interest = balance × r, rounded half-up to the cent.
 * - Principal = M − interest, except the final payment, which repays the exact
 *   remaining balance (final-payment adjustment). Principal repayments therefore
 *   always sum exactly to the original principal.
 */
import { D, type Dec, ZERO, ONE, TWELVE, HUNDRED, cents } from "./decimal";

export function monthlyRate(annualRatePct: Dec): Dec {
  return annualRatePct.div(HUNDRED).div(TWELVE);
}

/** Unrounded payment factor f such that M = P × f. */
export function paymentFactor(annualRatePct: Dec, termMonths: number): Dec {
  const n = new D(termMonths);
  const r = monthlyRate(annualRatePct);
  if (r.isZero()) return ONE.div(n);
  return r.div(ONE.minus(ONE.plus(r).pow(n.neg())));
}

/** Scheduled monthly principal-and-interest payment, rounded to cents. */
export function monthlyPrincipalAndInterest(principal: Dec, annualRatePct: Dec, termMonths: number): Dec {
  if (principal.lessThanOrEqualTo(0)) return ZERO;
  return cents(principal.times(paymentFactor(annualRatePct, termMonths)));
}

export type AmortizationRow = {
  month: number;
  payment: number;
  principal: number;
  interest: number;
  balance: number;
};

export type AmortizationYear = {
  year: number;
  principal: number;
  interest: number;
  endingBalance: number;
};

export type AmortizationSchedule = {
  scheduledPayment: number;
  rows: AmortizationRow[];
  years: AmortizationYear[];
  totalInterest: number;
  totalPrincipal: number;
  totalPaid: number;
  finalPayment: number;
  payoffMonths: number;
};

export function amortize(principal: Dec, annualRatePct: Dec, termMonths: number): AmortizationSchedule {
  const empty: AmortizationSchedule = {
    scheduledPayment: 0,
    rows: [],
    years: [],
    totalInterest: 0,
    totalPrincipal: 0,
    totalPaid: 0,
    finalPayment: 0,
    payoffMonths: 0,
  };
  if (principal.lessThanOrEqualTo(0)) return empty;

  const r = monthlyRate(annualRatePct);
  const M = monthlyPrincipalAndInterest(principal, annualRatePct, termMonths);
  let balance = cents(principal);
  let totalInterest = ZERO;
  let totalPrincipal = ZERO;
  const rows: AmortizationRow[] = [];
  const years: AmortizationYear[] = [];
  let yearPrincipal = ZERO;
  let yearInterest = ZERO;
  let finalPayment = ZERO;

  for (let k = 1; k <= termMonths && balance.greaterThan(0); k++) {
    const interest = cents(balance.times(r));
    let principalPart = M.minus(interest);
    let payment = M;
    if (k === termMonths || principalPart.greaterThanOrEqualTo(balance)) {
      principalPart = balance;
      payment = balance.plus(interest);
    }
    balance = balance.minus(principalPart);
    totalInterest = totalInterest.plus(interest);
    totalPrincipal = totalPrincipal.plus(principalPart);
    yearPrincipal = yearPrincipal.plus(principalPart);
    yearInterest = yearInterest.plus(interest);
    finalPayment = payment;
    rows.push({
      month: k,
      payment: payment.toNumber(),
      principal: principalPart.toNumber(),
      interest: interest.toNumber(),
      balance: balance.toNumber(),
    });
    if (k % 12 === 0 || balance.isZero()) {
      years.push({
        year: Math.ceil(k / 12),
        principal: yearPrincipal.toNumber(),
        interest: yearInterest.toNumber(),
        endingBalance: balance.toNumber(),
      });
      yearPrincipal = ZERO;
      yearInterest = ZERO;
    }
  }

  return {
    scheduledPayment: M.toNumber(),
    rows,
    years,
    totalInterest: totalInterest.toNumber(),
    totalPrincipal: totalPrincipal.toNumber(),
    totalPaid: totalInterest.plus(totalPrincipal).toNumber(),
    finalPayment: finalPayment.toNumber(),
    payoffMonths: rows.length,
  };
}
