import { cn } from "@/lib/utils";

export function DayflowLogo({
  className,
  showText = true,
  compact = false,
}: {
  className?: string;
  showText?: boolean;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-2.5 select-none", className)}>
      <div
        className={cn(
          "relative flex shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs",
          compact ? "h-7 w-7" : "h-8 w-8"
        )}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={cn(compact ? "h-4 w-4" : "h-4.5 w-4.5")}
          aria-hidden="true"
        >
          <path
            d="M4 12.5L9.2 17.7L20 6.8"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="6.2" cy="7.2" r="1.7" fill="currentColor" opacity="0.85" />
        </svg>
      </div>
      {showText && (
        <div className="flex flex-col leading-none">
          <span className="text-[15px] font-semibold tracking-tight text-foreground">
            DAYFLOW
          </span>
          {!compact && (
            <span className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground mt-0.5">
              Daily OS
            </span>
          )}
        </div>
      )}
    </div>
  );
}
