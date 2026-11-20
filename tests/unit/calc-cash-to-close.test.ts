import { describe, expect, it } from "vitest";
import { calculateCashToClose, type CashToCloseInputs } from "@/modules/calculators/engine";

const fixture: CashToCloseInputs = {
  purchasePrice: 400_000,
  downPayment: 40_000,
  loanAmount: null,
  fees: [{ label: "Lender, title, and recording fees", amount: 8_000 }],
  pointsPct: 0,
  prepaids: [{ label: "Prepaid interest and insurance", amount: 1_800 }],
  initialEscrow: 1_200,
  sellerCredits: 2_000,
  lenderCredits: 0,
  earnestMoney: 5_000,
  reserves: 0,
  movingCosts: 0,
};

describe("cash to close", () => {
  it("matches the specified fixture: $49,000 commitment, $44,000 due", () => {
    const r = calculateCashToClose(fixture);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.value.prepaids + r.value.initialEscrow).toBe(3000);
    expect(r.value.totalCashCommitment).toBe(49_000);
    expect(r.value.additionalCashDue).toBe(44_000);
    expect(r.value.flags).toEqual([]);
  });

  it("points use the loan principal, not the price", () => {
    const r = calculateCashToClose({ ...fixture, pointsPct: 1 });
    if (!r.ok) throw new Error();
    expect(r.value.loanAmount).toBe(360_000);
    expect(r.value.pointsCost).toBe(3600);
    expect(r.value.totalCashCommitment).toBe(52_600);
  });

  it("points use an explicitly specified loan principal", () => {
    const r = calculateCashToClose({ ...fixture, pointsPct: 0.5, loanAmount: 300_000 });
    expect(r.ok && r.value.pointsCost).toBe(1500);
  });

  it("keeps reserves and moving costs out of cash due at closing", () => {
    const r = calculateCashToClose({ ...fixture, reserves: 6000, movingCosts: 2500 });
    if (!r.ok) throw new Error();
    expect(r.value.additionalCashDue).toBe(44_000);
    expect(r.value.totalPlanningCash).toBe(52_500);
  });

  it("flags excess credits and negative cash for review", () => {
    const r = calculateCashToClose({ ...fixture, downPayment: 0, sellerCredits: 20_000, earnestMoney: 0 });
    if (!r.ok) throw new Error();
    expect(r.value.flags).toContain("excess_credits");
    expect(r.value.flags).toContain("negative_cash_due");
    expect(r.value.additionalCashDue).toBeLessThan(0);
  });

  it("flags possible double counting", () => {
    const r = calculateCashToClose({
      ...fixture,
      pointsPct: 1,
      fees: [
        { label: "Discount points", amount: 3600 },
        { label: "Prepaid interest", amount: 500 },
        { label: "Escrow deposit", amount: 900 },
        { label: "Title", amount: 1 },
        { label: "title", amount: 1 },
      ],
    });
    if (!r.ok) throw new Error();
    expect(r.value.flags).toEqual(
      expect.arrayContaining([
        "possible_double_count_points",
        "possible_double_count_prepaids",
        "possible_double_count_escrow",
        "duplicate_line_item",
      ]),
    );
  });

  it("supports a fully cash-funded purchase", () => {
    const r = calculateCashToClose({ ...fixture, downPayment: 400_000, pointsPct: 2 });
    if (!r.ok) throw new Error();
    expect(r.value.loanAmount).toBe(0);
    expect(r.value.pointsCost).toBe(0);
  });

  it("rejects invalid inputs", () => {
    for (const bad of [
      { downPayment: 500_000 },
      { purchasePrice: NaN },
      { fees: [{ label: "x", amount: -1 }] },
      { fees: "nope" as never },
      { pointsPct: 11 },
      { earnestMoney: Infinity },
      { loanAmount: 900_000 },
      { fees: Array.from({ length: 31 }, () => ({ label: "x", amount: 1 })) },
    ]) {
      expect(calculateCashToClose({ ...fixture, ...bad }).ok).toBe(false);
    }
  });

  it("rounds to cents", () => {
    const r = calculateCashToClose({ ...fixture, fees: [{ label: "a", amount: 0.105 }, { label: "b", amount: 0.105 }] });
    expect(r.ok && r.value.transactionFees).toBe(0.21);
  });
});
