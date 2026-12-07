/**
 * Mirror of app.default_permission() in SQL (supabase/migrations/..._foundation.sql).
 * The database is the authority; this copy only drives UI (hiding controls). A DB test
 * asserts both agree for every role/module/action.
 */
export const ROLES = ["owner", "admin", "adult", "teen", "child", "guest", "display"] as const;
export type Role = (typeof ROLES)[number];
export const MODULES = ["dashboard", "calendar", "members", "devices", "settings", "integrations", "notifications", "weather", "audit", "intercom", "lists", "chores", "meals"] as const;
export type Module = (typeof MODULES)[number];
export const ACTIONS = ["view", "create", "edit", "delete", "manage"] as const;
export type Action = (typeof ACTIONS)[number];

const MATRIX: Partial<Record<Role, Partial<Record<Module, Action[]>>>> = {
  adult: {
    dashboard: ["view"], calendar: ["view", "create", "edit", "delete"], members: ["view"], devices: ["view"], integrations: ["view", "create"], notifications: ["view", "edit"], weather: ["view"],
    intercom: ["view", "create"], lists: ["view", "create", "edit", "delete"], chores: ["view", "create", "edit", "delete", "manage"], meals: ["view", "create", "edit", "delete"],
  },
  teen: {
    dashboard: ["view"], calendar: ["view", "create", "edit"], members: ["view"], notifications: ["view", "edit"], weather: ["view"],
    intercom: ["view", "create"], lists: ["view", "create", "edit"], chores: ["view", "edit"], meals: ["view", "create", "edit"],
  },
  child: { dashboard: ["view"], calendar: ["view"], members: ["view"], notifications: ["view"], weather: ["view"], intercom: ["view", "create"], lists: ["view", "edit"], chores: ["view", "edit"], meals: ["view"] },
  guest: { dashboard: ["view"], calendar: ["view"], members: ["view"], weather: ["view"], intercom: ["view"], lists: ["view"], meals: ["view"] },
  display: { dashboard: ["view"], calendar: ["view"], members: ["view"], weather: ["view"], intercom: ["view", "create"], lists: ["view", "edit"], chores: ["view", "edit"], meals: ["view"] },
};

export function defaultPermission(role: Role, module: string, action: Action): boolean {
  if (role === "owner" || role === "admin") return true;
  return MATRIX[role]?.[module as Module]?.includes(action) ?? false;
}

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Administrator",
  adult: "Adult",
  teen: "Teen",
  child: "Child",
  guest: "Guest",
  display: "Shared display",
};

export const isAdultRole = (r: Role | null | undefined) => r === "owner" || r === "admin" || r === "adult";
export const isAdminRole = (r: Role | null | undefined) => r === "owner" || r === "admin";

export type PermissionSet = Set<`${string}:${Action}`>;
export const can = (perms: PermissionSet, module: Module, action: Action) => perms.has(`${module}:${action}`);
