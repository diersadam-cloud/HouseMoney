/** Household-time-zone formatting helpers (server and client safe). */
export function fmtTime(d: Date | string, tz: string, h24 = false) {
  return new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: !h24, timeZone: tz }).replace(":00 ", " ").replace(" AM", "am").replace(" PM", "pm");
}
export function fmtDay(d: Date | string, tz: string, opts: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric" }) {
  return new Date(d).toLocaleDateString("en-US", { ...opts, timeZone: tz });
}
/** YYYY-MM-DD of an instant in tz. */
export function localDateKey(d: Date | string, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: tz }).format(new Date(d));
}
export function timeRange(start: string, end: string, tz: string, h24 = false) {
  return `${fmtTime(start, tz, h24)} – ${fmtTime(end, tz, h24)}`;
}

/** Money in the household currency (ISO 4217), e.g. "$1.50". */
export const formatMoney = (n: number, currency: string) => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n);
