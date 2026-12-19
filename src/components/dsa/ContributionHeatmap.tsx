"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import type { HeatmapPoint } from "@/services/analytics.service";

const LEVEL_CLASSES = [
  "bg-zinc-200/70 dark:bg-zinc-800/80",
  "bg-emerald-200 dark:bg-emerald-950",
  "bg-emerald-400 dark:bg-emerald-800",
  "bg-emerald-500 dark:bg-emerald-600",
  "bg-emerald-700 dark:bg-emerald-400",
] as const;

export function ContributionHeatmap({
  data,
  label = "Activity",
  weeksToShow = 52,
}: {
  data: HeatmapPoint[];
  label?: string;
  weeksToShow?: number;
}) {
  const { columns, totalActive } = useMemo(() => {
    const slice = data.slice(-weeksToShow * 7);
    const cols: Array<Array<HeatmapPoint | null>> = [];
    let current: Array<HeatmapPoint | null> = [];

    if (slice.length > 0) {
      const [y, m, d] = slice[0].date.split("-").map(Number);
      const firstDow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      for (let i = 0; i < firstDow; i++) current.push(null);
    }

    for (const pt of slice) {
      current.push(pt);
      if (current.length === 7) {
        cols.push(current);
        current = [];
      }
    }
    if (current.length > 0) {
      while (current.length < 7) current.push(null);
      cols.push(current);
    }

    const total = slice.reduce((acc, pt) => acc + pt.count, 0);
    return { columns: cols, totalActive: total };
  }, [data, weeksToShow]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">
          <span className="font-semibold text-foreground tabular-nums">
            {totalActive}
          </span>{" "}
          {label.toLowerCase()} in the last {weeksToShow} weeks
        </span>
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span>Less</span>
          {LEVEL_CLASSES.map((cls, i) => (
            <span key={i} className={cn("h-2.5 w-2.5 rounded-[2px]", cls)} />
          ))}
          <span>More</span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex gap-[3px]">
          {columns.map((col, colIdx) => (
            <div key={colIdx} className="flex flex-col gap-[3px]">
              {col.map((cell, rowIdx) =>
                cell ? (
                  <div
                    key={cell.date}
                    title={`${cell.date}: ${cell.count} completed`}
                    className={cn(
                      "h-3 w-3 rounded-[2.5px] transition-transform hover:scale-125",
                      LEVEL_CLASSES[cell.level]
                    )}
                  />
                ) : (
                  <div key={`pad-${colIdx}-${rowIdx}`} className="h-3 w-3" />
                )
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
