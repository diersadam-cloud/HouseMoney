import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-[background-color,transform,box-shadow] active:scale-[0.98] disabled:opacity-55 disabled:pointer-events-none whitespace-nowrap select-none",
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-ink shadow-sm hover:brightness-95",
        secondary: "bg-card text-ink border border-line hover:bg-elevated hover:border-ink/20",
        soft: "bg-accent-soft text-ink hover:brightness-[0.97]",
        ghost: "text-ink hover:bg-ink/5",
        danger: "bg-danger text-white hover:brightness-95",
        link: "text-accent underline underline-offset-4 px-0 h-auto rounded-none",
      },
      size: {
        sm: "h-10 px-4 text-sm",
        md: "h-12 px-6 text-[0.98rem]",
        lg: "h-14 px-7 text-lg",
        icon: "h-12 w-12",
        "icon-sm": "h-10 w-10",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };
export function Button({ className, variant, size, asChild, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp type={asChild ? undefined : (type ?? "button")} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
