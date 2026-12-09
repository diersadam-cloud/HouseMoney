import type { AppContext } from "@/lib/session";
import { usesSimpleView } from "@/lib/kids";

/** Navigation keys this person/screen may see (permission-gated). */
export function allowedNav(ctx: AppContext): string[] {
  // The simple kids' view keeps the menu to the few places a child needs.
  if (usesSimpleView(ctx.member)) return ["home", ...(ctx.can("chores", "view") ? ["chores"] : []), ...(ctx.can("lists", "view") ? ["lists"] : []), ...(ctx.can("meals", "view") ? ["meals"] : [])];
  const allowed = ["home"];
  if (ctx.can("calendar", "view")) allowed.push("calendar");
  if (ctx.can("chores", "view")) allowed.push("chores");
  if (ctx.can("lists", "view")) allowed.push("lists");
  if (ctx.can("meals", "view")) allowed.push("meals");
  if (ctx.can("home", "view")) allowed.push("house");
  if (ctx.can("assistant", "view") && ctx.member && !ctx.isDevice) allowed.push("assistant");
  if (ctx.can("photos", "view")) allowed.push("photos");
  if (ctx.can("smarthome", "view")) allowed.push("smarthome");
  if (ctx.can("intercom", "view")) allowed.push("intercom");
  if (ctx.can("members", "view")) allowed.push("family");
  if (ctx.can("notifications", "view")) allowed.push("notifications");
  if (!ctx.isDevice || ctx.member) allowed.push("settings");
  return allowed;
}
