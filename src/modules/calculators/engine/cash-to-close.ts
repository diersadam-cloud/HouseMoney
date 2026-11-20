/**
 * Cash-to-close estimator (educational).
 *
 *   Total cash commitment = down payment + transaction fees + points
 *                         + prepaids + initial escrow − credits
 *   Additional cash due at closing = total cash commitment − earnest money already deposited
 *
 * Reserves and moving costs are separate planning amounts and are NOT part of
 * cash due at closing. Excess credits or a negative result are flagged for
 * review; they are never presented as guaranteed cash back.
 */
import { D, type Dec, ZERO, HUNDRED, cents } from "./decimal";
import { LIMITS, Validator, type EngineResult } from "./validation";
import { CALCULATION_ENGINE_VERSION } from "./version";

export type LineItem = { label: string; amount: number };

export type CashToCloseInputs = {
  purchasePrice: number;
  downPayment: number;
  /** Loan principal used for points. Defaults to price − down payment when null/undefined. */
  loanAmount?: number | null;
  fees: LineItem[]; // itemized lender, title, appraisal, recording, transfer-tax, etc.
  pointsPct: number; // discount points as % of loan principal (1 point = 1%)
  prepaids: LineItem[]; // prepaid interest, first-year insurance premium, etc.
  initialEscrow: number; // initial escrow account deposit
  sellerCredits: number;
  lenderCredits: number;
  earnestMoney: number; // already deposited
  reserves: number; // planning amount, separate
  movingCosts: number; // planning amount, separate
};

export type ReviewFlag =
  | "excess_credits"
  | "negative_cash_due"
  | "possible_double_count_points"
  | "possible_double_count_prepaids"
  | "possible_double_count_escrow"
  | "earnest_exceeds_commitment"
  | "duplicate_line_item";

export type CashToCloseResult = {
  engineVersion: string;
  loanAmount: number;
  downPayment: number;
  transactionFees: number;
  pointsCost: number;
  prepaids: number;
  initialEscrow: number;
  totalCredits: number;
  /** Fees, points, prepaids and escrow, before credits. */
  closingCostsBeforeCredits: number;
  totalCashCommitment: number;
  earnestMoney: number;
  additionalCashDue: number;
  reserves: number;
  movingCosts: number;
  /** Additional cash due + reserves + moving (planning view; not cash due at closing). */
  totalPlanningCash: number;
  flags: ReviewFlag[];
};

const POINTS_RE = /\b(points?|discount)\b/i;
const PREPAID_RE = /\b(prepaid|per[- ]?diem|prepaid interest)\b/i;
const ESCROW_RE = /\b(escrow|impound)\b/i;

function sumItems(v: Validator, field: string, label: string, items: unknown): Dec {
  if (!Array.isArray(items)) {
    v.custom(field, "invalid_option", `${label} must be a list.`);
    return ZERO;
  }
  if (items.length > LIMITS.maxLineItems) {
    v.custom(field, "too_large", `${label} can have at most ${LIMITS.maxLineItems} items.`);
    return ZERO;
  }
  let total = ZERO;
  items.forEach((it, idx) => {
    const item = it as Partial<LineItem>;
    if (typeof item?.label !== "string" || item.label.length > 80) {
      v.custom(`${field}.${idx}.label`, "invalid_option", `${label} item ${idx + 1} needs a short label.`);
    }
    if (v.money(`${field}.${idx}.amount`, `${label} item ${idx + 1}`, item?.amount)) {
      total = total.plus(item.amount as number);
    }
  });
  return total;
}

