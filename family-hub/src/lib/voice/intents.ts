/**
 * Turns what someone said into a command. English, rule-based and deliberately small: anything
 * not matched is "unknown" (never guessed). Kept pure for unit tests.
 */
export type VoiceIntent =
  | { kind: "agenda"; day: "today" | "tomorrow" }
  | { kind: "meals"; day: "today" | "tomorrow" }
  | { kind: "list_read"; list: string | null }
  | { kind: "list_add"; items: string[]; list: string | null }
  | { kind: "chores"; person: string | null }
  | { kind: "chore_done"; chore: string; person: string | null }
  | { kind: "announce"; text: string; room: string | null }
  | { kind: "smart"; action: "on" | "off" | "lock" | "unlock" | "activate" | "open" | "close"; target: string }
  | { kind: "smart_temp"; target: string | null; value: number }
  | { kind: "timer"; seconds: number; label: string | null }
  | { kind: "navigate"; to: "/home" | "/calendar" | "/chores" | "/lists" | "/meals" | "/photos" | "/smart-home" | "/house" | "/intercom" }
  | { kind: "time" }
  | { kind: "help" }
  | { kind: "unknown"; text: string };

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty-five": 45, fortyfive: 45, sixty: 60, ninety: 90, half: 0.5 };
const num = (s: string) => (/^\d+(\.\d+)?$/.test(s) ? Number(s) : NUM[s] ?? NaN);
const clean = (s: string) => s.replace(/^(the|my|our)\s+/i, "").replace(/[.!?]+$/, "").trim();
const listName = (s: string | undefined) => {
  if (!s) return null;
  const n = clean(s).replace(/\s+list$/i, "").trim();
  return n === "" || /^(shopping|groceries|grocery)$/i.test(n) ? null : n;
};
/** "milk, eggs and bread" → ["milk", "eggs", "bread"] */
export const splitItems = (s: string) => s.split(/\s*,\s*|\s+and\s+/i).map((x) => clean(x)).filter(Boolean).slice(0, 10);

const PAGES: Record<string, Extract<VoiceIntent, { kind: "navigate" }>["to"]> = {
  home: "/home", dashboard: "/home", calendar: "/calendar", schedule: "/calendar", chores: "/chores", jobs: "/chores", lists: "/lists", list: "/lists",
  meals: "/meals", "meal plan": "/meals", recipes: "/meals", photos: "/photos", pictures: "/photos", "smart home": "/smart-home", lights: "/smart-home",
  "house care": "/house", house: "/house", intercom: "/intercom",
};

