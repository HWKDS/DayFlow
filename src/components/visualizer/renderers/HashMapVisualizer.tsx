"use client";

import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { formatSerializedValue } from "@/lib/visualizer/heuristics";
import type {
  SerializedValue,
  TraceOperation,
} from "@/lib/visualizer/types";

function serializeKey(val: SerializedValue | null | undefined): string {
  return JSON.stringify(val ?? null);
}

export function HashMapVisualizer({
  name,
  kind,
  setVal,
  mapVal,
  operation,
}: {
  name: string;
  kind: "set" | "map";
  setVal?: Extract<SerializedValue, { kind: "set" }>;
  mapVal?: Extract<SerializedValue, { kind: "map" }>;
  operation: TraceOperation | null;
}) {
  const isTargetOp = operation?.target === name;

  if (kind === "set" && setVal) {
    const isSetAdd = isTargetOp && operation?.kind === "set_add";
    const isSetHasTrue =
      isTargetOp &&
      operation?.kind === "set_has" &&
      operation.result?.kind === "primitive" &&
      operation.result.value === "true";
    const isSetHasFalse =
      isTargetOp &&
      operation?.kind === "set_has" &&
      operation.result?.kind === "primitive" &&
      operation.result.value === "false";
    const addedKeyJson =
      isSetAdd && operation?.key ? serializeKey(operation.key) : null;
    const matchKeyJson =
      isSetHasTrue && operation?.key ? serializeKey(operation.key) : null;

    return (
      <div
        className={cn(
          "rounded-xl border-2 p-4 space-y-3 transition-all duration-300",
          isSetHasTrue
            ? "border-amber-500/80 bg-amber-500/8"
            : isSetAdd
              ? "border-emerald-500/70 bg-emerald-500/6"
              : "border-border bg-muted/20"
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Set —
            </span>
            <span className="font-mono text-sm font-semibold text-foreground">
              {name}
            </span>
            <Badge variant="outline" className="text-[10px] tabular-nums">
              size: {setVal.size}
            </Badge>
          </div>
          {isSetHasTrue && operation?.key && (
            <Badge className="bg-amber-600 text-white hover:bg-amber-600 text-[10px] font-mono">
              {name}.has({formatSerializedValue(operation.key)}) = true
            </Badge>
          )}
          {isSetHasFalse && operation?.key && (
            <Badge variant="secondary" className="text-[10px] font-mono">
              {name}.has({formatSerializedValue(operation.key)}) = false
            </Badge>
          )}
          {isSetAdd && operation?.key && (
            <Badge variant="success" className="text-[10px] font-mono">
              + added {formatSerializedValue(operation.key)}
            </Badge>
          )}
        </div>

        <div className="flex min-h-[52px] flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-card px-3.5 py-2.5 font-mono text-sm">
          <span className="text-muted-foreground">&#123;</span>
          {setVal.items.length === 0 ? (
            <span className="text-xs text-muted-foreground px-1">empty</span>
          ) : (
            setVal.items.map((item, idx) => {
              const keyJson = serializeKey(item);
              const isAdded = addedKeyJson === keyJson;
              const isMatch = matchKeyJson === keyJson;
              return (
                <span
                  key={`${keyJson}-${idx}`}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-sm font-bold transition-all duration-300",
                    isMatch
                      ? "border-amber-500 bg-amber-500/25 text-amber-900 dark:text-amber-100 ring-2 ring-amber-400/50 scale-105"
                      : isAdded
                        ? "border-emerald-500 bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 ring-2 ring-emerald-400/40 scale-105"
                        : "border-emerald-300/70 bg-emerald-500/10 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300"
                  )}
                >
                  {formatSerializedValue(item)}
                  {isMatch && (
                    <span className="font-sans text-[9px] font-bold uppercase">
                      match
                    </span>
                  )}
                  {isAdded && (
                    <span className="font-sans text-[9px] font-bold uppercase">
                      new
                    </span>
                  )}
                </span>
              );
            })
          )}
          {setVal.truncated && (
            <span className="text-xs text-muted-foreground">…</span>
          )}
          <span className="text-muted-foreground">&#125;</span>
        </div>
      </div>
    );
  }

  if (!mapVal) return null;
  const isMapSet = isTargetOp && operation?.kind === "map_set";
  const isMapQuery =
    isTargetOp &&
    (operation?.kind === "map_has" || operation?.kind === "map_get");
  const touchedKeyJson =
    isTargetOp && operation?.key ? serializeKey(operation.key) : null;

  return (
    <div
      className={cn(
        "rounded-xl border-2 p-4 space-y-3 transition-all duration-300",
        isMapSet
          ? "border-emerald-500/70 bg-emerald-500/6"
          : isMapQuery
            ? "border-primary/70 bg-primary/5"
            : "border-border bg-muted/20"
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            HashMap —
          </span>
          <span className="font-mono text-sm font-semibold text-foreground">
            {name}
          </span>
          <Badge variant="outline" className="text-[10px] tabular-nums">
            size: {mapVal.size}
          </Badge>
        </div>
        {isTargetOp && operation && (
          <Badge
            variant={isMapSet ? "success" : "info"}
            className="text-[10px] font-mono"
          >
            {operation.summary}
          </Badge>
        )}
      </div>

      {mapVal.entries.length === 0 ? (
        <div className="rounded-lg border border-border/70 bg-card px-3.5 py-3 font-mono text-xs text-muted-foreground">
          &#123; empty &#125;
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {mapVal.entries.map((entry, idx) => {
            const isTouched = touchedKeyJson === serializeKey(entry.key);
            return (
              <div
                key={idx}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs transition-all duration-300",
                  isTouched
                    ? "border-primary bg-primary/15 text-foreground ring-2 ring-primary/30 scale-105"
                    : "border-border bg-card text-foreground"
                )}
              >
                <span className="text-muted-foreground">
                  {formatSerializedValue(entry.key)}
                </span>
                <ArrowRight className="h-3 w-3 text-muted-foreground" />
                <span className="font-bold">
                  {formatSerializedValue(entry.value)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
