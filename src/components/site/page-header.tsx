import { cn } from "@/lib/utils";

export function PageHeader({ eyebrow, title, intro, children, className }: {
  eyebrow?: string;
  title: React.ReactNode;
  intro?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto max-w-6xl px-4 pb-8 pt-10 sm:px-6 sm:pt-14", className)}>
      {eyebrow && <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-dark">{eyebrow}</p>}
      <h1 className="mt-2 max-w-3xl text-[2.1rem] font-semibold leading-[1.1] sm:text-5xl">{title}</h1>
      {intro && <div className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">{intro}</div>}
      {children}
    </div>
  );
}

export function Container({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto max-w-6xl px-4 sm:px-6", className)} {...props} />;
}
