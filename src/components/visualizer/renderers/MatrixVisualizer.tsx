"use client";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { formatSerializedValue } from "@/lib/visualizer/heuristics";
import type {
  SerializedValue,
  StructureSnapshot,
} from "@/lib/visualizer/types";

export function MatrixVisualizer({
  structure,
  value,
}: {
  structure: StructureSnapshot;
  value: Extract<SerializedValue, { kind: "array" }>;
}) {
  const dims = structure.metadata?.dimensions;
  const activeRows = new Set<number>();
  const activeCols = new Set<number>();

  for (const [k, v] of Object.entries(structure.pointers)) {
    if (typeof v !== "number") continue;
    if (/^(r|row|i)$/i.test(k)) activeRows.add(v);
    if (/^(c|col|j)$/i.test(k)) activeCols.add(v);
  }

  return (
    <div className="rounded-xl border-2 border-border bg-muted/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Matrix
          </span>
          <span className="font-mono text-sm font-semibold text-foreground">
            {structure.name}
          </span>
          {dims && (
            <Badge variant="outline" className="text-[10px] tabular-nums">
              {dims.rows} × {dims.cols}
            </Badge>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="border-collapse font-mono text-xs">
          <thead>
            <tr>
              <th className="w-8" />
              {value.items[0]?.kind === "array" &&
                value.items[0].items.map((_, cIdx) => (
                  <th
                    key={cIdx}
                    className={cn(
                      "px-2 pb-1 text-center text-[10px] font-medium tabular-nums",
                      activeCols.has(cIdx)
                        ? "text-primary font-bold"
                        : "text-muted-foreground"
                    )}
                  >
                    {cIdx}
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {value.items.map((row, rIdx) => {
              if (row.kind !== "array") return null;
              return (
                <tr key={rIdx}>
                  <td
                    className={cn(
                      "pr-2 text-right text-[10px] tabular-nums",
                      activeRows.has(rIdx)
                        ? "text-primary font-bold"
                        : "text-muted-foreground"
                    )}
                  >
                    {rIdx}
                  </td>
                  {row.items.map((cell, cIdx) => {
                    const isCursor = activeRows.has(rIdx) && activeCols.has(cIdx);
                    const inCross = activeRows.has(rIdx) || activeCols.has(cIdx);
                    return (
                      <td
                        key={cIdx}
                        className={cn(
                          "h-10 min-w-[44px] border border-border px-2 text-center font-bold transition-colors",
                          isCursor
                            ? "bg-primary/20 text-primary ring-2 ring-inset ring-primary"
                            : inCross
                              ? "bg-primary/5 text-foreground"
                              : "bg-card text-foreground"
                        )}
                      >
                        {formatSerializedValue(cell)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
