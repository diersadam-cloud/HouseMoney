import { describe, expect, it } from "vitest";
import { choreText, dueTimeRules, eventText, localNow, maintenanceText, mealText, type Rule } from "@/lib/announcements/rules";

const rule = (o: Partial<Rule>): Rule => ({ id: "r", kind: "bedtime", label: "Bedtime", time: "20:00", minutes_before: null, weekdays: [0, 1, 2, 3, 4, 5, 6], text: "Bedtime!", last_fired_on: null, active: true, ...o });

describe("announcement rules", () => {
  it("fires time rules once per day, within 10 minutes of their time, on their weekdays", () => {
    const now = { date: "2026-12-09", minutes: 20 * 60 + 3, weekday: 3 };
    expect(dueTimeRules([rule({})], now)).toHaveLength(1);
    expect(dueTimeRules([rule({ last_fired_on: "2026-12-09" })], now)).toHaveLength(0);
    expect(dueTimeRules([rule({})], { ...now, minutes: 20 * 60 + 12 })).toHaveLength(0);
    expect(dueTimeRules([rule({ weekdays: [5, 6] })], now)).toHaveLength(0);
    expect(dueTimeRules([rule({ active: false })], now)).toHaveLength(0);
    expect(dueTimeRules([rule({ kind: "event", time: null, minutes_before: 15 })], now)).toHaveLength(0);
  });
  it("says only what's true, and nothing when there's nothing to say", () => {
    expect(mealText([{ slot: "dinner", title: "Taco night" }], 17 * 60)).toBe("Dinner today is Taco night.");
    expect(mealText([{ slot: "dinner", title: "Taco night" }], 8 * 60)).toBeNull();
    expect(choreText([{ name: "Maya", left: ["Feed the dog", "Homework"] }, { name: "Leo", left: [] }])).toBe("Chore reminder. Maya, you still have Feed the dog and Homework.");
    expect(choreText([{ name: "Leo", left: [] }])).toBeNull();
    expect(maintenanceText([{ title: "Furnace filter", overdue: true }, { title: "Smoke alarms", overdue: false }])).toBe("House reminder: Smoke alarms is due today. Furnace filter is overdue.");
    expect(maintenanceText([])).toBeNull();
    expect(eventText("Soccer", 30)).toBe("Reminder: Soccer starts in 30 minutes.");
    expect(eventText("Flight", 120)).toBe("Reminder: Flight starts in 2 hours.");
  });
  it("computes local date, minutes and weekday in the household's time zone", () => {
    expect(localNow(new Date("2026-12-10T02:30:00Z"), "America/New_York")).toEqual({ date: "2026-12-09", minutes: 21 * 60 + 30, weekday: 3 });
  });
});
