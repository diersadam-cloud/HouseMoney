import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap select-none",
  {
    variants: {
      variant: {
        primary: "bg-teal text-white hover:bg-teal-dark",
        secondary: "bg-white text-navy border border-navy/25 hover:border-navy hover:bg-paper",
        navy: "bg-navy text-paper hover:bg-navy-700",
        amber: "bg-amber text-navy hover:bg-[#e9a838]",
        ghost: "text-navy hover:bg-navy/5",
        danger: "bg-danger text-white hover:bg-[#93190f]",
        link: "text-teal-dark underline underline-offset-2 hover:decoration-2 px-0 h-auto",
      },
      size: {
        sm: "h-9 px-3 text-sm",
        md: "h-11 px-5 text-[0.95rem]",
        lg: "h-13 px-6 text-base",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
