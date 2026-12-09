import { describe, expect, it } from "vitest";
import { matchName, parseVoice } from "@/lib/voice/intents";

describe("voice commands", () => {
  it.each([
    ["Add milk, eggs and bread to the grocery list", { kind: "list_add", items: ["milk", "eggs", "bread"], list: null }],
    ["put batteries on the hardware list", { kind: "list_add", items: ["batteries"], list: "hardware" }],
    ["we're out of coffee", { kind: "list_add", items: ["coffee"], list: null }],
    ["what's on the shopping list", { kind: "list_read", list: null }],
    ["What's on today?", { kind: "agenda", day: "today" }],
    ["what's happening tomorrow", { kind: "agenda", day: "tomorrow" }],
    ["what's for dinner tomorrow", { kind: "meals", day: "tomorrow" }],
    ["what's for dinner", { kind: "meals", day: "today" }],
    ["what chores do I have", { kind: "chores", person: null }],
    ["what chores does Riley have", { kind: "chores", person: "riley" }],
    ["Riley finished feed the dog", { kind: "chore_done", chore: "feed the dog", person: "riley" }],
    ["I finished the bins", { kind: "chore_done", chore: "bins", person: null }],
    ["mark take out bins as done", { kind: "chore_done", chore: "take out bins", person: null }],
    ["announce dinner is ready", { kind: "announce", text: "dinner is ready", room: null }],
    ["tell the kitchen that we're leaving in five minutes", { kind: "announce", text: "we're leaving in five minutes", room: "kitchen" }],
    ["turn on the kitchen light", { kind: "smart", action: "on", target: "kitchen light" }],
    ["switch the porch lights off", { kind: "smart", action: "off", target: "porch lights" }],
    ["lock the front door", { kind: "smart", action: "lock", target: "front door" }],
    ["run movie night", { kind: "smart", action: "activate", target: "movie night" }],
    ["set the thermostat to 21 degrees", { kind: "smart_temp", target: "thermostat", value: 21 }],
    ["set a timer for 10 minutes", { kind: "timer", seconds: 600, label: null }],
    ["set a pasta timer for twelve minutes", { kind: "timer", seconds: 720, label: "pasta" }],
    ["five minute timer", { kind: "timer", seconds: 300, label: null }],
    ["set a timer for 2 hours and a half", { kind: "timer", seconds: 9000, label: null }],
    ["Hey Family Hub, show the calendar", { kind: "navigate", to: "/calendar" }],
    ["open smart home", { kind: "navigate", to: "/smart-home" }],
    ["what time is it", { kind: "time" }],
    ["help", { kind: "help" }],
  ])("%s", (said, want) => expect(parseVoice(said)).toEqual(want));

  it("does not guess", () => {
    expect(parseVoice("the weather is lovely").kind).toBe("unknown");
    expect(parseVoice("set a timer for zillion minutes").kind).toBe("unknown");
    expect(parseVoice("").kind).toBe("unknown");
  });

  it("matches spoken names to things", () => {
    const items = [{ name: "[TEST] Kitchen light" }, { name: "Kitchen lights strip" }, { name: "Front door" }, { name: "Movie night" }];
    expect(matchName(items, "kitchen light")?.name).toBe("[TEST] Kitchen light");
    expect(matchName(items, "front door")?.name).toBe("Front door");
    expect(matchName(items, "door")?.name).toBe("Front door");
    expect(matchName(items, "garage")).toBeNull();
  });
});
