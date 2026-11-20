# Calculation methods

Engine: `src/modules/calculators/engine/` — **version 1.0.0** (`version.ts`).
The engine is plain TypeScript with one dependency (`decimal.js` 10.6.0). It imports nothing from React, Next.js, Supabase, or any network API (enforced by `tests/unit/architecture.test.ts`). Calculators run entirely in the visitor's browser.

## Scope

- Educational, **fixed-rate, fully amortizing** loans with monthly payments.
- No program-specific underwriting, eligibility, APR calculation, adjustable rates, or lender pricing.
- The rate entered is the **note rate**, not the APR; every calculator says so.

## Numbers, precision, and rounding

| Topic | Convention |
| --- | --- |
| Currency | U.S. dollars |
| Arithmetic | `decimal.js`, 40 significant digits, `ROUND_HALF_UP` |
| Money outputs | Rounded half-up to cents at the end of each component |
| Scheduled payment | Rounded half-up to the cent |
| Monthly interest in the schedule | `balance × r`, rounded half-up to the cent each month |
| Final payment | Repays the exact remaining balance (+ that month's interest) |
| Solved purchase prices | Floored to whole dollars, then verified against cent-rounded components |
| Percent display | Down payment % kept to 4 decimals in inputs, shown to 2 |

## Supported ranges and errors

Inputs are validated by the engine (`validation.ts`). Non-finite values (`NaN`, `±Infinity`), missing values, negatives, non-integer terms, and out-of-range values return field-level errors — never a result.

| Input | Range |
| --- | --- |
| Prices, incomes, fees, budgets, credits | $0 – $100,000,000 |
| Monthly amounts (HOA, debts, budgets, MI $) | $0 – $1,000,000 |
| Interest rate | 0% – 30% |
| Term | 12 – 480 months (UI offers 10–40 years) |
| Housing / total-debt ratios | 1% – 100% |
| Property tax as % of price | 0% – 10% per year |
| Mortgage insurance (illustrative %) | 0% – 5% of loan per year |
| Points | 0 – 10 points |
| Line items | ≤ 30 per list, labels ≤ 80 chars |
| Down payment | $0 – purchase price |

Zero interest, zero loan balance, zero price, and fully cash-funded purchases are supported.

## Mortgage payment

For principal **P**, monthly rate **r = annual % ÷ 100 ÷ 12**, and **n** payments:

- **M = P × r ÷ (1 − (1 + r)^−n)**, rounded to the cent.
- If **r = 0**: **M = P ÷ n**.
- If **P = 0**: principal & interest, and mortgage insurance, are $0; there is no schedule.

Monthly components, shown separately:

| Component | Formula |
| --- | --- |
| Principal & interest | M |
| Property tax | annual $ ÷ 12, **or** price × annual % ÷ 12 (explicit mode) |
| Homeowners insurance | annual $ ÷ 12 |
| HOA | as entered (monthly) |
| Mortgage insurance | none; **or** user-entered monthly $; **or** illustrative: loan × annual % ÷ 12. Zero when there is no loan. Never applied automatically. |
| **Total monthly housing payment** | sum of the above |
| Maintenance (separate) | none; monthly $; or price × annual % ÷ 12. **Not** part of the mortgage payment; shown as a separate ownership-budget line. |

Down payment dollars and percent stay synchronized in the UI: editing either recomputes the other from the current price; editing the price keeps whichever the visitor last edited fixed.

### Amortization

Each month: interest = round(balance × r); principal = M − interest; in the final month (or if the principal portion would exceed the balance) principal = remaining balance. Therefore **Σ principal = P exactly** and the last balance is $0. The yearly table and chart are derived from the monthly rows; the table is the chart's text alternative.

No mortgage-insurance cancellation date is predicted.

## Affordability — "Illustrative budget estimate"

1. Gross monthly income **G = annual ÷ 12**.
2. Housing limit = G × housing ratio. Total-debt limit = G × total-debt ratio − existing monthly debts.
3. **Payment ceiling = min(housing limit, total-debt limit).** The binding ratio is reported.
4. Monthly cost as a function of price **H** is piecewise linear:
   - for H ≤ down payment D (no loan): `fixed + priceRate × H`
   - for H > D: `fixed + loanFixed + priceRate × H + loanRate × (H − D)`
   where `fixed` = insurance/12 + HOA (+ flat tax/12), `priceRate` = tax%/12 (when tax is a % of price), `loanRate` = payment factor `r/(1−(1+r)^−n)` (or `1/n`) + illustrative MI%/12, `loanFixed` = flat monthly MI.
5. The maximum price is solved in **closed form**, floored to whole dollars, then **verified** against the cent-rounded payment components; if rounding pushes the total over the ceiling the price steps down until it fits. No numerical search cap is ever reported as a result.
6. Results:
   - `ok` with price, loan, monthly breakdown, and whether it is all-cash (price ≤ down payment);
   - `infeasible` with a reason: no income; debts already exceed the total-debt ratio; fixed costs exceed the budget; flat MI makes any loan exceed the budget; budget is $0;
   - `above_supported_range` when the solved price would exceed $100,000,000 — no number is shown.
7. **Comfortable ownership budget** (optional): the same solve against a visitor-entered monthly budget, with the maintenance allowance **included**. The ratio result excludes maintenance. The tighter (lower) of the two is reported.
8. **Sensitivity**: the same inputs solved at the visitor's ratios plus example pairs 25/33, 28/36, 31/43 — labeled as budgeting examples, not lender rules.

Closing costs, prepaids, and reserves are always disclosed as needing separate funding. No approval, qualification, or recommendation language is used.

## Cash to close

```
closing costs before credits = transaction fees + points + prepaids + initial escrow
points                       = loan principal × points% (loan principal = price − down payment, unless specified)
total cash commitment        = down payment + closing costs before credits − (seller credits + lender credits)
additional cash due          = total cash commitment − earnest money already deposited
planning total               = additional cash due + reserves + moving costs   (separate; not due at closing)
```

Review flags (never presented as cash back): credits exceed costs; negative cash due; earnest money exceeds commitment; a fee label looks like points/prepaids/escrow while those are also entered separately; duplicate line-item labels.

## Required checks (all automated)

| Check | Result | Test |
| --- | --- | --- |
| $300,000, 6%, 360 months | **$1,798.65** | `tests/unit/calc-payment.test.ts`, `tests/e2e/calculators.spec.ts` |
| $120,000, 0%, 120 months | **$1,000.00** | unit + e2e |
| Principal repayments reconcile to principal (5 scenarios incl. 29.99%, 480 months) | exact | unit |
| Independent float oracle across 120 P/rate/term combinations | matches to the cent | unit |
| Down-payment increases never increase loan payment (incl. illustrative MI) | holds | unit |
| Cash-to-close fixture: $40,000 + $8,000 + $3,000 − $2,000 = **$49,000**; minus $5,000 earnest = **$44,000** | exact | unit + e2e |
| Zero / negative / NaN / Infinity / oversized / non-integer inputs | rejected with field errors | unit + e2e |
| Infeasible budgets, excessive debts, all-cash, above-range | explicit states | unit + e2e |
| Calculator results unaffected by sponsorship | engine has no advertising imports; calculator components never import placement code; no sponsor units on calculator pages | unit + e2e |

## Starting values (assumption snapshots)

Public defaults come from the **approved** row in `calculator_assumption_versions`. Snapshots are immutable (trigger-enforced); changing a default means creating a new version that someone **other than its author** with review permission approves. Until a snapshot is approved, calculators use the bundled `v2026.11-illustrative` values and say "illustrative examples awaiting editorial review." The bundled JSON and its data migration are checked for equality by a unit test.

The illustrative mortgage-insurance rate (0.5%/yr of the loan) is a labeled placeholder with its basis shown; it is never applied unless the visitor chooses it.

## Change control

- **Formula, rounding, or range changes** → code review, bump `CALCULATION_ENGINE_VERSION`, update this document, all financial tests must pass in CI.
- **Default-value changes** → new assumption snapshot + independent approval in the staff dashboard.
