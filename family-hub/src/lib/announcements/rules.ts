/**
 * Automatic announcements. Pure functions: what is due, and what to say, built only from
 * real household data. A rule with nothing true to say stays silent.
 */
export interface Rule {
  id: string; kind: "bedtime" | "meal" | "chore" | "maintenance" | "event" | "custom"; label: string;
  time: string | null; minutes_before: number | null; weekdays: number[]; text: string | null; last_fired_on: string | null; active: boolean;
}
export interface LocalNow { date: string; minutes: number; weekday: number }

/** Time-of-day rules due now: their time has passed in the last 10 minutes and they haven't fired today. */
export function dueTimeRules(rules: Rule[], now: LocalNow): Rule[] {
  return rules.filter((r) => {
    if (!r.active || r.kind === "event" || !r.time || !r.weekdays.includes(now.weekday)) return false;
    const t = Number(r.time.slice(0, 2)) * 60 + Number(r.time.slice(3, 5));
    return now.minutes >= t && now.minutes - t < 10 && (r.last_fired_on ?? "") < now.date;
  });
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export function mealText(meals: { slot: string; title: string }[], minutes: number): string | null {
  const slot = minutes < 10 * 60 ? "breakfast" : minutes < 15 * 60 ? "lunch" : "dinner";
  const m = meals.filter((x) => x.slot === slot);
  return m.length ? `${slot[0]!.toUpperCase()}${slot.slice(1)} today is ${list(m.map((x) => x.title))}.` : null;
}

export function choreText(people: { name: string; left: string[] }[]): string | null {
  const parts = people.filter((p) => p.left.length).map((p) => `${p.name}, you still have ${list(p.left.slice(0, 3))}${p.left.length > 3 ? " and more" : ""}`);
  return parts.length ? `Chore reminder. ${parts.join(". ")}.` : null;
}

export function maintenanceText(jobs: { title: string; overdue: boolean }[]): string | null {
  if (!jobs.length) return null;
  const over = jobs.filter((j) => j.overdue).map((j) => j.title), due = jobs.filter((j) => !j.overdue).map((j) => j.title);
  return [due.length ? `${list(due)} ${due.length === 1 ? "is" : "are"} due today.` : "", over.length ? `${list(over)} ${over.length === 1 ? "is" : "are"} overdue.` : ""].filter(Boolean).join(" ").replace(/^/, "House reminder: ");
}

export function eventText(title: string, minutesBefore: number): string {
  return minutesBefore >= 60 && minutesBefore % 60 === 0
    ? `Reminder: ${title} starts in ${minutesBefore / 60} ${minutesBefore === 60 ? "hour" : "hours"}.`
    : `Reminder: ${title} starts in ${minutesBefore} minutes.`;
}

export function localNow(now: Date, tz: string): LocalNow {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(now);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, minutes: Number(g("hour")) * 60 + Number(g("minute")), weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday")) };
}
