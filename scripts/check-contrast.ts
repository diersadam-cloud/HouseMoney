/**
 * WCAG 2.x contrast check for the House Money palette. Run: pnpm check:contrast
 * Fails (exit 1) if any combination marked as used for text falls below its target.
 */
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (h: string) => {
  const [r, g, b] = hex(h).map(lin) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const ratio = (a: string, b: string) => {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
};

export const PALETTE = {
  navy: "#142638",
  paper: "#F8F5EF",
  white: "#FFFFFF",
  teal: "#087F8C",
  tealDark: "#066A75",
  amber: "#F3B54A",
  ink: "#1B2430",
  muted: "#4A5563",
  line: "#D9D3C7",
  danger: "#B42318",
  success: "#1E6B3A",
};

// [foreground, background, minimum ratio, usage]
const pairs: Array<[keyof typeof PALETTE, keyof typeof PALETTE, number, string]> = [
  ["ink", "paper", 4.5, "body text"],
  ["ink", "white", 4.5, "body text on cards"],
  ["muted", "paper", 4.5, "secondary text"],
  ["muted", "white", 4.5, "secondary text on cards"],
  ["navy", "paper", 4.5, "headings"],
  ["paper", "navy", 4.5, "text on navy"],
  ["amber", "navy", 4.5, "amber accent text on navy"],
  ["navy", "amber", 4.5, "navy text on amber"],
  ["tealDark", "paper", 4.5, "links on paper (brand teal is 4.36:1, so links use tealDark)"],
  ["teal", "white", 4.5, "links on white"],
  ["white", "teal", 4.5, "button text on teal"],
  ["white", "tealDark", 4.5, "button hover"],
  ["danger", "white", 4.5, "error text"],
  ["success", "white", 4.5, "success text"],
  ["teal", "paper", 3, "focus ring / UI component"],
  ["line", "white", 1, "decorative border (no requirement)"],
];

let failed = false;
for (const [fg, bg, min, usage] of pairs) {
  const r = ratio(PALETTE[fg], PALETTE[bg]);
  const ok = r >= min;
  if (!ok) failed = true;
  console.log(`${ok ? "PASS" : "FAIL"}  ${r.toFixed(2).padStart(5)}:1  ${fg} on ${bg}  (min ${min}, ${usage})`);
}
console.log("\nNot used for text: amber on paper/white", ratio(PALETTE.amber, PALETTE.paper).toFixed(2) + ":1 (decorative only)");
if (failed) process.exit(1);
