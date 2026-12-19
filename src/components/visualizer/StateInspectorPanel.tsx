"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  GitBranch,
  Layers,
  Loader2,
  RefreshCw,
  Repeat,
  Sparkles,
  Terminal,
  Variable,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  formatSerializedValue,
  getChangedVariableKeys,
} from "@/lib/visualizer/heuristics";
import type { TraceResult, TraceStep } from "@/lib/visualizer/types";
import type { VisualizerExplainResponse } from "@/services/visualizer-ai.service";

export function StateInspectorPanel({
  problemTitle,
  language,
  code,
  trace,
  activeStep,
  previousStep,
  nextStep,
  cacheKeyPrefix,
}: {
  problemTitle: string;
  language: string;
  code: string;
  trace: TraceResult | null;
  activeStep: TraceStep | null;
  previousStep: TraceStep | null;
  nextStep: TraceStep | null;
  cacheKeyPrefix: string;
}) {
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<{
    message: string;
    retryable: boolean;
  } | null>(null);
  const [cache, setCache] = useState<Record<string, VisualizerExplainResponse>>({});
  const inFlightRef = useRef<AbortController | null>(null);

  const currentCacheKey = activeStep
    ? `${cacheKeyPrefix}|step:${activeStep.index}`
    : "";
  const aiResult = currentCacheKey ? cache[currentCacheKey] ?? null : null;

  // Clear error state when navigating to a different step
  useEffect(() => {
    setAiError(null);
  }, [currentCacheKey]);

  // Cancel any in-flight request only on unmount
  useEffect(() => {
    return () => {
      inFlightRef.current?.abort();
    };
  }, []);

  async function requestExplanation(forceRefresh = false) {
    if (!activeStep || !trace || aiLoading) return;
    if (!forceRefresh && cache[currentCacheKey]) return;

    inFlightRef.current?.abort();
    const controller = new AbortController();
    inFlightRef.current = controller;

    setAiLoading(true);
    setAiError(null);

    try {
      const codeLines = code.split(/\r?\n/);
      const nextSummary = nextStep
        ? `Line ${nextStep.line}: ${nextStep.operation?.summary || nextStep.description}`
        : activeStep.index >= trace.steps.length - 1
          ? "Execution finished."
          : null;

      const res = await fetch("/api/visualizer/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          problemTitle,
          language,
          code,
          stepIndex: activeStep.index,
          totalSteps: trace.steps.length,
          line: activeStep.line,
          event: activeStep.event,
          lineCode: codeLines[activeStep.line - 1] || "",
          description: activeStep.description,
          loopIteration: activeStep.loopIteration,
          operationSummary: activeStep.operation?.summary ?? null,
          nextStepSummary: nextSummary,
          variables: activeStep.variables,
          previousVariables: previousStep?.variables,
          branchTaken: activeStep.branchTaken,
          returnValue: activeStep.returnValue,
          callStack: activeStep.callStack,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.ok) {
        const isTimeout = res.status === 504;
        setAiError({
          message:
            json.error ||
            (isTimeout
              ? "Explanation timed out. Click Retry to try again."
              : "Could not fetch explanation."),
          retryable: true,
        });
        return;
      }

      setCache((prev) => ({
        ...prev,
        [currentCacheKey]: json.data as VisualizerExplainResponse,
      }));
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        // Silent cancel when unmounting or superseded
        return;
      }
      setAiError({
        message: "Network error while requesting explanation. Playback is unaffected.",
        retryable: true,
      });
    } finally {
      if (inFlightRef.current === controller) {
        inFlightRef.current = null;
      }
      setAiLoading(false);
    }
  }

  if (!trace || !activeStep) {
    return (
      <Card className="h-full">
        <CardContent className="flex h-full min-h-[220px] flex-col items-center justify-center p-6 text-center">
          <Variable className="mb-2 h-5 w-5 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">
            Step metadata, call stack, console logs, and optional NVIDIA NIM
            explanations appear here after you run a trace.
          </p>
        </CardContent>
      </Card>
    );
  }

  const changed = getChangedVariableKeys(activeStep, previousStep);
  const variableEntries = Object.entries(activeStep.variables);

  return (
    <div className="space-y-3">
      {/* Step Summary & Metadata */}
      <Card>
        <CardContent className="p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="info" className="tabular-nums">
                Line {activeStep.line}
              </Badge>
              <Badge variant="secondary" className="uppercase">
                {activeStep.event}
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
            </div>
            <span className="text-[11px] text-muted-foreground font-mono">
              {activeStep.functionName}()
            </span>
          </div>
          <p className="text-xs text-foreground">{activeStep.description}</p>
          {activeStep.returnValue !== null && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>Returned:</span>
              <code className="font-mono font-semibold">
                {formatSerializedValue(activeStep.returnValue)}
              </code>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Optional AI Explanation (NVIDIA NIM, Cached, Retry-Safe) */}
      <Card>
        <CardHeader className="pb-2 pt-3.5 px-4 flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-xs flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            Step Explanation
            <Badge variant="outline" className="text-[10px] font-normal">
              NVIDIA NIM · Cached
            </Badge>
          </CardTitle>
          <div className="flex items-center gap-1.5">
            {aiResult && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => requestExplanation(true)}
                disabled={aiLoading}
                title="Re-fetch explanation"
              >
                <RefreshCw className="h-3 w-3" />
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => requestExplanation(false)}
              disabled={aiLoading}
            >
              {aiLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Explaining…
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  {aiResult ? "Cached" : "Explain Step"}
                </>
              )}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="px-4 pb-3.5 space-y-2.5">
          {aiError && (
            <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{aiError.message}</span>
              </div>
              {aiError.retryable && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-6 px-2 text-[11px] shrink-0"
                  onClick={() => requestExplanation(true)}
                >
                  Retry
                </Button>
              )}
            </div>
          )}

          {aiResult ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>
                  {aiResult.configured
                    ? `NVIDIA NIM · ${aiResult.model}`
                    : "Offline trace-grounded fallback"}
                </span>
                <span className="tabular-nums">{aiResult.latencyMs}ms</span>
              </div>

              <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-border bg-muted/25 p-3 text-xs">
                <div>
                  <span className="font-semibold text-foreground">
                    1. What happened:{" "}
                  </span>
                  <span className="text-muted-foreground">
                    {aiResult.sections.whatHappened}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-foreground">
                    2. Why:{" "}
                  </span>
                  <span className="text-muted-foreground">
                    {aiResult.sections.why}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-foreground">
                    3. Changed:{" "}
                  </span>
                  <span className="text-muted-foreground">
                    {aiResult.sections.changed}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-foreground">
                    4. Next:{" "}
                  </span>
                  <span className="text-muted-foreground">
                    {aiResult.sections.next}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            !aiError && (
              <p className="text-[11px] text-muted-foreground">
                Click <span className="font-medium text-foreground">Explain Step</span>{" "}
                for a trace-grounded breakdown of what just happened, why, what
                changed, and what happens next.
              </p>
            )
          )}
        </CardContent>
      </Card>

      {/* Variable Inspector Table */}
      <Card>
        <CardHeader className="pb-2 pt-3.5 px-4">
          <CardTitle className="text-xs flex items-center gap-1.5">
            <Variable className="h-3.5 w-3.5 text-primary" />
            Variable Inspector
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-3.5">
          {variableEntries.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No local variables initialized yet.
            </p>
          ) : (
            <div className="max-h-[200px] overflow-y-auto divide-y divide-border rounded-lg border border-border">
              {variableEntries.map(([key, val]) => {
                const isChanged = changed.has(key);
                return (
                  <div
                    key={key}
                    className={cn(
                      "flex items-start justify-between gap-3 px-3 py-1.5 text-xs font-mono",
                      isChanged && "bg-primary/8 dark:bg-primary/15"
                    )}
                  >
                    <span className="flex items-center gap-1.5 font-medium text-foreground shrink-0">
                      {key}
                      {isChanged && (
                        <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                      )}
                    </span>
                    <span className="text-right text-muted-foreground break-all">
                      {formatSerializedValue(val)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Call Stack & Console */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2 pt-3.5 px-4">
            <CardTitle className="text-xs flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-primary" />
              Call Stack
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-3.5 space-y-1">
            {activeStep.callStack.length === 0 ? (
              <p className="text-xs text-muted-foreground">Empty</p>
            ) : (
              [...activeStep.callStack].reverse().map((frame, i) => (
                <div
                  key={`${frame}-${i}`}
                  className={cn(
                    "rounded-md border px-2.5 py-1 font-mono text-xs",
                    i === 0
                      ? "border-primary/40 bg-accent/60 text-accent-foreground font-medium"
                      : "border-border text-muted-foreground"
                  )}
                >
                  {frame}()
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2 pt-3.5 px-4">
            <CardTitle className="text-xs flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5 text-primary" />
              Console Output
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-3.5">
            {activeStep.logs.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No console.log output.
              </p>
            ) : (
              <div className="max-h-24 overflow-y-auto space-y-1 font-mono text-xs">
                {activeStep.logs.map((msg, i) => (
                  <div key={i} className="text-foreground">
                    &gt; {msg}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
