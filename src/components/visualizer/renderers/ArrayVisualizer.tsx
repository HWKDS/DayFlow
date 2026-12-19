"use client";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  detectPointersForArray,
  formatSerializedValue,
} from "@/lib/visualizer/heuristics";
import type {
  SerializedValue,
  TraceStep,
} from "@/lib/visualizer/types";

const POINTER_COLORS = [
  "bg-indigo-600 text-white",
  "bg-rose-600 text-white",
  "bg-emerald-600 text-white",
  "bg-amber-600 text-white",
  "bg-sky-600 text-white",
];

function serializeKey(val: SerializedValue | null | undefined): string {
  return JSON.stringify(val ?? null);
}

export function ArrayVisualizer({
  name,
  value,
  activeStep,
  isDuplicateMatch,
  queriedKeyJson,
}: {
  name: string;
  value: Extract<SerializedValue, { kind: "array" }>;
  activeStep: TraceStep;
  isDuplicateMatch: boolean;
  queriedKeyJson: string | null;
}) {
  const { pointers, window: win } = detectPointersForArray(
    activeStep.variables,
    value.length
  );

  const accessedIndices = new Set<number>();
  for (const acc of activeStep.arrayAccesses || []) {
    if (acc.target === name) accessedIndices.add(acc.index);
  }

  const matchingIndices = new Set<number>();
  if (isDuplicateMatch && queriedKeyJson) {
    value.items.forEach((it, idx) => {
      if (serializeKey(it) === queriedKeyJson) matchingIndices.add(idx);
    });
  }

  const writtenIndex =
    activeStep.operation?.kind === "array_write" &&
    activeStep.operation.target === name &&
    activeStep.operation.key?.kind === "primitive"
      ? Number(activeStep.operation.key.value)
      : null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Array
          </span>
          <span className="font-mono text-sm font-semibold text-foreground">
            {name}
          </span>
          <Badge variant="outline" className="text-[10px] tabular-nums">
            len: {value.length}
          </Badge>
        </div>
        {win && (
          <Badge variant="info" className="text-[10px] font-mono">
            Window [{win.start}..{win.end}] · {win.leftName}={win.start},{" "}
            {win.rightName}={win.end}
          </Badge>
        )}
      </div>

      {value.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-5 font-mono text-xs text-muted-foreground">
          [ ] — empty array
        </div>
      ) : (
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex items-end gap-2.5 px-1 pt-2">
            {value.items.map((item, idx) => {
              const herePointers = pointers.filter((p) => p.index === idx);
              const isAccessed = accessedIndices.has(idx);
              const isWritten = writtenIndex === idx;
              const isDupCell = matchingIndices.has(idx);
              const isCurrentPointer = herePointers.length > 0;
              const inWindow =
                win !== null && idx >= win.start && idx <= win.end;

              return (
                <div
                  key={idx}
                  className="flex flex-col items-center gap-1.5 transition-all duration-300"
                >
                  <div className="flex min-h-[20px] flex-wrap items-center justify-center gap-1">
                    {herePointers.map((p, pIdx) => (
                      <span
                        key={p.name}
                        className={cn(
                          "rounded px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none shadow-xs transition-all duration-300",
                          POINTER_COLORS[pIdx % POINTER_COLORS.length]
                        )}
                      >
                        {p.name}
                      </span>
                    ))}
                  </div>

                  <div
                    className={cn(
                      "relative flex h-14 min-w-[56px] items-center justify-center rounded-xl border-2 px-3 font-mono text-base font-bold transition-all duration-300",
                      isDupCell
                        ? "border-amber-500 bg-amber-500/20 text-amber-900 dark:text-amber-200 ring-2 ring-amber-400/50 -translate-y-1 shadow-md"
                        : isWritten
                          ? "border-emerald-500 bg-emerald-500/18 text-emerald-800 dark:text-emerald-200 ring-2 ring-emerald-400/40 -translate-y-0.5"
                          : isCurrentPointer || isAccessed
                            ? "border-primary bg-primary/12 text-primary ring-2 ring-primary/30 -translate-y-0.5 shadow-sm"
                            : inWindow
                              ? "border-sky-400/70 bg-sky-500/10 text-foreground"
                              : "border-border bg-muted/30 text-foreground"
                    )}
                  >
                    {formatSerializedValue(item)}
                    {isDupCell && (
                      <span className="absolute -top-2 -right-2 rounded-full bg-amber-500 px-1.5 py-0.5 font-sans text-[8px] font-bold uppercase text-white shadow">
                        dup
                      </span>
                    )}
                  </div>

                  <span
                    className={cn(
                      "font-mono text-xs tabular-nums transition-colors",
                      isDupCell
                        ? "font-bold text-amber-600 dark:text-amber-400"
                        : isCurrentPointer || isAccessed || isWritten
                          ? "font-bold text-primary"
                          : "text-muted-foreground"
                    )}
                  >
                    {idx}
                  </span>
                </div>
              );
            })}
            {value.truncated && (
              <span className="self-center px-2 text-xs text-muted-foreground">
                +{value.length - value.items.length} more
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
