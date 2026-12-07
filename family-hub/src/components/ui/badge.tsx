import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-ink/5 text-muted",
  accent: "bg-accent-soft text-ink",
  ok: "bg-ok-soft text-ok",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
};
export function Badge({ tone = "neutral", className, ...props }: React.ComponentProps<"span"> & { tone?: keyof typeof tones }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)} {...props} />;
}
export function Alert({ tone = "info", title, children, className }: { tone?: "info" | "ok" | "warning" | "danger"; title?: string; children?: React.ReactNode; className?: string }) {
  const t = { info: "bg-info-soft text-info", ok: "bg-ok-soft text-ok", warning: "bg-warning-soft text-warning", danger: "bg-danger-soft text-danger" }[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("rounded-2xl px-4 py-3 text-sm", t, className)}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className="text-ink/80">{children}</div>}
    </div>
  );
}
