import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badge = cva("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", {
  variants: {
    tone: {
      neutral: "bg-paper-200 text-navy",
      teal: "bg-teal-50 text-teal-dark",
      amber: "bg-amber-100 text-navy",
      navy: "bg-navy text-paper",
      danger: "bg-danger-50 text-danger",
      success: "bg-success-50 text-success",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ className, tone, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badge>) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}
