"use client";

import { useMemo } from "react";
import {
  ArrowDownRight,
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
  formatSerializedValue,
  getChangedVariableKeys,
} from "@/lib/visualizer/heuristics";
import { detectStructures } from "@/lib/visualizer/structure-detector";
import type {
  SerializedValue,
  StructureSnapshot,
  TraceResult,
  TraceStep,
} from "@/lib/visualizer/types";
import { ArrayVisualizer } from "@/components/visualizer/renderers/ArrayVisualizer";
import { GraphVisualizer } from "@/components/visualizer/renderers/GraphVisualizer";
import { HashMapVisualizer } from "@/components/visualizer/renderers/HashMapVisualizer";
import { HeapVisualizer } from "@/components/visualizer/renderers/HeapVisualizer";
import { LinkedListVisualizer } from "@/components/visualizer/renderers/LinkedListVisualizer";
import { MatrixVisualizer } from "@/components/visualizer/renderers/MatrixVisualizer";
import { ObjectGraphVisualizer } from "@/components/visualizer/renderers/ObjectGraphVisualizer";
import { QueueVisualizer } from "@/components/visualizer/renderers/QueueVisualizer";
import { StackVisualizer } from "@/components/visualizer/renderers/StackVisualizer";
import { TreeVisualizer } from "@/components/visualizer/renderers/TreeVisualizer";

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

