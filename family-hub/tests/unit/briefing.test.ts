import { describe, expect, it } from "vitest";
import { buildBriefing, type BriefingInput } from "@/lib/briefing/build";

const base: BriefingInput = { householdName: "Rivera family", todayLabel: "Wednesday, December 9", hour: 7, weather: null, events: [], chores: [], anyoneChores: 0, meals: [], birthdays: [] };

describe("buildBriefing", () => {
  it("never invents data: a quiet day with no forecast says only what it knows", () => {
    const b = buildBriefing(base);
    expect(b.greeting).toBe("Good morning, Rivera family");
    expect(b.sections.map((s) => s.key)).toEqual(["events"]);
    expect(b.speech).toBe("Good morning, Rivera family. It's Wednesday, December 9. Nothing on the calendar today.");
  });
  it("summarises weather, birthdays, events, chores, dinner and maintenance", () => {
    const b = buildBriefing({
      ...base, hour: 14,
      weather: { label: "Light rain", current: 41.4, high: 45, low: 33.6, unit: "°F", rainChance: 70 },
      events: [{ title: "Dentist", time: "9:30 AM" }, { title: "School concert", time: "6:00 PM" }, { title: "Trash day", time: null }, { title: "Piano", time: "4:00 PM" }],
      chores: [{ person: "Maya", left: 2, titles: ["Feed Biscuit", "Homework"] }, { person: "Leo", left: 0, titles: [] }],
      anyoneChores: 1,
      meals: [{ slot: "dinner", title: "Taco night" }],
      birthdays: [{ name: "Leo", daysAway: 0, turning: 9 }, { name: "Sam", daysAway: 3, turning: null }],
      maintenance: [{ title: "Replace furnace filter", overdue: true }],
    });
    expect(b.greeting).toMatch(/^Good afternoon/);
    expect(b.sections.find((s) => s.key === "weather")!.lines[0]).toBe("Light rain, 41°F now. High 45°F, low 34°F. 70% chance of rain.");
    expect(b.sections.find((s) => s.key === "birthdays")!.lines).toEqual(["🎂 Happy birthday! Leo turns 9 today.", "Sam's birthday in 3 days"]);
    expect(b.sections.find((s) => s.key === "chores")!.lines).toEqual(["Maya: Feed Biscuit and Homework", "1 chore anyone can do"]);
    expect(b.speech).toContain("You have 4 things on the calendar today: Dentist at 9:30 AM, School concert at 6:00 PM and Trash day, and more.");
    expect(b.speech).toContain("Chores today: Maya has 2, 1 for anyone.");
    expect(b.speech).toContain("Dinner is Taco night.");
    expect(b.speech).toContain("Around the house: Replace furnace filter.");
  });
});
