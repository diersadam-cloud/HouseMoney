import type { Member } from "@/lib/session";

/** The simple kids' view: on for children unless a grown-up changed it for this person. */
export function usesSimpleView(m: Pick<Member, "role" | "simple_view"> | null | undefined): boolean {
  if (!m) return false;
  return m.simple_view ?? m.role === "child";
}