export function parseVoice(raw: string): VoiceIntent {
  const t = raw.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").replace(/^(hey |ok |okay )?(family hub|hub)[,]?\s*/, "").replace(/^(please|can you|could you)\s+/, "").replace(/[.!?]+$/, "").replace(/\s+please$/, "").trim();
  let m: RegExpMatchArray | null;
  if (!t) return { kind: "unknown", text: raw };
  if (/^(help|what can (i|you) (say|do)|what can i ask)/.test(t)) return { kind: "help" };
  if (/^what time is it|^what's the time/.test(t)) return { kind: "time" };

  if ((m = t.match(/^(?:set (?:a |an )?)?(?:(.+?) )?timer (?:for )?([\w.-]+) (minutes?|mins?|seconds?|secs?|hours?)(?: and a half)?(?: for (.+))?$/)) || (m = t.match(/^(?:set (?:a |an )?)?([\w.-]+) (minutes?|mins?|seconds?|secs?|hours?) timer(?: for (.+))?$/))) {
    const [n, unit, label] = m.length === 5 ? [m[2]!, m[3]!, m[4] ?? (m[1] && m[1] !== "a" ? m[1] : null)] : [m[1]!, m[2]!, m[3] ?? null];
    let v = num(n);
    if (/and a half/.test(t)) v += 0.5;
    const secs = Math.round(v * (/^h/.test(unit) ? 3600 : /^m/.test(unit) ? 60 : 1));
    if (Number.isFinite(secs) && secs > 0 && secs <= 24 * 3600) return { kind: "timer", seconds: secs, label: label ? clean(label) : null };
  }

  if ((m = t.match(/^(?:add|put) (.+?) (?:to|on) (?:the |my |our )?(.+?)(?: list)?$/))) return { kind: "list_add", items: splitItems(m[1]!), list: listName(m[2]) };
  if ((m = t.match(/^(?:we need|we're out of|we are out of) (.+)$/))) return { kind: "list_add", items: splitItems(m[1]!), list: null };
  if ((m = t.match(/^(?:what's|what is|read) (?:on )?(?:the |my |our )?(.+?) list$/)) || (m = t.match(/^read (?:the |my |our )?(.+?) list$/))) return { kind: "list_read", list: listName(m[1]) };

  if ((m = t.match(/^(?:what's|what is|what are we having|what are we eating)\s*(?:for )?(?:dinner|tea|supper)?\s*(today|tonight|tomorrow)?\s*(?:for dinner)?$/)) && /dinner|tea|supper|having|eating/.test(t)) return { kind: "meals", day: m[1] === "tomorrow" ? "tomorrow" : "today" };
  if ((m = t.match(/^(?:what's|what is|what do we have|what have we got|what's happening|anything)\s*(?:on|going on|planned|happening)?\s*(today|tomorrow)(?:'s)?(?: (?:schedule|calendar|plan))?$/))) return { kind: "agenda", day: m[1] === "tomorrow" ? "tomorrow" : "today" };
  if (/^(?:what's on |what is on )?(?:the |my )?(?:calendar|schedule)(?: today)?$/.test(t)) return { kind: "agenda", day: "today" };

  if ((m = t.match(/^(?:what )?chores (?:do|does) (\w+) have(?: today)?$/)) || (m = t.match(/^what are (\w+)'s chores$/))) return { kind: "chores", person: m[1] === "i" ? null : m[1]! };
  if (/^(?:what )?(?:chores|jobs) (?:do i have|are left|left)|^my chores$/.test(t)) return { kind: "chores", person: null };
  if ((m = t.match(/^(\w+) (?:finished|did|has done|is done with|completed) (?:the )?(.+)$/))) return { kind: "chore_done", chore: clean(m[2]!), person: m[1] === "i" || m[1] === "i've" ? null : m[1]! };
  if ((m = t.match(/^(?:i've |i have )(?:finished|done|completed) (?:the )?(.+)$/)) || (m = t.match(/^(?:mark|tick) (?:the )?(.+?) (?:as )?(?:done|finished|complete)$/))) return { kind: "chore_done", chore: clean(m[1]!), person: null };

  if ((m = t.match(/^(?:announce|tell everyone|tell everybody)(?: that)? (.+)$/))) return { kind: "announce", text: m[1]!, room: null };
  if ((m = t.match(/^(?:announce|say) (?:in|to) (?:the )?([\w ]+?)(?: that)?[,:] ?(.+)$/)) || (m = t.match(/^tell (?:the )?([\w ]+?) (?:that )?(.+)$/))) return { kind: "announce", text: m[2]!, room: m[1]! };

  if ((m = t.match(/^(?:open|show|go to|show me) (?:the )?(.+)$/)) && PAGES[clean(m[1]!).replace(/ page$/, "")]) return { kind: "navigate", to: PAGES[clean(m[1]!).replace(/ page$/, "")]! };
  if ((m = t.match(/^(?:set|make) (?:the )?(.+?) (?:to )?(\d+(?:\.\d)?) ?(?:degrees|°)?$/)) && !/timer/.test(t)) return { kind: "smart_temp", target: clean(m[1]!), value: Number(m[2]) };
  if ((m = t.match(/^(?:set|make) (?:the )?(?:heating|thermostat|temperature) (?:to )?(\d+(?:\.\d)?)/))) return { kind: "smart_temp", target: null, value: Number(m[1]) };
  if ((m = t.match(/^(?:turn|switch) (on|off) (?:the )?(.+)$/)) || (m = t.match(/^(?:turn|switch) (?:the )?(.+?) (on|off)$/))) {
    const [a, b] = m[1] === "on" || m[1] === "off" ? [m[1], m[2]!] : [m[2]!, m[1]!];
    return { kind: "smart", action: a as "on" | "off", target: clean(b) };
  }
  if ((m = t.match(/^(lock|unlock|open|close) (?:the )?(.+)$/))) return { kind: "smart", action: m[1] as "lock" | "unlock" | "open" | "close", target: clean(m[2]!) };
  if ((m = t.match(/^(?:run|start|activate|play) (?:the )?(.+?)(?: scene| routine)?$/))) return { kind: "smart", action: "activate", target: clean(m[1]!) };

  return { kind: "unknown", text: raw };
}

/** Best name match: exact, then whole-word containment, then all words present. */
export function matchName<T extends { name: string }>(items: T[], spoken: string): T | null {
  const norm = (s: string) => s.toLowerCase().replace(/\[test\]\s*/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const q = norm(spoken);
  if (!q) return null;
  const words = q.split(" ");
  return items.find((i) => norm(i.name) === q)
    ?? items.find((i) => ` ${norm(i.name)} `.includes(` ${q} `))
    ?? items.find((i) => words.every((w) => ` ${norm(i.name)} `.includes(` ${w} `) || ` ${norm(i.name)} `.includes(` ${w.replace(/s$/, "")} `)))
    ?? null;
}

export const HELP = "Try: what's on today, what's for dinner, add milk to the grocery list, what chores do I have, Riley finished feed the dog, announce dinner is ready, turn on the kitchen light, set a timer for ten minutes, or show the calendar.";
