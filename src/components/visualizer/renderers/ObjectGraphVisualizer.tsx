"use client";

import { Badge } from "@/components/ui/badge";
import { formatSerializedValue } from "@/lib/visualizer/heuristics";
import type {
  SerializedValue,
  StructureSnapshot,
} from "@/lib/visualizer/types";

export function ObjectGraphVisualizer({
  structure,
  value,
}: {
  structure: StructureSnapshot;
  value: Extract<SerializedValue, { kind: "object" }>;
}) {
  return (
    <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {value.typeName || "Object"}
        </span>
        <span className="font-mono text-sm font-semibold text-foreground">
          {structure.name}
        </span>
        {value.objectId && (
          <Badge variant="outline" className="font-mono text-[10px]">
            {value.objectId}
          </Badge>
        )}
      </div>

      {value.entries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card px-3 py-3 font-mono text-xs text-muted-foreground">
          &#123; &#125;
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {value.entries.map((entry) => (
            <div
              key={entry.key}
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-xs"
            >
              <span className="text-muted-foreground truncate">{entry.key}</span>
              <span className="font-semibold text-foreground truncate">
                {formatSerializedValue(entry.value)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
