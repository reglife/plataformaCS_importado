import { cn } from "@/lib/utils";
import { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide transition-colors",
  {
    variants: {
      variant: {
        default: "bg-primary-100 text-primary-500 ring-1 ring-inset ring-primary-400/20",
        success: "bg-success-100 text-success-500 ring-1 ring-inset ring-success-400/20",
        warning: "bg-warning-100 text-warning-500 ring-1 ring-inset ring-warning-400/20",
        danger: "bg-destructive-100 text-destructive-500 ring-1 ring-inset ring-destructive-400/20",
        secondary: "bg-neutral-800 text-neutral-400 ring-1 ring-inset ring-neutral-700/50",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

interface BadgeProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {
  dot?: boolean;
}

export function Badge({ className, variant, dot, children, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props}>
      {dot && (
        <span className={cn(
          "h-1.5 w-1.5 rounded-full",
          variant === "success" && "bg-success-500",
          variant === "danger" && "bg-destructive-500",
          variant === "warning" && "bg-warning-500",
          variant === "default" && "bg-primary-500",
          variant === "secondary" && "bg-neutral-400",
          !variant && "bg-primary-500",
        )} />
      )}
      {children}
    </div>
  );
}
