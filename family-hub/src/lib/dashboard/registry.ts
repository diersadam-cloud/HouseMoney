/**
 * Widget registry. Only widgets whose underlying module is IMPLEMENTED are listed —
 * planned widgets (chores, meals, maintenance…) appear in FEATURE_CHECKLIST.md, not here.
 */
export const WIDGETS = {
  clock: { label: "Date & time", description: "Today's date and a large clock", defaultSize: [4, 2], min: [2, 1] },
  weather: { label: "Weather", description: "Current conditions and forecast", defaultSize: [4, 2], min: [3, 2] },
  today: { label: "Today's schedule", description: "Everything happening today", defaultSize: [6, 4], min: [3, 2] },
  week: { label: "This week", description: "Seven-day calendar at a glance", defaultSize: [6, 4], min: [4, 3] },
  month: { label: "Month", description: "Monthly calendar with event dots", defaultSize: [4, 4], min: [3, 3] },
  upcoming: { label: "Coming up", description: "Next appointments and events", defaultSize: [4, 3], min: [3, 2] },
  family: { label: "Family", description: "Everyone's next event", defaultSize: [4, 2], min: [3, 2] },
  birthdays: { label: "Birthdays", description: "Upcoming birthdays", defaultSize: [4, 3], min: [2, 2] },
  countdowns: { label: "Countdowns", description: "Days until events you mark with a countdown", defaultSize: [4, 2], min: [2, 2] },
  chores: { label: "Chores", description: "Today's chores with a Done button and points", defaultSize: [6, 4], min: [3, 3] },
  routines: { label: "Routines", description: "Picture checklists like the morning routine, tap to tick", defaultSize: [6, 4], min: [4, 3] },
  maintenance: { label: "House care", description: "House jobs that are due soon or overdue", defaultSize: [4, 3], min: [3, 2] },
  meals: { label: "Meals", description: "What's planned for today and tomorrow", defaultSize: [4, 3], min: [3, 2] },
  lists: { label: "Lists", description: "Open items from your shared lists, tap to tick off", defaultSize: [4, 4], min: [3, 2] },
  notifications: { label: "Reminders", description: "Unread household reminders", defaultSize: [4, 3], min: [3, 2] },
} as const satisfies Record<string, { label: string; description: string; defaultSize: [number, number]; min: [number, number] }>;

export type WidgetType = keyof typeof WIDGETS;
export const isWidgetType = (t: string): t is WidgetType => t in WIDGETS;

export interface WidgetConfig {
  id: string;
  type: WidgetType;
  colSpan: number;
  rowSpan: number;
  settings: Record<string, unknown>;
}
