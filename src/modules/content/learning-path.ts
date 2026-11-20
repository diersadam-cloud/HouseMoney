/** The first-time buyer learning path. Guide slugs are linked only when published. */
export const LEARNING_PATH = [
  {
    id: "budget",
    title: "Know your budget",
    short: "Find a price range that fits your real monthly life.",
    detail: "Before browsing listings, work out what monthly payment fits — and how lenders look at your debts.",
    guides: ["how-much-house-fits-your-budget", "what-debt-to-income-ratio-means"],
    tool: { href: "/tools/affordability", label: "Affordability calculator" },
  },
  {
    id: "payment",
    title: "Decode the payment",
    short: "Principal and interest are only part of the bill.",
    detail: "Taxes, insurance, HOA dues, and mortgage insurance can add hundreds a month. See how they stack up.",
    guides: ["what-your-mortgage-payment-includes"],
    tool: { href: "/tools/mortgage-payment", label: "Mortgage payment calculator" },
  },
  {
    id: "cash",
    title: "Plan your cash",
    short: "Down payment, closing costs, and a cushion.",
    detail: "The down payment is one check. Closing costs, prepaids, and reserves are others. Plan for all of them.",
    guides: ["down-payment-vs-closing-costs"],
    tool: { href: "/tools/cash-to-close", label: "Cash to close estimator" },
  },
  {
    id: "compare",
    title: "Compare offers",
    short: "Read Loan Estimates side by side.",
    detail: "Lenders must give you a standard Loan Estimate. Learn which lines to compare and which ones you can shop.",
    guides: ["how-to-compare-loan-estimates"],
    tool: null,
  },
  {
    id: "own",
    title: "Own it",
    short: "Why escrow and bills change after you move in.",
    detail: "Property taxes and insurance premiums change over time — and your escrow payment follows them.",
    guides: ["why-escrow-payments-can-change"],
    tool: { href: "/tools/mortgage-payment", label: "Re-run your payment" },
  },
] as const;
