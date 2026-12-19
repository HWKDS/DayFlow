"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { formatSerializedValue } from "@/lib/visualizer/heuristics";
import type {
  SerializedValue,
  StructureSnapshot,
  TraceOperation,
} from "@/lib/visualizer/types";

export function StackVisualizer({
  structure,
  items,
  operation,
}: {
  structure: StructureSnapshot;
  items: SerializedValue[];
  operation: TraceOperation | null;
}) {
  const isTargetOp =
    operation !== null &&
    (operation.target === structure.name ||
      operation.target.endsWith(`.${structure.name}`) ||
      structure.metadata?.className !== undefined);

  const isPush = isTargetOp && operation?.kind === "array_push";
  const isPop = isTargetOp && operation?.kind === "array_pop";

  // Display top of stack visually at the top (LIFO order)
  const reversed = [...items].reverse();

  return (
    <div className="rounded-xl border-2 border-border bg-muted/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Stack (LIFO)
          </span>
          <span className="font-mono text-sm font-semibold text-foreground">
            {structure.name}
          </span>
          <Badge variant="outline" className="text-[10px] tabular-nums">
            size: {items.length}
          </Badge>
          {structure.confidence === "operations" && (
            <Badge variant="secondary" className="text-[10px]">
              push/pop detected
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isPush && operation && (
            <Badge variant="success" className="gap-1 font-mono text-[10px]">
              <ArrowDown className="h-3 w-3" />
              push({formatSerializedValue(operation.value)})
            </Badge>
          )}
          {isPop && operation && (
            <Badge variant="warning" className="gap-1 font-mono text-[10px]">
              <ArrowUp className="h-3 w-3" />
              pop() → {formatSerializedValue(operation.result)}
            </Badge>
          )}
          {items.length > 0 && (
            <Badge variant="info" className="font-mono text-[10px]">
              TOP = {formatSerializedValue(items[items.length - 1])}
            </Badge>
          )}
        </div>
      </div>

      <div className="flex justify-center py-2">
        <div className="w-full max-w-[260px] rounded-b-xl border-x-2 border-b-2 border-primary/40 bg-card/80 px-3 pt-2 pb-3 space-y-2 min-h-[120px] flex flex-col justify-end">
          {reversed.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-6 font-mono text-xs text-muted-foreground">
              empty stack
            </div>
          ) : (
            reversed.map((item, revIdx) => {
              const originalIndex = items.length - 1 - revIdx;
              const isTop = revIdx === 0;
              const isJustPushed = isTop && isPush;
              return (
                <div
                  key={`${originalIndex}-${revIdx}`}
                  className={cn(
                    "relative flex items-center justify-between rounded-lg border-2 px-3 py-2 font-mono text-sm font-bold transition-all duration-300",
                    isJustPushed
                      ? "border-emerald-500 bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 ring-2 ring-emerald-400/40 -translate-y-0.5 shadow-sm"
                      : isTop
                        ? "border-primary bg-primary/12 text-primary shadow-sm"
                        : "border-border bg-muted/40 text-foreground"
                  )}
                >
                  <span className="text-[10px] font-normal text-muted-foreground tabular-nums">
                    [{originalIndex}]
                  </span>
                  <span className="truncate px-2">
                    {formatSerializedValue(item)}
                  </span>
                  <span className="min-w-[34px] text-right">
                    {isTop && (
                      <span className="rounded bg-primary px-1.5 py-0.5 font-sans text-[9px] font-bold uppercase text-primary-foreground">
                        TOP
                      </span>
                    )}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {isPop && operation && (
        <div className="text-center font-mono text-[11px] text-amber-700 dark:text-amber-300">
          Popped <span className="font-bold">{formatSerializedValue(operation.result)}</span> from TOP
        </div>
      )}
    </div>
  );
}
