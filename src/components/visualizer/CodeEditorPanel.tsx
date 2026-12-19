"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import type { TraceStep } from "@/lib/visualizer/types";

const EVENT_STYLES: Record<
  TraceStep["event"],
  { bg: string; gutter: string; badge: string; label: string }
> = {
  call: {
    bg: "bg-indigo-500/12 dark:bg-indigo-500/20",
    gutter: "text-indigo-600 dark:text-indigo-400 font-semibold",
    badge: "bg-indigo-500/20 text-indigo-700 dark:text-indigo-300",
    label: "CALL",
  },
  line: {
    bg: "bg-primary/10 dark:bg-primary/20",
    gutter: "text-primary font-semibold",
    badge: "bg-primary/15 text-primary",
    label: "EXEC",
  },
  loop: {
    bg: "bg-amber-500/12 dark:bg-amber-500/20",
    gutter: "text-amber-600 dark:text-amber-400 font-semibold",
    badge: "bg-amber-500/20 text-amber-700 dark:text-amber-300",
    label: "LOOP",
  },
  branch: {
    bg: "bg-sky-500/12 dark:bg-sky-500/20",
    gutter: "text-sky-600 dark:text-sky-400 font-semibold",
    badge: "bg-sky-500/20 text-sky-700 dark:text-sky-300",
    label: "BRANCH",
  },
  operation: {
    bg: "bg-emerald-500/12 dark:bg-emerald-500/20",
    gutter: "text-emerald-600 dark:text-emerald-400 font-semibold",
    badge: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300",
    label: "OP",
  },
  return: {
    bg: "bg-emerald-500/12 dark:bg-emerald-500/20",
    gutter: "text-emerald-600 dark:text-emerald-400 font-semibold",
    badge: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300",
    label: "RETURN",
  },
  console: {
    bg: "bg-zinc-500/10",
    gutter: "text-foreground font-semibold",
    badge: "bg-secondary text-foreground",
    label: "LOG",
  },
  error: {
    bg: "bg-rose-500/15 dark:bg-rose-500/25",
    gutter: "text-rose-600 dark:text-rose-400 font-semibold",
    badge: "bg-rose-500/20 text-rose-700 dark:text-rose-300",
    label: "ERROR",
  },
};

export function CodeEditorPanel({
  code,
  onChange,
  mode,
  onModeChange,
  activeStep,
  executable,
}: {
  code: string;
  onChange: (value: string) => void;
  mode: "edit" | "trace";
  onModeChange: (mode: "edit" | "trace") => void;
  activeStep: TraceStep | null;
  executable: boolean;
}) {
  const lines = code.split(/\r?\n/);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLDivElement | null>(null);

  // Scroll ONLY inside the code editor container — never call scrollIntoView(),
  // which scrolls ancestor containers including the main browser window.
  useEffect(() => {
    if (mode !== "trace") return;
    const container = scrollContainerRef.current;
    const lineEl = activeLineRef.current;
    if (!container || !lineEl) return;

    const padding = 24;
    const lineTop = lineEl.offsetTop;
    const lineBottom = lineTop + lineEl.offsetHeight;
    const viewTop = container.scrollTop;
    const viewBottom = viewTop + container.clientHeight;

    if (lineTop < viewTop + padding) {
      container.scrollTop = Math.max(0, lineTop - padding);
    } else if (lineBottom > viewBottom - padding) {
      container.scrollTop = Math.max(0, lineBottom - container.clientHeight + padding);
    }
  }, [mode, activeStep?.index, activeStep?.line]);

  const activeStyle = activeStep ? EVENT_STYLES[activeStep.event] : null;
  const badgeText =
    activeStep?.event === "branch" && typeof activeStep.branchTaken === "boolean"
      ? activeStep.branchTaken
        ? "TRUE"
        : "FALSE"
      : activeStep?.event === "operation" && activeStep.operation
        ? activeStep.operation.kind.replace("_", ".").toUpperCase()
        : activeStep?.event === "loop" && activeStep.loopIteration !== null
          ? `ITER #${activeStep.loopIteration}`
          : activeStyle?.label ?? "";

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-2">
        <div className="flex items-center gap-1 rounded-md border border-border bg-card p-0.5">
          <button
            type="button"
            onClick={() => onModeChange("edit")}
            className={cn(
              "rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
              mode === "edit"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => onModeChange("trace")}
            disabled={!activeStep}
            className={cn(
              "rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
              mode === "trace"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Trace Highlight
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          {!executable && (
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-700 dark:text-amber-300 font-medium">
              Saved-only (JS, Python, C run in sandbox)
            </span>
          )}
          <span className="tabular-nums">{lines.length} lines</span>
        </div>
      </div>

      {mode === "edit" ? (
        <div className="relative flex h-[380px] overflow-auto bg-zinc-50 dark:bg-zinc-950 font-mono text-[13px] leading-6">
          <div
            aria-hidden="true"
            className="select-none border-r border-border bg-muted/30 px-3 py-3 text-right text-muted-foreground tabular-nums shrink-0"
          >
            {lines.map((_, i) => (
              <div key={i} className="h-6">
                {i + 1}
              </div>
            ))}
          </div>
          <textarea
            value={code}
            onChange={(e) => onChange(e.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label="Solution source code"
            className="flex-1 resize-none bg-transparent px-3 py-3 font-mono text-[13px] leading-6 text-foreground focus:outline-none whitespace-pre overflow-x-auto min-w-[260px]"
            style={{ minHeight: `${Math.max(lines.length * 24 + 24, 380)}px` }}
          />
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          data-testid="code-trace-scroll-container"
          className="relative h-[380px] overflow-auto bg-zinc-50 dark:bg-zinc-950 py-2 font-mono text-[13px] leading-6"
        >
          {lines.map((lineText, idx) => {
            const lineNum = idx + 1;
            const isActive = activeStep?.line === lineNum;
            return (
              <div
                key={idx}
                ref={isActive ? activeLineRef : undefined}
                onClick={() => onModeChange("edit")}
                title="Click to edit code"
                className={cn(
                  "flex items-start px-3 transition-colors cursor-text",
                  isActive && activeStyle ? activeStyle.bg : "hover:bg-muted/30"
                )}
              >
                <span
                  className={cn(
                    "mr-3 w-7 shrink-0 select-none text-right text-xs leading-6 tabular-nums",
                    isActive && activeStyle
                      ? activeStyle.gutter
                      : "text-muted-foreground"
                  )}
                >
                  {lineNum}
                </span>
                <pre className="flex-1 whitespace-pre overflow-x-auto text-foreground">
                  {lineText || " "}
                </pre>
                {isActive && activeStyle && (
                  <span
                    className={cn(
                      "ml-2 mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-sans text-[10px] font-semibold tracking-wide",
                      activeStyle.badge
                    )}
                  >
                    {badgeText}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
