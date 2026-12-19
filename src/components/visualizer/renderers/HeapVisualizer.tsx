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

export function HeapVisualizer({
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

  const arrObj = structure.rootIds[0] ? objectMap.get(structure.rootIds[0]) : undefined;
  const items = arrObj?.items ?? [];

  const W = 420;
  const levels = Math.max(1, Math.ceil(Math.log2(items.length + 1)));
  const H = Math.max(110, levels * 68 + 20);

  const positions = items.map((_, i) => {
    const level = Math.floor(Math.log2(i + 1));
    const idxInLevel = i - (Math.pow(2, level) - 1);
    const totalInLevel = Math.pow(2, level);
    const x = ((idxInLevel + 0.5) / totalInLevel) * W;
    const y = 32 + level * 66;
    return { x, y };
  });

  return (
    <div className="rounded-xl border-2 border-border bg-muted/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Binary Heap
          </span>
          <span className="font-mono text-sm font-semibold text-foreground">
            {structure.name}
          </span>
          <Badge variant="outline" className="text-[10px] tabular-nums">
            size: {items.length}
          </Badge>
          {structure.metadata?.className && (
            <Badge variant="secondary" className="text-[10px] font-mono">
              {structure.metadata.className}
            </Badge>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card px-4 py-6 text-center font-mono text-xs text-muted-foreground">
          empty heap
        </div>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-lg border border-border/70 bg-card p-2">
            <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="mx-auto block">
              {items.map((_, i) => {
                if (i === 0) return null;
                const parent = Math.floor((i - 1) / 2);
                const pPos = positions[parent];
                const cPos = positions[i];
                return (
                  <line
                    key={`edge-${i}`}
                    x1={pPos.x}
                    y1={pPos.y}
                    x2={cPos.x}
                    y2={cPos.y}
                    strokeWidth={1.8}
                    className="stroke-muted-foreground/60"
                  />
                );
              })}

              {items.map((item, i) => {
                const pos = positions[i];
                const isRoot = i === 0;
                return (
                  <g key={i}>
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={19}
                      strokeWidth={isRoot ? 2.5 : 1.8}
                      className={cn(
                        isRoot
                          ? "fill-primary/20 stroke-primary"
                          : "fill-background stroke-border"
                      )}
                    />
                    <text
                      x={pos.x}
                      y={pos.y + 4}
                      textAnchor="middle"
                      className="fill-foreground font-mono text-xs font-bold"
                    >
                      {formatSerializedValue(item)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Backing Array Representation */}
          <div className="flex flex-wrap items-center gap-1.5">
            {items.map((item, i) => (
              <div
                key={i}
                className="flex flex-col items-center rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-xs"
              >
                <span className="font-bold">{formatSerializedValue(item)}</span>
                <span className="text-[9px] text-muted-foreground tabular-nums">
                  [{i}]
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
