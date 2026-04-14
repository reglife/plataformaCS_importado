import { cn } from "@/lib/utils";
import { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors",
  {
    variants: {
      variant: {
        default: "bg-primary-50 text-primary-500 border border-primary-300/30",
        success: "bg-success-50 text-success-700 border border-success-400/30",
        warning: "bg-primary-50 text-primary-600 border border-primary-400/30",
        danger: "bg-destructive-50 text-destructive-500 border border-destructive-300/30",
        secondary: "bg-neutral-800 text-neutral-300 border border-neutral-700",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

interface BadgeProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
