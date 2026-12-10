/**
 * Builds the morning briefing from real household data only. Sections with nothing
 * to say are left out; nothing is invented (no weather if there is no forecast).
 */
export interface BriefingInput {
  householdName: string;
  todayLabel: string; // e.g. "Wednesday, December 9"
  hour: number; // local hour, for the greeting
  weather: { label: string; current: number | null; high: number | null; low: number | null; unit: string; rainChance: number | null } | null;
  events: { title: string; time: string | null }[]; // time null = all day
  chores: { person: string; left: number; titles: string[] }[];
  anyoneChores: number;
  meals: { slot: string; title: string }[];
  birthdays: { name: string; daysAway: number; turning: number | null }[];
  maintenance?: { title: string; overdue: boolean }[];
}
export interface Briefing { greeting: string; sections: { key: string; title: string; lines: string[] }[]; speech: string }

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export function buildBriefing(i: BriefingInput): Briefing {
  const greeting = `${i.hour < 12 ? "Good morning" : i.hour < 18 ? "Good afternoon" : "Good evening"}, ${i.householdName}`;
  const sections: Briefing["sections"] = [];
  const speech: string[] = [`${greeting}. It's ${i.todayLabel}.`];

  if (i.weather) {
    const w = i.weather;
    const rain = w.rainChance != null && w.rainChance >= 30 ? ` ${w.rainChance}% chance of rain.` : "";
    const t = (n: number) => `${Math.round(n)}${w.unit}`;
    const line = [w.current != null ? `${w.label}, ${t(w.current)} now.` : `${w.label}.`, w.high != null ? `High ${t(w.high)}${w.low != null ? `, low ${t(w.low)}` : ""}.` : ""].filter(Boolean).join(" ") + rain;
    sections.push({ key: "weather", title: "Weather", lines: [line] });
    speech.push(`Weather: ${line}`);
  }

  if (i.birthdays.some((b) => b.daysAway === 0)) {
    const today = i.birthdays.filter((b) => b.daysAway === 0).map((b) => `${b.name}${b.turning ? ` turns ${b.turning}` : ""}`);
    sections.push({ key: "birthdays", title: "Birthdays", lines: today.map((t) => `🎂 Happy birthday! ${t} today.`) });
    speech.push(`Happy birthday! ${list(today)} today.`);
  }
  const soon = i.birthdays.filter((b) => b.daysAway > 0 && b.daysAway <= 7);
  if (soon.length) {
    const lines = soon.map((b) => `${b.name}'s birthday ${b.daysAway === 1 ? "is tomorrow" : `in ${b.daysAway} days`}`);
    const s = sections.find((x) => x.key === "birthdays");
    if (s) s.lines.push(...lines); else sections.push({ key: "birthdays", title: "Birthdays", lines });
    speech.push(`${lines.join(". ")}.`);
  }

  if (i.events.length) {
    const lines = i.events.map((e) => (e.time ? `${e.time} — ${e.title}` : `All day — ${e.title}`));
    sections.push({ key: "events", title: "Today", lines });
    const first = i.events.slice(0, 3).map((e) => (e.time ? `${e.title} at ${e.time}` : e.title));
    speech.push(`You have ${plural(i.events.length, "thing")} on the calendar today: ${list(first)}${i.events.length > 3 ? ", and more" : ""}.`);
  } else {
    sections.push({ key: "events", title: "Today", lines: ["Nothing on the calendar."] });
    speech.push("Nothing on the calendar today.");
  }

  const choreLines = i.chores.filter((c) => c.left > 0).map((c) => `${c.person}: ${list(c.titles.slice(0, 3))}${c.titles.length > 3 ? "…" : ""}`);
  if (i.anyoneChores > 0) choreLines.push(`${plural(i.anyoneChores, "chore")} anyone can do`);
  if (choreLines.length) {
    sections.push({ key: "chores", title: "Chores", lines: choreLines });
    speech.push(`Chores today: ${i.chores.filter((c) => c.left > 0).map((c) => `${c.person} has ${c.left}`).concat(i.anyoneChores ? [`${i.anyoneChores} for anyone`] : []).join(", ")}.`);
  }

  if (i.meals.length) {
    sections.push({ key: "meals", title: "Meals", lines: i.meals.map((m) => `${m.slot[0]!.toUpperCase()}${m.slot.slice(1)}: ${m.title}`) });
    const dinner = i.meals.find((m) => m.slot === "dinner");
    if (dinner) speech.push(`Dinner is ${dinner.title}.`);
  }

  if (i.maintenance?.length) {
    sections.push({ key: "maintenance", title: "Around the house", lines: i.maintenance.map((m) => `${m.overdue ? "Overdue: " : "Due: "}${m.title}`) });
    speech.push(`Around the house: ${list(i.maintenance.map((m) => m.title))}.`);
  }
  return { greeting, sections, speech: speech.join(" ") };
}
