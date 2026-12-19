"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { formatSerializedValue } from "@/lib/visualizer/heuristics";
import type {
  ObjectSnapshot,
  StructureSnapshot,
  TraceStep,
} from "@/lib/visualizer/types";

interface PositionedNode {
  id: string;
  label: string;
  x: number;
  y: number;
  leftId: string | null;
  rightId: string | null;
}

function getTreeVal(obj: ObjectSnapshot): string {
  const v = obj.properties.val ?? obj.properties.value ?? obj.properties.data ?? obj.properties.key;
  return v ? formatSerializedValue(v) : obj.id;
}

function getChildId(obj: ObjectSnapshot, side: "left" | "right"): string | null {
  const prop = obj.properties[side];
  return prop && prop.kind === "ref" ? prop.objectId : null;
}

export function TreeVisualizer({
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

  const rootId = structure.rootIds[0] ?? null;
  const visitedSet = new Set(structure.metadata?.visitedIds ?? []);
  const activeNodeId = structure.metadata?.activeNodeId ?? null;

  const { nodes, edges, width, height } = useMemo(() => {
    const placed: PositionedNode[] = [];
    const edgeList: Array<{ from: PositionedNode; to: PositionedNode; side: "L" | "R" }> = [];
    if (!rootId || !objectMap.has(rootId)) {
      return { nodes: placed, edges: edgeList, width: 320, height: 120 };
    }

    const seen = new Set<string>();
    let xCursor = 0;
    const X_STEP = 68;
    const Y_STEP = 76;
    const PAD = 38;
    let maxDepth = 0;

    function layout(id: string, depth: number): PositionedNode | null {
      if (seen.has(id) || !objectMap.has(id)) return null;
      seen.add(id);
      if (depth > maxDepth) maxDepth = depth;

      const obj = objectMap.get(id)!;
      const leftId = getChildId(obj, "left");
      const rightId = getChildId(obj, "right");

      const leftNode = leftId ? layout(leftId, depth + 1) : null;
      const myX = PAD + xCursor * X_STEP;
      xCursor++;
      const rightNode = rightId ? layout(rightId, depth + 1) : null;

      const node: PositionedNode = {
        id,
        label: getTreeVal(obj),
        x: myX,
        y: PAD + depth * Y_STEP,
        leftId,
        rightId,
      };
      placed.push(node);
      if (leftNode) edgeList.push({ from: node, to: leftNode, side: "L" });
      if (rightNode) edgeList.push({ from: node, to: rightNode, side: "R" });
      return node;
    }

    layout(rootId, 0);
    return {
      nodes: placed,
      edges: edgeList,
      width: Math.max(320, PAD * 2 + Math.max(1, xCursor - 1) * X_STEP),
      height: Math.max(150, PAD * 2 + maxDepth * Y_STEP + 20),
    };
  }, [rootId, objectMap]);

  const traversalLabels = (structure.metadata?.traversalOrder ?? []).map((id) => {
    const o = objectMap.get(id);
    return o ? getTreeVal(o) : id;
  });

  return (
    <div className="rounded-xl border-2 border-border bg-muted/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Binary Tree
          </span>
          <span className="font-mono text-sm font-semibold text-foreground">
            {structure.name}
          </span>
          <Badge variant="outline" className="text-[10px] tabular-nums">
            {nodes.length} node{nodes.length === 1 ? "" : "s"}
          </Badge>
        </div>
        {traversalLabels.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono">
            <span className="text-muted-foreground">Visited:</span>
            {traversalLabels.map((lbl, idx) => (
              <span
                key={idx}
                className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-300 font-bold"
              >
                {lbl}
              </span>
            ))}
          </div>
        )}
      </div>

      {nodes.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card px-4 py-6 text-center font-mono text-xs text-muted-foreground">
          empty tree (root = null)
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card p-2">
          <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            className="mx-auto block"
          >
            {edges.map((e, idx) => (
              <g key={idx}>
                <line
                  x1={e.from.x}
                  y1={e.from.y}
                  x2={e.to.x}
                  y2={e.to.y}
                  strokeWidth={2}
                  className="stroke-muted-foreground/60"
                />
                <text
                  x={(e.from.x + e.to.x) / 2 + (e.side === "L" ? -8 : 8)}
                  y={(e.from.y + e.to.y) / 2}
                  textAnchor="middle"
                  className="fill-muted-foreground font-mono text-[9px]"
                >
                  {e.side}
                </text>
              </g>
            ))}

            {nodes.map((n) => {
              const isActive = activeNodeId === n.id;
              const isVisited = visitedSet.has(n.id);
              const isRoot = n.id === rootId;

              return (
                <g key={n.id}>
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={21}
                    strokeWidth={isActive ? 3 : 2}
                    className={cn(
                      "transition-all duration-300",
                      isActive
                        ? "fill-primary/20 stroke-primary"
                        : isVisited
                          ? "fill-emerald-500/15 stroke-emerald-500"
                          : "fill-background stroke-border"
                    )}
                  />
                  <text
                    x={n.x}
                    y={n.y + 4}
                    textAnchor="middle"
                    className="fill-foreground font-mono text-xs font-bold"
                  >
                    {n.label}
                  </text>
                  {isRoot && (
                    <text
                      x={n.x}
                      y={n.y - 26}
                      textAnchor="middle"
                      className="fill-indigo-600 dark:fill-indigo-400 font-sans text-[9px] font-bold uppercase"
                    >
                      root
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
