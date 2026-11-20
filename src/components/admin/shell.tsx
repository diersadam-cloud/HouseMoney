import Link from "next/link";
import { Wordmark } from "@/components/site/logo";
import { signOut } from "@/modules/staff/auth-actions";
import type { Permission, ReadyContext } from "@/modules/staff/session";
import { Badge } from "@/components/ui/badge";

const NAV: { href: string; label: string; perm: Permission }[] = [
  { href: "/admin", label: "Dashboard", perm: "content.view" },
  { href: "/admin/content", label: "Guides & videos", perm: "content.view" },
  { href: "/admin/review", label: "Review queue", perm: "content.view" },
  { href: "/admin/assumptions", label: "Calculator defaults", perm: "content.view" },
  { href: "/admin/inquiries", label: "Advertiser inquiries", perm: "inquiries.view" },
  { href: "/admin/sponsors", label: "Sponsorships", perm: "sponsors.view" },
  { href: "/admin/subscribers", label: "Subscribers", perm: "subscribers.view" },
  { href: "/admin/outbox", label: "Email outbox", perm: "outbox.view" },
  { href: "/admin/reports", label: "Reports", perm: "reports.view" },
  { href: "/admin/staff", label: "Staff", perm: "staff.view" },
  { href: "/admin/audit", label: "Audit history", perm: "audit.view" },
  { href: "/admin/settings", label: "Settings & launch", perm: "settings.manage" },
];

export function AdminShell({ ctx, children }: { ctx: ReadyContext; children: React.ReactNode }) {
  const env = process.env.APP_ENV ?? "local";
  return (
    <div className="lg:grid lg:min-h-screen lg:grid-cols-[15rem_1fr]">
      <aside className="on-dark border-b border-navy bg-navy text-paper lg:border-b-0">
        <div className="flex items-center justify-between p-4 lg:block lg:p-5">
          <Link href="/admin" aria-label="Staff dashboard"><Wordmark tone="light" /></Link>
          {env !== "production" && <Badge tone="amber" className="lg:mt-3">{env}</Badge>}
        </div>
        <nav aria-label="Staff" className="overflow-x-auto px-2 pb-3 lg:px-3">
          <ul className="flex gap-1 lg:flex-col">
            {NAV.filter((n) => ctx.permissions.has(n.perm)).map((n) => (
              <li key={n.href}>
                <Link href={n.href} className="block whitespace-nowrap rounded-lg px-3 py-2 text-sm text-paper/90 hover:bg-navy-700 hover:text-paper">{n.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="hidden border-t border-paper/15 p-4 text-xs text-paper/80 lg:block">
          <p className="font-semibold text-paper">{ctx.staff.display_name}</p>
          <p className="capitalize">{ctx.staff.role}{ctx.staff.can_review ? " · reviewer" : ""}{ctx.staff.can_publish ? " · publisher" : ""}</p>
          <form action={signOut} className="mt-3"><button type="submit" className="underline">Sign out</button></form>
        </div>
      </aside>
      <div className="min-w-0">
        <div className="flex items-center justify-end gap-3 border-b border-line bg-white px-4 py-2 text-xs text-muted lg:hidden">
          <span>{ctx.staff.display_name}</span>
          <form action={signOut}><button type="submit" className="underline">Sign out</button></form>
        </div>
        <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
      </div>
    </div>
  );
}

export function AdminTitle({ title, intro, actions }: { title: string; intro?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold">{title}</h1>
        {intro && <div className="mt-1 max-w-2xl text-muted">{intro}</div>}
      </div>
      {actions}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const tone = ({ draft: "neutral", submitted: "amber", reviewed: "teal", published: "success", archived: "neutral", approved: "success", pending: "amber", pending_review: "amber", rejected: "danger", retired: "neutral", active: "success", unsubscribed: "neutral", sent: "success", failed: "danger", cancelled: "neutral", processing: "amber", new: "amber", in_progress: "teal", responded: "success", closed: "neutral", spam: "danger", verified: "success", unverified: "amber", suspended: "danger", ended: "neutral", scheduled: "teal" } as const)[status] ?? "neutral";
  return <Badge tone={tone}>{status.replace(/_/g, " ")}</Badge>;
}

export function Table({ children, caption }: { children: React.ReactNode; caption: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}
export const th = "border-b border-line bg-paper-200 px-3 py-2 font-semibold text-navy";
export const td = "border-b border-line/60 px-3 py-2 align-top";

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-line bg-white p-6 text-muted">{children}</div>;
}
