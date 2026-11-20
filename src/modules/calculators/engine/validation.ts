/**
 * Input validation for the calculation engine.
 *
 * Every public engine function validates its inputs and returns a
 * discriminated union instead of throwing for user-caused problems.
 * Non-finite numbers (NaN, ±Infinity), negative amounts, and values
 * outside documented supported ranges are rejected with field-level errors.
 */

export type FieldError = { field: string; code: ValidationCode; message: string };
export type ValidationCode =
  | "required"
  | "not_finite"
  | "negative"
  | "too_large"
  | "too_small"
  | "not_integer"
  | "exceeds_price"
  | "invalid_option";

export type EngineResult<T> = { ok: true; value: T } | { ok: false; errors: FieldError[] };

/** Documented supported ranges. See CALCULATION_METHODS.md. */
export const LIMITS = {
  maxAmount: 100_000_000, // $100 million: price, income, fees, budgets
  maxMonthlyAmount: 1_000_000,
  maxRatePct: 30, // annual nominal interest rate, percent
  minTermMonths: 12,
  maxTermMonths: 480, // 40 years
  maxRatioPct: 100,
  minRatioPct: 1,
  maxPointsPct: 10,
  maxPropertyTaxPct: 10, // annual % of price
  maxMiAnnualPct: 5,
  maxMaintenancePct: 10,
  maxLineItems: 30,
} as const;

export class Validator {
  readonly errors: FieldError[] = [];

  private add(field: string, code: ValidationCode, message: string) {
    this.errors.push({ field, code, message });
  }

  /** Validate a finite number within [min, max]. Returns true when valid. */
  number(
    field: string,
    label: string,
    value: unknown,
    opts: { min?: number; max: number; integer?: boolean },
  ): value is number {
    if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
      this.add(field, "required", `${label} is required.`);
      return false;
    }
    if (typeof value !== "number" || !Number.isFinite(value)) {
      this.add(field, "not_finite", `${label} must be a valid number.`);
      return false;
    }
    const min = opts.min ?? 0;
    if (value < 0 && min >= 0) {
      this.add(field, "negative", `${label} cannot be negative.`);
      return false;
    }
    if (value < min) {
      this.add(field, "too_small", `${label} must be at least ${min.toLocaleString("en-US")}.`);
      return false;
    }
    if (value > opts.max) {
      this.add(field, "too_large", `${label} must be no more than ${opts.max.toLocaleString("en-US")}.`);
      return false;
    }
    if (opts.integer && !Number.isInteger(value)) {
      this.add(field, "not_integer", `${label} must be a whole number.`);
      return false;
    }
    return true;
  }

  money(field: string, label: string, value: unknown, max: number = LIMITS.maxAmount) {
    return this.number(field, label, value, { min: 0, max });
  }

  option<T extends string>(field: string, label: string, value: unknown, options: readonly T[]): value is T {
    if (typeof value !== "string" || !(options as readonly string[]).includes(value)) {
      this.add(field, "invalid_option", `${label} has an unsupported value.`);
      return false;
    }
    return true;
  }

  custom(field: string, code: ValidationCode, message: string) {
    this.add(field, code, message);
  }

  get ok() {
    return this.errors.length === 0;
  }
}
