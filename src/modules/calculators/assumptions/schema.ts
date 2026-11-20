import { z } from "zod";
import bundled from "./v2026.11-illustrative.json";

const money = z.number().finite().min(0).max(100_000_000);
const lineItem = z.object({ label: z.string().min(1).max(80), amount: money });
const housing = {
  annualRatePct: z.number().min(0).max(30),
  termMonths: z.number().int().min(12).max(480),
  propertyTaxMode: z.enum(["annualDollars", "percentOfPrice"]),
  propertyTax: z.number().min(0),
  annualInsurance: money,
  monthlyHoa: money,
  maintenanceMode: z.enum(["none", "monthlyDollars", "annualPercentOfPrice"]),
  maintenance: z.number().min(0),
};

export const assumptionValuesSchema = z.object({
  payment: z.object({ purchasePrice: money, downPaymentPct: z.number().min(0).max(100), ...housing }),
  affordability: z.object({
    grossAnnualIncome: money,
    monthlyDebts: money,
    downPayment: money,
    housingRatioPct: z.number().min(1).max(100),
    totalDebtRatioPct: z.number().min(1).max(100),
    ...housing,
  }),
  cashToClose: z.object({
    purchasePrice: money,
    downPayment: money,
    fees: z.array(lineItem).max(30),
    pointsPct: z.number().min(0).max(10),
    prepaids: z.array(lineItem).max(30),
    initialEscrow: money,
    sellerCredits: money,
    lenderCredits: money,
    earnestMoney: money,
    reserves: money,
    movingCosts: money,
  }),
  illustrativeMortgageInsurance: z.object({ annualPercentOfLoan: z.number().min(0).max(5), basis: z.string().min(20) }),
  rateLabel: z.string().min(10),
});

export type AssumptionValues = z.infer<typeof assumptionValuesSchema>;

export type AssumptionSnapshot = {
  versionLabel: string;
  status: "approved" | "pending_review";
  approvedAt: string | null;
  approvedBy: string | null;
  values: AssumptionValues;
};

export const BUNDLED_VERSION_LABEL = "v2026.11-illustrative";
export const bundledValues: AssumptionValues = assumptionValuesSchema.parse(bundled);
