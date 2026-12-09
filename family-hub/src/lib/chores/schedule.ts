/**
 * When a chore is due. Mirror of SQL `app.chore_due_on` (parity checked in
 * tests/db/chores.test.ts). Dates are local calendar dates (YYYY-MM-DD).
 */
export type ChoreFrequency = "once" | "daily" | "weekly" | "monthly";
export interface ChoreSchedule { frequency: ChoreFrequency; weekdays: number[]; start_date: string }

const parts = (ymd: string) => { const [y, m, d] = ymd.split("-").map(Number) as [number, number, number]; return { y, m, d }; };
const weekday = (ymd: string) => { const { y, m, d } = parts(ymd); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function choreDueOn(c: ChoreSchedule, ymd: string): boolean {
  if (ymd < c.start_date) return false;
  switch (c.frequency) {
    case "once": return ymd === c.start_date;
    case "daily": return true;
    case "weekly": return c.weekdays.includes(weekday(ymd));
    case "monthly": {
      // Same day of month as the start date; the 29th–31st fall on the last day of shorter months.
      const s = parts(c.start_date), t = parts(ymd);
      return t.d === Math.min(s.d, daysInMonth(t.y, t.m));
    }
  }
}

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function describeSchedule(c: ChoreSchedule): string {
  switch (c.frequency) {
    case "once": return `Once, on ${c.start_date}`;
    case "daily": return "Every day";
    case "weekly": return c.weekdays.length === 7 ? "Every day" : c.weekdays.length ? `Every ${[...c.weekdays].sort().map((d) => WEEKDAY_LABELS[d]).join(", ")}` : "Never (no days chosen)";
    case "monthly": return `Monthly on day ${parts(c.start_date).d}`;
  }
}
