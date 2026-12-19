"use client";

import {
  ArrowDownRight,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Layers,
  Repeat,
  Sparkles,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  detectPointersForArray,
  extractCollections,
  formatSerializedValue,
  getChangedVariableKeys,
} from "@/lib/visualizer/heuristics";
import type {
  SerializedValue,
  TraceResult,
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

/**
 * Finds string variables worth rendering as character cells (only real non-empty strings
 * that are short enough to inspect box-by-box, e.g. s, t, clean, word).
 */
function extractCharacterStrings(variables: Record<string, SerializedValue>) {
  const out: Array<{ name: string; value: string }> = [];
  for (const [name, val] of Object.entries(variables)) {
    if (
      val.kind === "primitive" &&
      val.type === "string" &&
      val.value.length > 0 &&
      val.value.length <= 28 &&
      !/^\[.*\]$/.test(val.value)
    ) {
      out.push({ name, value: val.value });
    }
  }
  return out;
}

export function ExecutionCanvas({
  trace,
  activeStep,
  previousStep,
}: {
  trace: TraceResult | null;
  activeStep: TraceStep | null;
  previousStep: TraceStep | null;
}) {
  if (!trace || !activeStep) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex min-h-[260px] flex-col items-center justify-center p-8 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Sparkles className="h-6 w-6" />
          </div>
          <h2 className="text-base font-semibold">Interactive Execution Canvas</h2>
          <p className="mt-1 max-w-md text-xs text-muted-foreground">
            Click <span className="font-medium text-foreground">Run &amp; Trace</span>{" "}
            to watch arrays, pointers, sliding windows, Sets, Maps, and live
            variables animate step by step from the real sandbox execution trace.
          </p>
        </CardContent>
      </Card>
    );
  }

  const changedVars = getChangedVariableKeys(activeStep, previousStep);
  const { arrays, sets, maps } = extractCollections(activeStep.variables);
  const charStrings = extractCharacterStrings(activeStep.variables);
  const op = activeStep.operation;

  // Determine exact real duplicate / match query value when set_has or map_has/get fires
  const isSetHasTrue =
    op?.kind === "set_has" &&
    op.result?.kind === "primitive" &&
    op.result.type === "boolean" &&
    op.result.value === "true";

  const isSetHasFalse =
    op?.kind === "set_has" &&
    op.result?.kind === "primitive" &&
    op.result.type === "boolean" &&
    op.result.value === "false";

  const isSetAdd = op?.kind === "set_add";
  const isMapSet = op?.kind === "map_set";
  const isMapQuery = op?.kind === "map_has" || op?.kind === "map_get";
  const isDuplicateMatch = isSetHasTrue && op?.key != null;
  const queriedKeyJson = op?.key ? serializeKey(op.key) : null;

  // Highlight matching element inside arrays when a duplicate or lookup hit happens
  const arrayAccessMap = new Map<string, Set<number>>();
  for (const acc of activeStep.arrayAccesses || []) {
    const s = arrayAccessMap.get(acc.target) ?? new Set<number>();
    s.add(acc.index);
    arrayAccessMap.set(acc.target, s);
  }

  const variableEntries = Object.entries(activeStep.variables);

  const isFinalStep = activeStep.index === trace.steps.length - 1;
  const showFinalOutput = trace.ok && isFinalStep && trace.output !== null;

  return (
    <Card className="overflow-hidden border-border/90 bg-card shadow-sm">
      {/* Top Canvas Header / Active Operation Banner */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 transition-colors",
          isDuplicateMatch
            ? "bg-amber-500/12 dark:bg-amber-500/15"
            : isSetAdd || isMapSet
              ? "bg-emerald-500/10 dark:bg-emerald-500/15"
              : activeStep.event === "return"
                ? "bg-indigo-500/10 dark:bg-indigo-500/15"
                : "bg-muted/35"
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
            Step {activeStep.index + 1}/{trace.steps.length}
          </Badge>
          <Badge variant="info" className="tabular-nums">
            Line {activeStep.line}
          </Badge>
          {activeStep.loopIteration !== null && (
            <Badge variant="warning" className="gap-1 tabular-nums">
              <Repeat className="h-3 w-3" />
              Iter #{activeStep.loopIteration}
            </Badge>
          )}
          {typeof activeStep.branchTaken === "boolean" && (
            <Badge
              variant={activeStep.branchTaken ? "success" : "danger"}
              className="gap-1"
            >
              <GitBranch className="h-3 w-3" />
              {activeStep.branchTaken ? "true" : "false"}
            </Badge>
          )}
          {isDuplicateMatch && (
            <Badge className="gap-1 bg-amber-600 text-white hover:bg-amber-600">
              <Zap className="h-3 w-3" />
              Duplicate Found!
            </Badge>
          )}
          {isSetAdd && (
            <Badge variant="success" className="gap-1">
              <ArrowDownRight className="h-3 w-3" />
              Inserted into {op.target}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-foreground">
          {op ? (
            <span className="rounded-md border border-border bg-card px-2.5 py-1 font-semibold">
              {op.summary}
            </span>
          ) : (
            <span className="truncate max-w-md text-muted-foreground font-sans">
              {activeStep.description}
            </span>
          )}
        </div>
      </div>

      <CardContent className="p-4 sm:p-6 space-y-5 min-h-[320px] max-h-[540px] overflow-y-auto">
        {/* Return / Final Output Banner */}
        {(activeStep.returnValue !== null || showFinalOutput) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300/70 bg-emerald-500/10 px-4 py-3 text-sm dark:border-emerald-800/70">
            <div className="flex items-center gap-2 font-medium text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
              <span>
                {showFinalOutput
                  ? `Final Output (${activeStep.functionName} returned)`
                  : `Return from ${activeStep.functionName}()`}
              </span>
            </div>
            <code className="rounded-lg bg-emerald-600 px-3 py-1 font-mono text-sm font-bold text-white">
              {formatSerializedValue(
                showFinalOutput ? trace.output : activeStep.returnValue
              )}
            </code>
          </div>
        )}

        {/* Section 1: Input Arrays & Strings */}
        {(arrays.length > 0 || charStrings.length > 0) && (
          <div className="space-y-4">
            {arrays.map(({ name, value }) => {
              const { pointers, window: win } = detectPointersForArray(
                activeStep.variables,
                value.length
              );
              const accessedIndices = arrayAccessMap.get(name) ?? new Set<number>();
              const lowerName = name.toLowerCase();
              const isStack = lowerName === "stack" || lowerName === "st";
              const isQueue = lowerName === "queue" || lowerName === "q";
              const structureLabel = isStack
                ? "Stack"
                : isQueue
                  ? "Queue"
                  : "Array";

              const matchingIndices = new Set<number>();
              if (isDuplicateMatch && queriedKeyJson) {
                value.items.forEach((it, idx) => {
                  if (serializeKey(it) === queriedKeyJson) {
                    matchingIndices.add(idx);
                  }
                });
              }

              return (
                <div key={name} className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {structureLabel}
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
                        Window [{win.start}..{win.end}] · {win.leftName}=
                        {win.start}, {win.rightName}={win.end}
                      </Badge>
                    )}
                    {isStack && value.length > 0 && (
                      <Badge variant="secondary" className="text-[10px]">
                        top → index {value.length - 1}
                      </Badge>
                    )}
                    {isQueue && value.length > 0 && (
                      <Badge variant="secondary" className="text-[10px]">
                        front → 0 · back → {value.length - 1}
                      </Badge>
                    )}
                  </div>

                  {value.items.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-5 font-mono text-xs text-muted-foreground">
                      [ ] — empty {structureLabel.toLowerCase()}
                    </div>
                  ) : (
                    <div className="overflow-x-auto pb-1">
                      <div className="inline-flex items-end gap-2.5 px-1 pt-2">
                        {value.items.map((item, idx) => {
                          const herePointers = pointers.filter(
                            (p) => p.index === idx
                          );
                          const isAccessed = accessedIndices.has(idx);
                          const isDupCell = matchingIndices.has(idx);
                          const isCurrentPointer = herePointers.length > 0;
                          const inWindow =
                            win !== null && idx >= win.start && idx <= win.end;
                          const isStackTop = isStack && idx === value.length - 1;
                          const isQueueFront = isQueue && idx === 0;

                          return (
                            <div
                              key={idx}
                              className="flex flex-col items-center gap-1.5 transition-all duration-300"
                            >
                              {/* Pointer badges above box */}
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
                                {isStackTop && (
                                  <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white leading-none">
                                    top
                                  </span>
                                )}
                                {isQueueFront && (
                                  <span className="rounded bg-sky-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white leading-none">
                                    front
                                  </span>
                                )}
                              </div>

                              {/* Array Element Box */}
                              <div
                                className={cn(
                                  "relative flex h-14 min-w-[56px] items-center justify-center rounded-xl border-2 px-3 font-mono text-base font-bold transition-all duration-300",
                                  isDupCell
                                    ? "border-amber-500 bg-amber-500/20 text-amber-900 dark:text-amber-200 ring-2 ring-amber-400/50 -translate-y-1 shadow-md"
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

                              {/* Index label underneath */}
                              <span
                                className={cn(
                                  "font-mono text-xs tabular-nums transition-colors",
                                  isDupCell
                                    ? "font-bold text-amber-600 dark:text-amber-400"
                                    : isCurrentPointer || isAccessed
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
            })}

            {/* String Visualizer */}
            {arrays.length === 0 &&
              charStrings.map(({ name, value }) => {
                const { pointers, window: win } = detectPointersForArray(
                  activeStep.variables,
                  value.length
                );
                return (
                  <div key={name} className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        String
                      </span>
                      <span className="font-mono text-sm font-semibold">
                        {name}
                      </span>
                      <Badge variant="outline" className="text-[10px] tabular-nums">
                        len: {value.length}
                      </Badge>
                    </div>
                    <div className="overflow-x-auto pb-1">
                      <div className="inline-flex items-end gap-1.5 px-1 pt-2">
                        {value.split("").map((ch, idx) => {
                          const herePointers = pointers.filter(
                            (p) => p.index === idx
                          );
                          const inWindow =
                            win !== null && idx >= win.start && idx <= win.end;
                          return (
                            <div key={idx} className="flex flex-col items-center gap-1">
                              <div className="flex min-h-[16px] gap-0.5">
                                {herePointers.map((p, pIdx) => (
                                  <span
                                    key={p.name}
                                    className={cn(
                                      "rounded px-1 font-mono text-[9px] font-bold leading-4",
                                      POINTER_COLORS[pIdx % POINTER_COLORS.length]
                                    )}
                                  >
                                    {p.name}
                                  </span>
                                ))}
                              </div>
                              <div
                                className={cn(
                                  "flex h-11 w-10 items-center justify-center rounded-lg border-2 font-mono text-sm font-bold transition-all duration-300",
                                  herePointers.length > 0
                                    ? "border-primary bg-primary/12 text-primary -translate-y-0.5"
                                    : inWindow
                                      ? "border-sky-400/70 bg-sky-500/10 text-foreground"
                                      : "border-border bg-muted/30 text-foreground"
                                )}
                              >
                                {ch === " " ? "␣" : ch}
                              </div>
                              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                                {idx}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        )}

        {/* Section 2: Sets & Maps */}
        {(sets.length > 0 || maps.length > 0) && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {sets.map(({ name, value }) => {
              const isTargetOp = op?.target === name;
              const addedKeyJson =
                isTargetOp && isSetAdd && op?.key ? serializeKey(op.key) : null;
              const matchKeyJson =
                isTargetOp && isSetHasTrue && op?.key
                  ? serializeKey(op.key)
                  : null;
              const missBadge = isTargetOp && isSetHasFalse && op?.key;

              return (
                <div
                  key={name}
                  className={cn(
                    "rounded-xl border-2 p-4 space-y-3 transition-all duration-300",
                    isTargetOp && isSetHasTrue
                      ? "border-amber-500/80 bg-amber-500/8"
                      : isTargetOp && isSetAdd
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
                        size: {value.size}
                      </Badge>
                    </div>
                    {isTargetOp && isSetHasTrue && op?.key && (
                      <Badge className="bg-amber-600 text-white hover:bg-amber-600 text-[10px] font-mono">
                        {name}.has({formatSerializedValue(op.key)}) = true
                      </Badge>
                    )}
                    {missBadge && (
                      <Badge variant="secondary" className="text-[10px] font-mono">
                        {name}.has({formatSerializedValue(op.key)}) = false
                      </Badge>
                    )}
                    {isTargetOp && isSetAdd && op?.key && (
                      <Badge variant="success" className="text-[10px] font-mono">
                        + added {formatSerializedValue(op.key)}
                      </Badge>
                    )}
                  </div>

                  <div className="flex min-h-[52px] flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-card px-3.5 py-2.5 font-mono text-sm">
                    <span className="text-muted-foreground">&#123;</span>
                    {value.items.length === 0 ? (
                      <span className="text-xs text-muted-foreground px-1">
                        empty
                      </span>
                    ) : (
                      value.items.map((item, idx) => {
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
                    {value.truncated && (
                      <span className="text-xs text-muted-foreground">…</span>
                    )}
                    <span className="text-muted-foreground">&#125;</span>
                  </div>
                </div>
              );
            })}

            {maps.map(({ name, value }) => {
              const isTargetOp = op?.target === name;
              const touchedKeyJson =
                isTargetOp && op?.key ? serializeKey(op.key) : null;

              return (
                <div
                  key={name}
                  className={cn(
                    "rounded-xl border-2 p-4 space-y-3 transition-all duration-300",
                    isTargetOp && isMapSet
                      ? "border-emerald-500/70 bg-emerald-500/6"
                      : isTargetOp && isMapQuery
                        ? "border-primary/70 bg-primary/5"
                        : "border-border bg-muted/20"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Map —
                      </span>
                      <span className="font-mono text-sm font-semibold text-foreground">
                        {name}
                      </span>
                      <Badge variant="outline" className="text-[10px] tabular-nums">
                        size: {value.size}
                      </Badge>
                    </div>
                    {isTargetOp && op && (
                      <Badge
                        variant={isMapSet ? "success" : "info"}
                        className="text-[10px] font-mono"
                      >
                        {op.summary}
                      </Badge>
                    )}
                  </div>

                  {value.entries.length === 0 ? (
                    <div className="rounded-lg border border-border/70 bg-card px-3.5 py-3 font-mono text-xs text-muted-foreground">
                      &#123; empty &#125;
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {value.entries.map((entry, idx) => {
                        const isTouched =
                          touchedKeyJson === serializeKey(entry.key);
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
            })}
          </div>
        )}

        {/* Section 3: Live Variables Strip */}
        <div className="space-y-2 border-t border-border pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Live Variables
            </span>
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-mono">
              <Layers className="h-3 w-3" />
              {activeStep.callStack.map((f) => `${f}()`).join(" → ")}
            </span>
          </div>

          {variableEntries.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No local variables initialized yet.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
              {variableEntries.map(([key, val]) => {
                const isChanged = changedVars.has(key);
                return (
                  <div
                    key={key}
                    className={cn(
                      "rounded-lg border px-3 py-2 transition-all duration-300",
                      isChanged
                        ? "border-primary/60 bg-primary/8 dark:bg-primary/15"
                        : "border-border bg-muted/25"
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[11px] font-medium text-muted-foreground">
                        {key}
                      </span>
                      {isChanged && (
                        <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                      )}
                    </div>
                    <p
                      className="mt-0.5 truncate font-mono text-xs font-semibold text-foreground"
                      title={formatSerializedValue(val)}
                    >
                      {formatSerializedValue(val)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
