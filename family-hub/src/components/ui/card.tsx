import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("rounded-[var(--radius-card)] bg-card border border-line/70 shadow-card", className)} {...props} />;
}
export function CardHeader({ title, icon, action, className }: { title: React.ReactNode; icon?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-3 px-5 pt-4 pb-2", className)}>
      <h2 className="flex items-center gap-2 font-sans text-[0.8rem] font-semibold uppercase tracking-[0.08em] text-muted">
        {icon}
        {title}
      </h2>
      {action}
    </div>
  );
}
export function EmptyState({ icon, title, children, className }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-8 text-center", className)}>
      {icon && <div className="text-muted/70">{icon}</div>}
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="text-sm text-muted max-w-sm">{children}</div>}
    </div>
  );
}