export function calculateCashToClose(input: Partial<CashToCloseInputs>): EngineResult<CashToCloseResult> {
  const v = new Validator();
  const priceOk = v.money("purchasePrice", "Purchase price", input.purchasePrice);
  const downOk = v.money("downPayment", "Down payment", input.downPayment);
  if (priceOk && downOk && (input.downPayment as number) > (input.purchasePrice as number))
    v.custom("downPayment", "exceeds_price", "Down payment cannot be more than the purchase price.");
  if (input.loanAmount !== null && input.loanAmount !== undefined) {
    if (v.money("loanAmount", "Loan amount", input.loanAmount) && priceOk && (input.loanAmount as number) > (input.purchasePrice as number))
      v.custom("loanAmount", "exceeds_price", "Loan amount cannot be more than the purchase price in this estimator.");
  }
  const fees = sumItems(v, "fees", "Transaction fees", input.fees);
  const prepaids = sumItems(v, "prepaids", "Prepaids", input.prepaids);
  v.number("pointsPct", "Points", input.pointsPct, { min: 0, max: LIMITS.maxPointsPct });
  v.money("initialEscrow", "Initial escrow deposit", input.initialEscrow);
  v.money("sellerCredits", "Seller credits", input.sellerCredits);
  v.money("lenderCredits", "Lender credits", input.lenderCredits);
  v.money("earnestMoney", "Earnest money", input.earnestMoney);
  v.money("reserves", "Reserves", input.reserves);
  v.money("movingCosts", "Moving costs", input.movingCosts);
  if (!v.ok) return { ok: false, errors: v.errors };
  const i = input as CashToCloseInputs;

  const price = new D(i.purchasePrice);
  const down = new D(i.downPayment);
  const loan = cents(i.loanAmount === null || i.loanAmount === undefined ? price.minus(down) : new D(i.loanAmount));
  const points = cents(loan.times(i.pointsPct).div(HUNDRED));
  const escrow = new D(i.initialEscrow);
  const credits = new D(i.sellerCredits).plus(i.lenderCredits);
  const costsBeforeCredits = fees.plus(points).plus(prepaids).plus(escrow);
  const total = down.plus(costsBeforeCredits).minus(credits);
  const earnest = new D(i.earnestMoney);
  const due = total.minus(earnest);

  const flags: ReviewFlag[] = [];
  if (credits.greaterThan(costsBeforeCredits)) flags.push("excess_credits");
  if (due.lessThan(0)) flags.push("negative_cash_due");
  if (earnest.greaterThan(total) && total.greaterThanOrEqualTo(0)) flags.push("earnest_exceeds_commitment");
  const feeLabels = i.fees.map((f) => f.label);
  if (i.pointsPct > 0 && feeLabels.some((l) => POINTS_RE.test(l))) flags.push("possible_double_count_points");
  if (prepaids.greaterThan(0) && feeLabels.some((l) => PREPAID_RE.test(l))) flags.push("possible_double_count_prepaids");
  if (escrow.greaterThan(0) && [...feeLabels, ...i.prepaids.map((p) => p.label)].some((l) => ESCROW_RE.test(l)))
    flags.push("possible_double_count_escrow");
  const allLabels = [...i.fees, ...i.prepaids]
    .map((x) => x.label.trim().toLowerCase())
    .filter((l) => l.length > 0);
  if (new Set(allLabels).size !== allLabels.length) flags.push("duplicate_line_item");

  const reserves = new D(i.reserves);
  const moving = new D(i.movingCosts);
  return {
    ok: true,
    value: {
      engineVersion: CALCULATION_ENGINE_VERSION,
      loanAmount: loan.toNumber(),
      downPayment: cents(down).toNumber(),
      transactionFees: cents(fees).toNumber(),
      pointsCost: points.toNumber(),
      prepaids: cents(prepaids).toNumber(),
      initialEscrow: cents(escrow).toNumber(),
      totalCredits: cents(credits).toNumber(),
      closingCostsBeforeCredits: cents(costsBeforeCredits).toNumber(),
      totalCashCommitment: cents(total).toNumber(),
      earnestMoney: cents(earnest).toNumber(),
      additionalCashDue: cents(due).toNumber(),
      reserves: cents(reserves).toNumber(),
      movingCosts: cents(moving).toNumber(),
      totalPlanningCash: cents(due.plus(reserves).plus(moving)).toNumber(),
      flags,
    },
  };
}

export const FLAG_MESSAGES: Record<ReviewFlag, string> = {
  excess_credits:
    "Your credits exceed the closing costs entered. Credit limits depend on the loan program and contract; excess credits are often reduced or unusable. Review with your lender — this is not guaranteed cash back.",
  negative_cash_due:
    "The estimate shows less than $0 due at closing. Treat this as a prompt to review the numbers with your lender and settlement agent, not as money you will receive.",
  earnest_exceeds_commitment:
    "Earnest money already deposited exceeds the estimated total cash commitment. Confirm how the deposit will be applied.",
  possible_double_count_points:
    "A fee label mentions points or a discount, and points are also entered separately. Make sure points are counted only once.",
  possible_double_count_prepaids:
    "A fee label looks like a prepaid item, and prepaids are also entered separately. Make sure each item is counted only once.",
  possible_double_count_escrow:
    "A line item mentions escrow, and an initial escrow deposit is also entered. Make sure escrow is counted only once.",
  duplicate_line_item: "Two line items have the same label. Check that the same cost is not entered twice.",
};
