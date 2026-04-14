import { cn } from "@/lib/utils";
import { InputHTMLAttributes, forwardRef } from "react";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "flex h-9 w-full rounded-lg border border-neutral-700/60 bg-neutral-900/60 px-3 py-2 text-sm text-neutral-100",
        "placeholder:text-neutral-500",
        "transition-colors duration-150",
        "focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500/50",
        "hover:border-neutral-600",
        "disabled:cursor-not-allowed disabled:opacity-40",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        "flex min-h-[80px] w-full rounded-lg border border-neutral-700/60 bg-neutral-900/60 px-3 py-2 text-sm text-neutral-100",
        "placeholder:text-neutral-500",
        "transition-colors duration-150",
        "focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500/50",
        "hover:border-neutral-600",
        "disabled:cursor-not-allowed disabled:opacity-40",
        "resize-y",
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        "flex h-9 w-full rounded-lg border border-neutral-700/60 bg-neutral-900/60 px-3 py-2 text-sm text-neutral-100",
        "transition-colors duration-150",
        "focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500/50",
        "hover:border-neutral-600",
        "disabled:cursor-not-allowed disabled:opacity-40",
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = "Select";
