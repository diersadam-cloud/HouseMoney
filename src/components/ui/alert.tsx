import { cn } from "@/lib/utils";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";

const tones = {
  info: { cls: "bg-teal-50 border-teal/30 text-ink", Icon: Info, iconCls: "text-teal-dark" },
  warning: { cls: "bg-amber-100 border-amber text-ink", Icon: AlertTriangle, iconCls: "text-navy" },
  success: { cls: "bg-success-50 border-success/30 text-ink", Icon: CheckCircle2, iconCls: "text-success" },
  error: { cls: "bg-danger-50 border-danger/30 text-ink", Icon: XCircle, iconCls: "text-danger" },
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
  role,
}: {
  tone?: keyof typeof tones;
  title?: string;
  children?: React.ReactNode;
  className?: string;
  role?: "alert" | "status";
}) {
  const t = tones[tone];
  return (
    <div role={role} className={cn("flex gap-3 rounded-xl border p-4 text-[0.95rem]", t.cls, className)}>
      <t.Icon aria-hidden className={cn("mt-0.5 size-5 shrink-0", t.iconCls)} />
      <div className="min-w-0 space-y-1">
        {title && <p className="font-semibold text-navy">{title}</p>}
        {children && <div className="leading-relaxed">{children}</div>}
      </div>
    </div>
  );
}
