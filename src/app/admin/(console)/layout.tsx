import { AdminShell } from "@/components/admin/shell";
import { requireStaffPage } from "@/modules/staff/session";

/** Shell only. Every page and action below re-checks authorization itself. */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireStaffPage();
  return <AdminShell ctx={ctx}>{children}</AdminShell>;
}
