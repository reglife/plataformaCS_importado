import { cn } from "@/lib/utils";

interface ProgressBarProps {
  value: number;
  max?: number;
  className?: string;
  showLabel?: boolean;
  size?: "sm" | "md" | "lg";
}

export function ProgressBar({ value, max = 100, className, showLabel = true, size = "sm" }: ProgressBarProps) {
  const percent = Math.min(Math.round((value / max) * 100), 100);

  const sizeClass = {
    sm: "h-1.5",
    md: "h-2.5",
    lg: "h-3.5",
  }[size];

  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className={cn("flex-1 bg-neutral-800/80 rounded-full overflow-hidden", sizeClass)}>
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500 ease-out",
            percent >= 80 ? "bg-gradient-to-r from-success-500 to-success-400" :
            percent >= 50 ? "bg-gradient-to-r from-primary-500 to-primary-600" :
            percent >= 25 ? "bg-gradient-to-r from-warning-500 to-warning-400" :
            "bg-gradient-to-r from-destructive-500 to-destructive-400"
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
      {showLabel && (
        <span className={cn(
          "text-xs font-medium tabular-nums w-10 text-right",
          percent >= 80 ? "text-success-500" :
          percent >= 50 ? "text-primary-500" :
          percent >= 25 ? "text-warning-500" : "text-destructive-500"
        )}>
          {percent}%
        </span>
      )}
    </div>
  );
}

interface CircularProgressProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

export function CircularProgress({ value, max = 100, size = 48, strokeWidth = 4, className }: CircularProgressProps) {
  const percent = Math.min(Math.round((value / max) * 100), 100);
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const strokeDashoffset = circumference - (percent / 100) * circumference;

  const color = percent >= 80 ? "text-success-500" :
    percent >= 50 ? "text-primary-500" :
    percent >= 25 ? "text-warning-500" : "text-destructive-500";

  return (
    <div className={cn("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg className="transform -rotate-90" width={size} height={size}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          className="fill-none stroke-neutral-800"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className={cn("fill-none stroke-current transition-all duration-500", color)}
        />
      </svg>
      <span className={cn("absolute text-xs font-bold", color)}>{percent}</span>
    </div>
  );
}
