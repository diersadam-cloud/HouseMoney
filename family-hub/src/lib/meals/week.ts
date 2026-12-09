/** Calendar-date math on YYYY-MM-DD strings (no time zones involved). */
const toUTC = (ymd: string) => { const [y, m, d] = ymd.split("-").map(Number) as [number, number, number]; return Date.UTC(y, m - 1, d); };
export const addDaysYmd = (ymd: string, n: number) => new Date(toUTC(ymd) + n * 86400_000).toISOString().slice(0, 10);
export const weekdayOf = (ymd: string) => new Date(toUTC(ymd)).getUTCDay();
/** First day of the week containing `ymd` (weekStartsOn: 0 = Sunday, 1 = Monday). */
export const weekStart = (ymd: string, weekStartsOn: 0 | 1) => addDaysYmd(ymd, -((weekdayOf(ymd) - weekStartsOn + 7) % 7));
export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDaysYmd(start, i));
export const SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_LABELS: Record<Slot, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack" };
