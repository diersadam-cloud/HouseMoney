import { cn } from "@/lib/utils";

export function Field({ id, label, hint, error, optional, className, children }: {
  id: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
  children: (a: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => React.ReactNode;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-error` : undefined;
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        {label}
        {optional && <span className="ml-1 font-normal text-muted">(optional)</span>}
      </label>
      {children({ id, "aria-describedby": [hintId, errId].filter(Boolean).join(" ") || undefined, "aria-invalid": error ? true : undefined })}
      {hint && <p id={hintId} className="text-[0.82rem] leading-snug text-muted">{hint}</p>}
      {error && <p id={errId} className="text-[0.85rem] font-medium text-danger">{error}</p>}
    </div>
  );
}

export const inputClass =
  "block w-full rounded-xl border border-line bg-elevated px-3.5 h-12 text-base text-ink placeholder:text-muted/70 focus-visible:border-accent aria-[invalid=true]:border-danger disabled:opacity-60";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(inputClass, className)} {...props} />;
}
export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn(inputClass, "h-auto py-3 leading-relaxed", className)} {...props} />;
}
export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return <select className={cn(inputClass, "pr-8", className)} {...props} />;
}
export function Checkbox({ label, className, ...props }: React.ComponentProps<"input"> & { label: React.ReactNode }) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-center gap-3 text-[0.95rem]", className)}>
      <input type="checkbox" className="h-5 w-5 rounded accent-[var(--accent)]" {...props} />
      <span>{label}</span>
    </label>
  );
}