function getArrayItemsForStructure(
  structure: StructureSnapshot,
  activeStep: TraceStep
): SerializedValue[] {
  const varVal = activeStep.variables[structure.name];
  if (varVal?.kind === "array") return varVal.items;
  const arrId = structure.rootIds[0];
  if (arrId) {
    const obj = (activeStep.objects ?? []).find((o) => o.id === arrId);
    if (obj?.items) return obj.items;
  }
  return [];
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
  const structures = useMemo(() => {
    if (!trace || !activeStep) return [];
    return detectStructures(trace.steps, activeStep);
  }, [trace, activeStep]);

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
            to watch arrays, stacks, queues, linked lists, trees, graphs, heaps,
            matrices, Sets, Maps, and live variables animate step by step from the
            real sandbox execution trace.
          </p>
        </CardContent>
      </Card>
    );
  }

  const changedVars = getChangedVariableKeys(activeStep, previousStep);
  const charStrings = extractCharacterStrings(activeStep.variables);
  const op = activeStep.operation;

  const isSetHasTrue =
    op?.kind === "set_has" &&
    op.result?.kind === "primitive" &&
    op.result.type === "boolean" &&
    op.result.value === "true";

  const isSetAdd = op?.kind === "set_add";
  const isMapSet = op?.kind === "map_set";
  const isPropWrite = op?.kind === "prop_write";
  const isDuplicateMatch = isSetHasTrue && op?.key != null;
  const queriedKeyJson = op?.key ? serializeKey(op.key) : null;

  const hasArrayOrComplex = structures.some(
    (s) =>
      s.type === "array" ||
      s.type === "matrix" ||
      s.type === "linked-list" ||
      s.type === "tree" ||
      s.type === "graph" ||
      s.type === "heap" ||
      s.type === "stack" ||
      s.type === "queue"
  );

  // Split detected structures cleanly for layout
  const primaryStructures = structures.filter(
    (s) => s.type !== "set" && s.type !== "hashmap" && s.type !== "object-graph"
  );
  const collectionStructures = structures.filter(
    (s) => s.type === "set" || s.type === "hashmap"
  );
  const fallbackStructures = structures.filter((s) => s.type === "object-graph");

  const variableEntries = Object.entries(activeStep.variables);
  const isFinalStep = activeStep.index === trace.steps.length - 1;
  const showFinalOutput = trace.ok && isFinalStep && trace.output !== null;

  return (
    <Card className="overflow-hidden border-border/90 bg-card shadow-sm">
      {/* Top Canvas Header / Active Operation Banner */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 transition-colors",
          isDuplicateMatch || isPropWrite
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
          {isPropWrite && op && (
            <Badge className="gap-1 bg-amber-600 text-white hover:bg-amber-600">
              <Zap className="h-3 w-3" />
              Reference Updated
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

      <CardContent className="p-4 sm:p-6 space-y-5 min-h-[320px] max-h-[560px] overflow-y-auto">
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
            <code className="rounded-lg bg-emerald-600 px-3 py-1 font-mono text-sm font-bold text-white max-w-full truncate">
              {formatSerializedValue(
                showFinalOutput ? trace.output : activeStep.returnValue
              )}
            </code>
          </div>
        )}

        {/* Section 1: Primary Data Structures (LinkedList, Tree, Graph, Heap, Stack, Queue, Matrix, Array) */}
        {primaryStructures.length > 0 && (
          <div className="space-y-4">
            {primaryStructures.map((structure) => {
              switch (structure.type) {
                case "linked-list":
                  return (
                    <LinkedListVisualizer
                      key={structure.id}
                      structure={structure}
                      activeStep={activeStep}
                    />
                  );
                case "tree":
                  return (
                    <TreeVisualizer
                      key={structure.id}
                      structure={structure}
                      activeStep={activeStep}
                    />
                  );
                case "graph":
                  return (
                    <GraphVisualizer
                      key={structure.id}
                      structure={structure}
                      activeStep={activeStep}
                    />
                  );
                case "heap":
                  return (
                    <HeapVisualizer
                      key={structure.id}
                      structure={structure}
                      activeStep={activeStep}
                    />
                  );
                case "stack":
                  return (
                    <StackVisualizer
                      key={structure.id}
                      structure={structure}
                      items={getArrayItemsForStructure(structure, activeStep)}
                      operation={op}
                    />
                  );
                case "queue":
                  return (
                    <QueueVisualizer
                      key={structure.id}
                      structure={structure}
                      items={getArrayItemsForStructure(structure, activeStep)}
                      operation={op}
                    />
                  );
                case "matrix": {
                  const arrVal = activeStep.variables[structure.name];
                  if (arrVal?.kind !== "array") return null;
                  return (
                    <MatrixVisualizer
                      key={structure.id}
                      structure={structure}
                      value={arrVal}
                    />
                  );
                }
                case "array": {
                  const arrVal = activeStep.variables[structure.name];
                  if (arrVal?.kind !== "array") return null;
                  return (
                    <ArrayVisualizer
                      key={structure.id}
                      name={structure.name}
                      value={arrVal}
                      activeStep={activeStep}
                      isDuplicateMatch={isDuplicateMatch}
                      queriedKeyJson={queriedKeyJson}
                    />
                  );
                }
                default:
                  return null;
              }
            })}
          </div>
        )}

        {/* String Visualizer (when no array/complex primary structure already dominates) */}
        {!hasArrayOrComplex && charStrings.length > 0 && (
          <div className="space-y-4">
            {charStrings.map(({ name, value }) => {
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
                    <span className="font-mono text-sm font-semibold">{name}</span>
                    <Badge variant="outline" className="text-[10px] tabular-nums">
                      len: {value.length}
                    </Badge>
                  </div>
                  <div className="overflow-x-auto pb-1">
                    <div className="inline-flex items-end gap-1.5 px-1 pt-2">
                      {value.split("").map((ch, idx) => {
                        const herePointers = pointers.filter((p) => p.index === idx);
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

        {/* Section 2: Sets & HashMaps */}
        {collectionStructures.length > 0 && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {collectionStructures.map((structure) => {
              const raw = activeStep.variables[structure.name];
              if (structure.type === "set" && raw?.kind === "set") {
                return (
                  <HashMapVisualizer
                    key={structure.id}
                    name={structure.name}
                    kind="set"
                    setVal={raw}
                    operation={op}
                  />
                );
              }
              if (structure.type === "hashmap" && raw?.kind === "map") {
                return (
                  <HashMapVisualizer
                    key={structure.id}
                    name={structure.name}
                    kind="map"
                    mapVal={raw}
                    operation={op}
                  />
                );
              }
              return null;
            })}
          </div>
        )}

        {/* Section 3: Fallback Object/Reference Views for ambiguous structures */}
        {fallbackStructures.length > 0 && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {fallbackStructures.map((structure) => {
              const raw = activeStep.variables[structure.name];
              if (raw?.kind !== "object") return null;
              return (
                <ObjectGraphVisualizer
                  key={structure.id}
                  structure={structure}
                  value={raw}
                />
              );
            })}
          </div>
        )}

        {/* Section 4: Live Variables Strip */}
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
