"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type {
  ObjectSnapshot,
  StructureSnapshot,
  TraceStep,
} from "@/lib/visualizer/types";

export function GraphVisualizer({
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

  const adjObj = structure.rootIds[0] ? objectMap.get(structure.rootIds[0]) : undefined;
  const isDirected = Boolean(structure.metadata?.isDirected);
  const visitedSet = new Set(structure.metadata?.visitedIds ?? []);
  const activeNode = structure.metadata?.activeNodeId ?? null;
  const frontierIds = structure.metadata?.frontierIds ?? [];
  const frontierKind = structure.metadata?.frontierKind ?? null;

  const { vertices, edges } = useMemo(() => {
    const vList: string[] = [];
    const eList: Array<{ from: string; to: string }> = [];
    if (!adjObj) return { vertices: vList, edges: eList };

    const seenUndirected = new Set<string>();
    const pushEdge = (from: string, to: string) => {
      if (!isDirected) {
        const key = from < to ? `${from}--${to}` : `${to}--${from}`;
        if (seenUndirected.has(key)) return;
        seenUndirected.add(key);
      }
      eList.push({ from, to });
    };

    if (adjObj.type === "object") {
      for (const [k, v] of Object.entries(adjObj.properties)) {
        vList.push(k);
        if (v.kind === "ref") {
          const arr = objectMap.get(v.objectId);
          for (const item of arr?.items ?? []) {
            if (item.kind === "primitive") pushEdge(k, item.value);
          }
        }
      }
    } else if (adjObj.type === "map" && adjObj.entries) {
      for (const entry of adjObj.entries) {
        if (entry.key.kind !== "primitive") continue;
        const k = entry.key.value;
        vList.push(k);
        if (entry.value.kind === "ref") {
          const arr = objectMap.get(entry.value.objectId);
          for (const item of arr?.items ?? []) {
            if (item.kind === "primitive") pushEdge(k, item.value);
          }
        }
      }
    }
    return { vertices: vList, edges: eList };
  }, [adjObj, objectMap, isDirected]);

  const W = 420;
  const H = 260;
  const cx = W / 2;
  const cy = H / 2;
  const radius = Math.min(W, H) * 0.36;

  const posMap = new Map<string, { x: number; y: number }>();
  vertices.forEach((v, i) => {
    const angle = (2 * Math.PI * i) / Math.max(1, vertices.length) - Math.PI / 2;
    posMap.set(v, {
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    });
  });

  return (
    <div className="rounded-xl border-2 border-border bg-muted/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {isDirected ? "Directed Graph" : "Undirected Graph"}
          </span>
          <span className="font-mono text-sm font-semibold text-foreground">
            {structure.name}
          </span>
          <Badge variant="outline" className="text-[10px] tabular-nums">
            {vertices.length} V · {edges.length} E
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {visitedSet.size > 0 && (
            <Badge variant="success" className="font-mono text-[10px]">
              visited: [{Array.from(visitedSet).join(", ")}]
            </Badge>
          )}
          {frontierKind && frontierIds.length > 0 && (
            <Badge variant="info" className="font-mono text-[10px]">
              {frontierKind === "queue" ? "BFS queue" : "DFS stack"}: [
              {frontierIds.join(", ")}]
            </Badge>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border/70 bg-card p-2">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="mx-auto block">
          <defs>
            <marker
              id="graph-arrow"
              viewBox="0 0 10 10"
              refX="18"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" className="fill-muted-foreground" />
            </marker>
          </defs>

          {edges.map((e, idx) => {
            const p1 = posMap.get(e.from);
            const p2 = posMap.get(e.to);
            if (!p1 || !p2) return null;
            return (
              <line
                key={idx}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                strokeWidth={2}
                className="stroke-muted-foreground/60"
                markerEnd={isDirected ? "url(#graph-arrow)" : undefined}
              />
            );
          })}

          {vertices.map((v) => {
            const p = posMap.get(v)!;
            const isActive = activeNode === v;
            const isVisited = visitedSet.has(v);
            const inFrontier = frontierIds.includes(v);

            return (
              <g key={v}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={22}
                  strokeWidth={isActive ? 3 : 2}
                  className={cn(
                    "transition-all duration-300",
                    isActive
                      ? "fill-primary/25 stroke-primary"
                      : isVisited
                        ? "fill-emerald-500/20 stroke-emerald-500"
                        : inFrontier
                          ? "fill-sky-500/15 stroke-sky-500"
                          : "fill-background stroke-border"
                  )}
                />
                <text
                  x={p.x}
                  y={p.y + 4}
                  textAnchor="middle"
                  className="fill-foreground font-mono text-xs font-bold"
                >
                  {v}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
