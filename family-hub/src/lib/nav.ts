import type { AppContext } from "@/lib/session";

/** Navigation keys this person/screen may see (permission-gated). */
export function allowedNav(ctx: AppContext): string[] {
  const allowed = ["home"];
  if (ctx.can("calendar", "view")) allowed.push("calendar");
  if (ctx.can("chores", "view")) allowed.push("chores");
  if (ctx.can("lists", "view")) allowed.push("lists");
  if (ctx.can("meals", "view")) allowed.push("meals");
  if (ctx.can("home", "view")) allowed.push("house");
  if (ctx.can("intercom", "view")) allowed.push("intercom");
  if (ctx.can("members", "view")) allowed.push("family");
  if (ctx.can("notifications", "view")) allowed.push("notifications");
  if (!ctx.isDevice || ctx.member) allowed.push("settings");
  return allowed;
}
