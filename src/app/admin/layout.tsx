import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Staff", template: "%s · House Money staff" },
  robots: { index: false, follow: false, nocache: true },
};
export const dynamic = "force-dynamic";

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-paper">{children}</div>;
}
