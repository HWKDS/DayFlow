"use client";

import { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { formatSerializedValue } from "@/lib/visualizer/heuristics";
import type {
  ObjectSnapshot,
  StructureSnapshot,
  TraceStep,
} from "@/lib/visualizer/types";

const PTR_BADGE_STYLES: Record<string, string> = {
  head: "bg-indigo-600 text-white",
  tail: "bg-purple-600 text-white",
  prev: "bg-amber-600 text-white",
  curr: "bg-emerald-600 text-white",
  current: "bg-emerald-600 text-white",
  next: "bg-sky-600 text-white",
  slow: "bg-rose-600 text-white",
  fast: "bg-orange-600 text-white",
};

function getNodeValue(obj: ObjectSnapshot): string {
  const v = obj.properties.val ?? obj.properties.value ?? obj.properties.data ?? obj.properties.key;
  return v ? formatSerializedValue(v) : obj.id;
}

function getNextId(obj: ObjectSnapshot): string | null {
  const n = obj.properties.next;
  return n && n.kind === "ref" ? n.objectId : null;
}

function getPrevId(obj: ObjectSnapshot): string | null {
  const p = obj.properties.prev ?? obj.properties.previous;
  return p && p.kind === "ref" ? p.objectId : null;
}

export function LinkedListVisualizer({
  structure,
  activeStep,
}: {
  structure: StructureSnapshot;
  activeStep: TraceStep;
}) {
  const objectMap = useMemo(() => {
    const m = new Map<string, ObjectSnapshot>();
    for (const o of activeStep.objects ?? []) m.set(o.id, o);
    return m;
  }, [activeStep.objects]);

  const isDoubly = Boolean(structure.metadata?.isDoubly);
  const changedRefs = structure.metadata?.changedRefs ?? [];
  const changedFromIds = new Set(changedRefs.map((c) => c.fromObjectId));

  // Order nodes cleanly following real `next` pointers starting from roots, handling cycles & detached sublists safely
  const orderedIds = useMemo(() => {
    const result: string[] = [];
    const seen = new Set<string>();
    const groupSet = new Set(structure.objectIds);

    function walkFrom(startId: string) {
      let curr: string | null = startId;
      while (curr && groupSet.has(curr) && !seen.has(curr)) {
        seen.add(curr);
        result.push(curr);
        const node = objectMap.get(curr);
        curr = node ? getNextId(node) : null;
      }
    }

    for (const r of structure.rootIds) walkFrom(r);
    for (const id of structure.objectIds) {
      if (!seen.has(id)) walkFrom(id);
    }
    return result;
  }, [structure.objectIds, structure.rootIds, objectMap]);

  const idToIndex = new Map<string, number>();
  orderedIds.forEach((id, idx) => idToIndex.set(id, idx));

  // Layout geometry for SVG arrows
  const NODE_W = isDoubly ? 124 : 108;
  const NODE_H = 54;
  const GAP = 46;
  const PAD_X = 24;
  const PTR_TOP = 38;
  const ROW_Y = PTR_TOP + 10;
  const HAS_NULL_END = orderedIds.some((id) => {
    const o = objectMap.get(id);
    return o && getNextId(o) === null;
  });

  const svgWidth = Math.max(
    360,
    PAD_X * 2 + orderedIds.length * NODE_W + Math.max(0, orderedIds.length - 1) * GAP + (HAS_NULL_END ? 74 : 20)
  );
  const svgHeight = ROW_Y + NODE_H + 64;

  // Group pointer variables per node ID
  const pointersByNode = new Map<string, string[]>();
  const nullPointers: string[] = [];
  for (const [ptrName, target] of Object.entries(structure.pointers)) {
    if (typeof target === "string" && idToIndex.has(target)) {
      const list = pointersByNode.get(target) ?? [];
      list.push(ptrName);
      pointersByNode.set(target, list);
    } else if (target === null) {
      nullPointers.push(ptrName);
    }
  }

  return (
    <div className="rounded-xl border-2 border-border bg-muted/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {isDoubly ? "Doubly Linked List" : "Linked List"}
          </span>
          <span className="font-mono text-sm font-semibold text-foreground">
            {structure.name}
          </span>
          <Badge variant="outline" className="text-[10px] tabular-nums">
            {orderedIds.length} node{orderedIds.length === 1 ? "" : "s"}
          </Badge>
          {structure.metadata?.hasCycle && (
            <Badge variant="warning" className="gap-1 text-[10px]">
              <RotateCcw className="h-3 w-3" />
              cycle detected
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {changedRefs.map((cr, idx) => (
            <Badge key={idx} className="bg-amber-600 text-white hover:bg-amber-600 font-mono text-[10px]">
              {cr.fromObjectId}.{cr.property}: {cr.previousToObjectId ?? "null"} →{" "}
              {cr.toObjectId ?? "null"}
            </Badge>
          ))}
          {nullPointers.map((pn) => (
            <Badge key={pn} variant="secondary" className="font-mono text-[10px]">
              {pn} = null
            </Badge>
          ))}
        </div>
      </div>

      {orderedIds.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card px-4 py-6 text-center font-mono text-xs text-muted-foreground">
          head → null (empty linked list)
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card p-2">
          <svg
            width={svgWidth}
            height={svgHeight}
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="block min-w-full"
          >
            <defs>
              <marker
                id="ll-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" className="fill-muted-foreground" />
              </marker>
              <marker
                id="ll-arrow-changed"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" className="fill-amber-500" />
              </marker>
              <marker
                id="ll-arrow-cycle"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" className="fill-rose-500" />
              </marker>
            </defs>

            {/* Draw `next` and `prev` edges */}
            {orderedIds.map((nodeId, idx) => {
              const node = objectMap.get(nodeId);
              if (!node) return null;
              const x1 = PAD_X + idx * (NODE_W + GAP) + NODE_W;
              const yMid = ROW_Y + NODE_H / 2;
              const nextId = getNextId(node);
              const isChangedNext = changedRefs.some(
                (cr) => cr.fromObjectId === nodeId && cr.property === "next"
              );

              const els: React.ReactNode[] = [];

              if (nextId === null) {
                // Draw short arrow to `null` pill
                const nullX = x1 + 26;
                els.push(
                  <g key={`next-null-${nodeId}`}>
                    <line
                      x1={x1}
                      y1={yMid}
                      x2={nullX}
                      y2={yMid}
                      strokeWidth={isChangedNext ? 2.5 : 1.75}
                      className={isChangedNext ? "stroke-amber-500" : "stroke-muted-foreground/70"}
                      markerEnd={isChangedNext ? "url(#ll-arrow-changed)" : "url(#ll-arrow)"}
                    />
                    <text
                      x={nullX + 10}
                      y={yMid + 4}
                      className="fill-muted-foreground font-mono text-[11px]"
                    >
                      null
                    </text>
                  </g>
                );
              } else if (idToIndex.has(nextId)) {
                const targetIdx = idToIndex.get(nextId)!;
                const targetX = PAD_X + targetIdx * (NODE_W + GAP);
                if (targetIdx === idx + 1) {
                  els.push(
                    <line
                      key={`next-${nodeId}`}
                      x1={x1}
                      y1={isDoubly ? yMid - 7 : yMid}
                      x2={targetX - 3}
                      y2={isDoubly ? yMid - 7 : yMid}
                      strokeWidth={isChangedNext ? 2.8 : 1.8}
                      className={isChangedNext ? "stroke-amber-500 transition-all duration-300" : "stroke-muted-foreground/80"}
                      markerEnd={isChangedNext ? "url(#ll-arrow-changed)" : "url(#ll-arrow)"}
                    />
                  );
                } else {
                  // Backward / skip / cycle edge drawn as a curved arc underneath
                  const isCycleEdge = targetIdx <= idx;
                  const fromCx = PAD_X + idx * (NODE_W + GAP) + NODE_W / 2;
                  const toCx = targetX + NODE_W / 2;
                  const arcDepth = isCycleEdge ? 42 + Math.min(20, (idx - targetIdx) * 4) : 32;
                  const pathD = `M ${fromCx} ${ROW_Y + NODE_H} Q ${(fromCx + toCx) / 2} ${ROW_Y + NODE_H + arcDepth} ${toCx} ${ROW_Y + NODE_H + 3}`;
                  els.push(
                    <path
                      key={`next-arc-${nodeId}`}
                      d={pathD}
                      fill="none"
                      strokeWidth={isChangedNext ? 2.8 : 2}
                      strokeDasharray={isCycleEdge && !isChangedNext ? "5 3" : undefined}
                      className={
                        isChangedNext
                          ? "stroke-amber-500 transition-all duration-300"
                          : isCycleEdge
                            ? "stroke-rose-500"
                            : "stroke-indigo-500"
                      }
                      markerEnd={
                        isChangedNext
                          ? "url(#ll-arrow-changed)"
                          : isCycleEdge
                            ? "url(#ll-arrow-cycle)"
                            : "url(#ll-arrow)"
                      }
                    />
                  );
                }
              }

              // Doubly linked `prev` edge
              if (isDoubly) {
                const prevId = getPrevId(node);
                if (prevId && idToIndex.has(prevId)) {
                  const pIdx = idToIndex.get(prevId)!;
                  if (pIdx === idx - 1) {
                    const leftX = PAD_X + idx * (NODE_W + GAP);
                    const prevRightX = PAD_X + pIdx * (NODE_W + GAP) + NODE_W;
                    els.push(
                      <line
                        key={`prev-${nodeId}`}
                        x1={leftX}
                        y1={yMid + 8}
                        x2={prevRightX + 3}
                        y2={yMid + 8}
                        strokeWidth={1.6}
                        className="stroke-purple-500/75"
                        markerEnd="url(#ll-arrow)"
                      />
                    );
                  }
                }
              }

              return els;
            })}

            {/* Draw node boxes and pointer badges */}
            {orderedIds.map((nodeId, idx) => {
              const node = objectMap.get(nodeId);
              if (!node) return null;
              const x = PAD_X + idx * (NODE_W + GAP);
              const valStr = getNodeValue(node);
              const ptrs = pointersByNode.get(nodeId) ?? [];
              const isChanged = changedFromIds.has(nodeId);
              const hasActivePtr = ptrs.length > 0;
              const isCycleEntry = structure.metadata?.cycleEntryId === nodeId;

              return (
                <g key={nodeId} className="transition-all duration-300">
                  {/* Pointer labels above node */}
                  {ptrs.length > 0 && (
                    <foreignObject x={x - 10} y={2} width={NODE_W + 20} height={36}>
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        {ptrs.map((p) => (
                          <span
                            key={p}
                            className={cn(
                              "rounded px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none shadow-xs",
                              PTR_BADGE_STYLES[p.toLowerCase()] ?? "bg-primary text-primary-foreground"
                            )}
                          >
                            {p}
                          </span>
                        ))}
                      </div>
                    </foreignObject>
                  )}

                  {/* Node body */}
                  <rect
                    x={x}
                    y={ROW_Y}
                    width={NODE_W}
                    height={NODE_H}
                    rx={10}
                    strokeWidth={isChanged ? 2.5 : hasActivePtr || isCycleEntry ? 2 : 1.5}
                    className={cn(
                      "transition-all duration-300",
                      isChanged
                        ? "fill-amber-500/15 stroke-amber-500"
                        : isCycleEntry
                          ? "fill-rose-500/10 stroke-rose-500"
                          : hasActivePtr
                            ? "fill-primary/10 stroke-primary"
                            : "fill-background stroke-border"
                    )}
                  />

                  {/* Field dividers inside node */}
                  <line
                    x1={x + NODE_W * 0.62}
                    y1={ROW_Y}
                    x2={x + NODE_W * 0.62}
                    y2={ROW_Y + NODE_H}
                    className="stroke-border"
                  />

                  <text
                    x={x + NODE_W * 0.31}
                    y={ROW_Y + NODE_H / 2 + 5}
                    textAnchor="middle"
                    className="fill-foreground font-mono text-sm font-bold"
                  >
                    {valStr}
                  </text>
                  <text
                    x={x + NODE_W * 0.81}
                    y={ROW_Y + NODE_H / 2 + 3}
                    textAnchor="middle"
                    className="fill-muted-foreground font-mono text-[10px]"
                  >
                    {isDoubly ? "p/n" : "next"}
                  </text>

                  {/* Object ID underneath */}
                  <text
                    x={x + NODE_W / 2}
                    y={ROW_Y + NODE_H + 16}
                    textAnchor="middle"
                    className="fill-muted-foreground/75 font-mono text-[9px]"
                  >
                    {nodeId}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
