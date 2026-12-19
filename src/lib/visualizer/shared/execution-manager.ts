"use client";

import { runCInSandbox } from "@/lib/visualizer/c/sandbox";
import { runPythonInSandbox } from "@/lib/visualizer/python/sandbox";
import { runJavaScriptInSandbox } from "@/lib/visualizer/sandbox-runner";
import type { VisualizerLanguage } from "@/lib/models/VisualizerSolution";
import type {
  InputAdapterKind,
  TraceResult,
  VisualizerLimits,
} from "@/lib/visualizer/types";

export const RUNNABLE_LANGUAGES = new Set<VisualizerLanguage>([
  "javascript",
  "python",
  "c",
]);

export function isRunnableLanguage(
  lang: VisualizerLanguage
): lang is "javascript" | "python" | "c" {
  return RUNNABLE_LANGUAGES.has(lang);
}

/**
 * Unified execution dispatcher across JavaScript (opaque-origin iframe + Web Worker),
 * Python (dedicated Pyodide Web Worker with sys.settrace), and C (sandboxed AST + memory-heap VM).
 * Zero user code ever executes on the Next.js server.
 */
export async function executeInVisualizerSandbox(params: {
  language: VisualizerLanguage;
  code: string;
  rawInput: string;
  problemSlug?: string;
  preferredEntry?: string;
  adapters?: InputAdapterKind[];
  limits?: Partial<VisualizerLimits>;
  onStatus?: (message: string) => void;
}): Promise<TraceResult> {
  const { language, code, rawInput, problemSlug, preferredEntry, adapters, limits, onStatus } = params;

  if (language === "javascript") {
    onStatus?.("Tracing JavaScript in isolated sandbox...");
    return runJavaScriptInSandbox(code, rawInput, {
      preferredEntry,
      problemSlug,
      adapters,
      limits,
    });
  }

  if (language === "python") {
    return runPythonInSandbox(code, rawInput, {
      preferredEntry,
      problemSlug,
      adapters,
      limits,
      onStatus,
    });
  }

  if (language === "c") {
    onStatus?.("Parsing and tracing C in sandboxed VM...");
    return runCInSandbox(code, rawInput, {
      preferredEntry,
      problemSlug,
      adapters,
      limits,
    });
  }

  return {
    ok: false,
    steps: [],
    output: null,
    rawOutput: undefined,
    logs: [],
    error: `Execution for "${language}" is not supported yet. Switch to JavaScript, Python, or C to run & trace.`,
    errorType: "unsupported",
    entryFunction: null,
    durationMs: 0,
    truncated: false,
  };
}
