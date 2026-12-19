import { Badge } from "@/components/ui/badge";
import {
  DSA_STATUS_LABELS,
  PRIORITY_LABELS,
  type Difficulty,
  type DSAStatus,
  type Priority,
} from "@/lib/constants";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  const variant =
    difficulty === "Easy"
      ? "success"
      : difficulty === "Medium"
        ? "warning"
        : "danger";
  return <Badge variant={variant}>{difficulty}</Badge>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const variant =
    priority === "urgent"
      ? "danger"
      : priority === "high"
        ? "warning"
        : priority === "medium"
          ? "info"
          : "outline";
  return <Badge variant={variant}>{PRIORITY_LABELS[priority] || priority}</Badge>;
}

export function DSAStatusBadge({ status }: { status: DSAStatus }) {
  const variant =
    status === "solved"
      ? "success"
      : status === "attempted"
        ? "info"
        : status === "needs_revision"
          ? "warning"
          : status === "assigned"
            ? "default"
            : "outline";
  return <Badge variant={variant}>{DSA_STATUS_LABELS[status] || status}</Badge>;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 px-6 py-10 text-center",
        className
      )}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <Icon className="h-5 w-5" />
      </div>
      <h4 className="text-sm font-medium text-foreground">{title}</h4>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
