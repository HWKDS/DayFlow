"use client";

import { ArrowRight, RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { formatSerializedValue } from "@/lib/visualizer/heuristics";
import type {
  SerializedValue,
  StructureSnapshot,
  TraceOperation,
} from "@/lib/visualizer/types";

export function QueueVisualizer({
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

  const isEnqueue = isTargetOp && operation?.kind === "array_push";
  const isDequeue = isTargetOp && operation?.kind === "array_shift";
  const isCircular = Boolean(structure.metadata?.isCircularQueue);
  const frontIdx =
    typeof structure.metadata?.frontIndex === "number"
      ? structure.metadata.frontIndex
      : items.length > 0
        ? 0
        : -1;
  const rearIdx =
    typeof structure.metadata?.rearIndex === "number"
      ? structure.metadata.rearIndex
      : items.length > 0
        ? items.length - 1
        : -1;

  return (
    <div className="rounded-xl border-2 border-border bg-muted/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {isCircular ? "Circular Queue" : "Queue (FIFO)"}
          </span>
          <span className="font-mono text-sm font-semibold text-foreground">
            {structure.name}
          </span>
          <Badge variant="outline" className="text-[10px] tabular-nums">
            size: {items.length}
          </Badge>
          {isCircular && (
            <Badge variant="info" className="gap-1 text-[10px]">
              <RotateCw className="h-3 w-3" />
              wrapped
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isEnqueue && operation && (
            <Badge variant="success" className="font-mono text-[10px]">
              enqueue({formatSerializedValue(operation.value)})
            </Badge>
          )}
          {isDequeue && operation && (
            <Badge variant="warning" className="font-mono text-[10px]">
              dequeue() → {formatSerializedValue(operation.result)}
            </Badge>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card px-4 py-6 text-center font-mono text-xs text-muted-foreground">
          empty queue · FRONT = null · REAR = null
        </div>
      ) : (
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex items-center gap-1.5 px-1 py-2">
            <span className="mr-1 rounded bg-sky-600/15 px-2 py-1 font-sans text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300">
              OUT ←
            </span>
            {items.map((item, idx) => {
              const isFront = idx === frontIdx;
              const isRear = idx === rearIdx;
              const isNew = isRear && isEnqueue;
              return (
                <div key={idx} className="inline-flex items-center gap-1.5">
                  <div className="flex flex-col items-center gap-1">
                    <div className="flex min-h-[18px] items-center gap-1">
                      {isFront && (
                        <span className="rounded bg-sky-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white leading-none">
                          FRONT
                        </span>
                      )}
                      {isRear && (
                        <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white leading-none">
                          REAR
                        </span>
                      )}
                    </div>
                    <div
                      className={cn(
                        "flex h-13 min-w-[58px] items-center justify-center rounded-xl border-2 px-3 font-mono text-sm font-bold transition-all duration-300",
                        isNew
                          ? "border-emerald-500 bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 ring-2 ring-emerald-400/40"
                          : isFront
                            ? "border-sky-500 bg-sky-500/15 text-sky-800 dark:text-sky-200"
                            : isRear
                              ? "border-emerald-500/70 bg-emerald-500/10 text-foreground"
                              : "border-border bg-card text-foreground"
                      )}
                    >
                      {formatSerializedValue(item)}
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      {idx}
                    </span>
                  </div>
                  {idx < items.length - 1 && (
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                  )}
                </div>
              );
            })}
            <span className="ml-1 rounded bg-emerald-600/15 px-2 py-1 font-sans text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
              ← IN
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
