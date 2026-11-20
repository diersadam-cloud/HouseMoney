/**
 * Decimal configuration for the House Money calculation engine.
 *
 * - All arithmetic uses decimal.js with 40 significant digits.
 * - Currency amounts are U.S. dollars. Displayed/returned money values are
 *   rounded to cents using ROUND_HALF_UP (conventional commercial rounding).
 * - Intermediate values are never rounded except where a convention requires
 *   it (scheduled payment, per-period interest in the amortization schedule).
 *
 * This module has no dependency on React, the database, or any network API.
 */
import DecimalBase from "decimal.js";

export const D = DecimalBase.clone({
  precision: 40,
  rounding: DecimalBase.ROUND_HALF_UP,
  toExpNeg: -40,
  toExpPos: 40,
});
export type Dec = InstanceType<typeof D>;

export const ZERO = new D(0);
export const ONE = new D(1);
export const TWELVE = new D(12);
export const HUNDRED = new D(100);

/** Round to cents, half-up. */
export function cents(x: Dec): Dec {
  return x.toDecimalPlaces(2, D.ROUND_HALF_UP);
}

/** Convert a Decimal money amount into a JS number rounded to cents. Safe below 2^53 / 100. */
export function toMoney(x: Dec): number {
  return cents(x).toNumber();
}

/** Round down to whole dollars. Used for solved purchase prices so a result never exceeds a budget. */
export function floorDollars(x: Dec): Dec {
  return x.toDecimalPlaces(0, D.ROUND_FLOOR);
}

export function dec(x: number | string | Dec): Dec {
  return new D(x);
}

export function maxDec(a: Dec, b: Dec): Dec {
  return a.greaterThan(b) ? a : b;
}

export function minDec(a: Dec, b: Dec): Dec {
  return a.lessThan(b) ? a : b;
}
