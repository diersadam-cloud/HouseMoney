-- Initial calculator assumption snapshot, inserted as PENDING REVIEW.
-- It is not approved by this migration. A reviewer must approve it (or a later
-- version) in the staff dashboard before it is labeled as reviewed publicly.
-- Source of truth: src/modules/calculators/assumptions/v2026.11-illustrative.json
-- (a unit test verifies the two stay identical).
insert into public.calculator_assumption_versions (version_label, "values", rationale)
values (
  'v2026.11-illustrative',
  $json${"payment":{"purchasePrice":350000,"downPaymentPct":10,"annualRatePct":6.5,"termMonths":360,"propertyTaxMode":"percentOfPrice","propertyTax":1.1,"annualInsurance":1800,"monthlyHoa":0,"maintenanceMode":"annualPercentOfPrice","maintenance":1},"affordability":{"grossAnnualIncome":95000,"monthlyDebts":450,"downPayment":30000,"annualRatePct":6.5,"termMonths":360,"propertyTaxMode":"percentOfPrice","propertyTax":1.1,"annualInsurance":1800,"monthlyHoa":0,"housingRatioPct":28,"totalDebtRatioPct":36,"maintenanceMode":"annualPercentOfPrice","maintenance":1},"cashToClose":{"purchasePrice":350000,"downPayment":35000,"fees":[{"label":"Lender fees","amount":2500},{"label":"Appraisal","amount":600},{"label":"Title and settlement","amount":2200},{"label":"Recording and transfer taxes","amount":1200}],"pointsPct":0,"prepaids":[{"label":"Prepaid interest","amount":900},{"label":"First-year homeowners insurance","amount":1800}],"initialEscrow":1500,"sellerCredits":0,"lenderCredits":0,"earnestMoney":5000,"reserves":0,"movingCosts":0},"illustrativeMortgageInsurance":{"annualPercentOfLoan":0.5,"basis":"Illustrative placeholder for demonstration only: an annual premium equal to 0.5% of the original loan amount, divided by 12. Actual mortgage insurance depends on loan type, down payment, credit profile, and insurer. Replace it with the figure from a Loan Estimate."},"rateLabel":"Illustrative example rate \u2014 not a current market rate or an offer."}$json$::jsonb,
  'Initial illustrative starting values for educational calculators. Values are round, clearly labeled examples, not market data. Requires review before approval.'
)
on conflict (version_label) do nothing;
