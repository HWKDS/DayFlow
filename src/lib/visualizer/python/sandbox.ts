"use client";

import {
  getProblemSignature,
  resolveParamAdapters,
} from "@/lib/visualizer/core/input-adapters";
import { parseVisualizerInput } from "@/lib/visualizer/input-parser";
import { validateAndInspectPython } from "@/lib/visualizer/python/parser";
import { PYTHON_TRACER_SOURCE } from "@/lib/visualizer/python/tracer-source";
import {
  DEFAULT_VISUALIZER_LIMITS,
  type InputAdapterKind,
  type TraceResult,
  type VisualizerLimits,
} from "@/lib/visualizer/types";

const PYODIDE_INDEX_URL = "https://cdn.jsdelivr.net/pyodide/v0.27.5/full/";

/**
 * Generates a dedicated Web Worker script that loads Pyodide inside an isolated
 * browser worker thread and runs Python with real `sys.settrace`.
 * Infinite loops are hard-terminated with `worker.terminate()`.
 */
export function buildPythonWorkerScript(): string {
  const escapedTracer = JSON.stringify(PYTHON_TRACER_SOURCE);
  return `
"use strict";
var PYODIDE_URL = ${JSON.stringify(PYODIDE_INDEX_URL)};
var TRACER_SRC = ${escapedTracer};
var pyodideInstance = null;

async function ensurePyodide() {
  if (pyodideInstance) return pyodideInstance;
  importScripts(PYODIDE_URL + "pyodide.js");
  pyodideInstance = await self.loadPyodide({ indexURL: PYODIDE_URL });
  await pyodideInstance.runPythonAsync(TRACER_SRC);
  return pyodideInstance;
}

self.onmessage = async function(ev) {
  var d = ev.data;
  try {
    self.postMessage({ type: "status", message: "Loading Python (Pyodide WASM)..." });
    var py = await ensurePyodide();
    self.postMessage({ type: "status", message: "Tracing Python execution..." });
    py.globals.set("__df_u_code", d.code);
    py.globals.set("__df_u_cls", d.entryClass || "");
    py.globals.set("__df_u_fn", d.entryFunction);
    py.globals.set("__df_u_args", d.argsJson);
    py.globals.set("__df_u_adapters", d.adaptersJson);
    py.globals.set("__df_u_limits", d.limitsJson);
    var jsonStr = await py.runPythonAsync(
      "__df_run(__df_u_code, __df_u_cls or None, __df_u_fn, __df_u_args, __df_u_adapters, __df_u_limits)"
    );
    self.postMessage({ type: "done", result: JSON.parse(jsonStr) });
  } catch (err) {
    self.postMessage({
      type: "done",
      result: {
        ok: false,
        steps: [],
        output: null,
        logs: [],
        error: (err && err.message) ? String(err.message) : "Python worker execution failed.",
        errorType: "runtime",
        language: "python",
        durationMs: 0,
        truncated: false
      }
    });
  }
};
`;
}

export async function runPythonInSandbox(
  source: string,
  rawInput: string,
  options?: {
    preferredEntry?: string;
    problemSlug?: string;
    adapters?: InputAdapterKind[];
    limits?: Partial<VisualizerLimits>;
    onStatus?: (message: string) => void;
  }
): Promise<TraceResult> {
  const limits: VisualizerLimits = {
    ...DEFAULT_VISUALIZER_LIMITS,
    ...options?.limits,
  };

  const info = validateAndInspectPython(
    source,
    options?.preferredEntry,
    limits.maxCodeLength
  );
  if (!info.ok) {
    return {
      ok: false,
      steps: [],
      output: null,
      rawOutput: undefined,
      logs: [],
      error: info.error,
      errorType: info.errorType,
      entryFunction: null,
      language: "python",
      durationMs: 0,
      truncated: false,
    };
  }

  const sig = getProblemSignature(options?.problemSlug);
  const adapters = resolveParamAdapters(info.paramCount, sig, options?.adapters);
  const parsedInput = parseVisualizerInput(
    rawInput,
    info.paramCount,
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
      entryFunction: info.className
        ? `${info.className}.${info.functionName}`
        : info.functionName,
      language: "python",
      durationMs: 0,
      truncated: false,
    };
  }

  const workerSrc = buildPythonWorkerScript();
  const blobUrl = URL.createObjectURL(
    new Blob([workerSrc], { type: "text/javascript" })
  );

  return new Promise<TraceResult>((resolve) => {
    const worker = new Worker(blobUrl);
    let settled = false;

    const finish = (partial: Omit<TraceResult, "rawOutput">) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        worker.terminate();
      } catch {
        // Ignore termination race
      }
      URL.revokeObjectURL(blobUrl);
      resolve({ ...partial, rawOutput: undefined, language: "python" });
    };

    // Allow time for initial Pyodide WASM cold-load from CDN while still enforcing hard termination
    const timer = setTimeout(() => {
      finish({
        ok: false,
        steps: [],
        output: null,
        logs: [],
        error: "Python execution timed out (worker terminated).",
        errorType: "timeout",
        entryFunction: info.functionName,
        language: "python",
        durationMs: 25000,
        truncated: true,
      });
    }, 25000);

    worker.onmessage = (e: MessageEvent) => {
      if (e.data?.type === "status" && typeof e.data.message === "string") {
        options?.onStatus?.(e.data.message);
        return;
      }
      if (e.data?.type === "done" && e.data.result) {
        finish(e.data.result);
      }
    };

    worker.onerror = (e: ErrorEvent) => {
      finish({
        ok: false,
        steps: [],
        output: null,
        logs: [],
        error:
          e.message ||
          "Could not load Pyodide Python worker. Check your internet connection for the CDN runtime.",
        errorType: "runtime",
        entryFunction: info.functionName,
        language: "python",
        durationMs: 0,
        truncated: false,
      });
    };

    worker.postMessage({
      code: source,
      entryClass: info.className,
      entryFunction: info.functionName,
      argsJson: JSON.stringify(parsedInput.args),
      adaptersJson: JSON.stringify(adapters),
      limitsJson: JSON.stringify(limits),
    });
  });
}
