import { cn } from "@/lib/utils";
import { ButtonHTMLAttributes, forwardRef } from "react";
import { cva, type VariantProps } from "class-variance-authority";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-40 cursor-pointer select-none",
  {
    variants: {
      variant: {
        default: "bg-primary-500 text-neutral-900 hover:bg-primary-600 active:bg-primary-400 font-semibold shadow-sm shadow-primary-500/20",
        secondary: "bg-neutral-800 text-neutral-200 hover:bg-neutral-700 border border-neutral-700/60 hover:border-neutral-600",
        outline: "border border-neutral-700/60 bg-transparent text-neutral-300 hover:bg-neutral-800/80 hover:text-neutral-100 hover:border-neutral-600",
        danger: "bg-destructive-500 text-white hover:bg-destructive-600 active:bg-destructive-400 shadow-sm shadow-destructive-500/20",
        ghost: "text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200",
        success: "bg-success-500 text-white hover:bg-success-400 active:bg-success-600 shadow-sm shadow-success-500/20",
        link: "text-primary-500 hover:text-primary-600 underline-offset-4 hover:underline p-0 h-auto",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 px-3 text-xs",
        lg: "h-11 px-6 text-base",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
);
Button.displayName = "Button";
