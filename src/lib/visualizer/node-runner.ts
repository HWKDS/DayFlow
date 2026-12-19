import vm from "node:vm";
import { instrumentJavaScript } from "@/lib/visualizer/instrumenter";
import {
  countEntryFunctionParams,
  parseVisualizerInput,
} from "@/lib/visualizer/input-parser";
import { TRACE_RUNTIME_FACTORY_SOURCE } from "@/lib/visualizer/runtime-source";
import {
  getProblemSignature,
  resolveParamAdapters,
} from "@/lib/visualizer/core/input-adapters";
import {
  DEFAULT_VISUALIZER_LIMITS,
  type InputAdapterKind,
  type TraceResult,
  type VisualizerLimits,
} from "@/lib/visualizer/types";

/**
 * TEST-ONLY runner for Vitest using Node's isolated `vm` context with timeout.
 * NEVER import this module inside Next.js API routes or server components.
 * The browser executes user code strictly inside `sandbox-runner.ts` (opaque iframe + Web Worker).
 */
export function runJavaScriptInTestVM(
  source: string,
  rawInput: string,
  options?: {
    preferredEntry?: string;
    problemSlug?: string;
    adapters?: InputAdapterKind[];
    limits?: Partial<VisualizerLimits>;
  }
): TraceResult {
  const limits: VisualizerLimits = {
    ...DEFAULT_VISUALIZER_LIMITS,
    ...options?.limits,
  };

  const instrumented = instrumentJavaScript(
    source,
    options?.preferredEntry,
    limits.maxCodeLength
  );
  if (!instrumented.ok) {
    return {
      ok: false,
      steps: [],
      output: null,
      rawOutput: undefined,
      logs: [],
      error: instrumented.error,
      errorType: instrumented.errorType,
      entryFunction: null,
      durationMs: 0,
      truncated: false,
    };
  }

  const paramCount = countEntryFunctionParams(source, instrumented.entryFunction);
  const sig = getProblemSignature(options?.problemSlug);
  const adapters = resolveParamAdapters(paramCount, sig, options?.adapters);
  const parsedInput = parseVisualizerInput(
    rawInput,
    paramCount,
    limits.maxInputLength
  );
  if (!parsedInput.ok) {
    return {
      ok: false,
      steps: [],
      output: null,
      rawOutput: undefined,
      logs: [],
      error: parsedInput.error,
      errorType: "input",
      entryFunction: instrumented.entryFunction,
      durationMs: 0,
      truncated: false,
    };
  }

  const start = Date.now();
  const sandbox = Object.create(null) as Record<string, unknown>;
  sandbox.__limits = limits;
  sandbox.__argsJson = JSON.stringify(parsedInput.args);
  sandbox.__adaptersJson = JSON.stringify(adapters);

  const hasUserListNode = /\b(?:class|function)\s+ListNode\b/.test(source);
  const hasUserTreeNode = /\b(?:class|function)\s+TreeNode\b/.test(source);
  const preamble = [
    hasUserListNode
      ? ""
      : "class ListNode { constructor(val = 0, next = null) { this.val = val; this.next = next; } }",
    hasUserTreeNode
      ? ""
      : "class TreeNode { constructor(val = 0, left = null, right = null) { this.val = val; this.left = left; this.right = right; } }",
  ]
    .filter(Boolean)
    .join("\n");

  const context = vm.createContext(sandbox, {
    codeGeneration: { strings: false, wasm: false },
  });

  const wrappedScript = `
    "use strict";
    ${TRACE_RUNTIME_FACTORY_SOURCE}
    var __df = __createDayflowTracer(__limits);
    var __dfRawArgs = JSON.parse(__argsJson);
    var __dfAdapters = JSON.parse(__adaptersJson);
    var __dfResult;
    try {
      ${preamble}
      ${instrumented.code}
      var __dfCallArgs = __df.buildArgs(__dfRawArgs, __dfAdapters, ListNode, TreeNode);
      var __dfOut = (${instrumented.entryFunction}).apply(undefined, __dfCallArgs);
      __dfResult = __df.finish(__dfOut, null, null);
    } catch (err) {
      var eType = (err && err.__dfType) ? err.__dfType : "runtime";
      var eMsg = (err && err.message) ? err.message : String(err);
      __dfResult = __df.finish(null, eMsg, eType);
    }
    __dfResult;
  `;

  try {
    const raw = vm.runInContext(wrappedScript, context, {
      timeout: limits.timeoutMs,
    }) as Omit<TraceResult, "entryFunction" | "rawOutput">;

    // Copy result across realm boundary cleanly
    const normalized = JSON.parse(JSON.stringify(raw)) as Omit<
      TraceResult,
      "entryFunction" | "rawOutput"
    >;
    return {
      ...normalized,
      entryFunction: instrumented.entryFunction,
      rawOutput: undefined,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isTimeout = /timed out/i.test(message);
    return {
      ok: false,
      steps: [],
      output: null,
      rawOutput: undefined,
      logs: [],
      error: message,
      errorType: isTimeout ? "timeout" : "runtime",
      entryFunction: instrumented.entryFunction,
      durationMs: Math.max(0, Date.now() - start),
      truncated: isTimeout,
    };
  }
}
