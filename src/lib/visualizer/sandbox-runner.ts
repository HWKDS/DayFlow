"use client";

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
 * Executes user JavaScript inside a genuinely isolated browser sandbox:
 *
 * 1. An invisible `<iframe sandbox="allow-scripts">` (NO allow-same-origin -> opaque `null` origin).
 *    Code inside cannot access parent DOM, cookies, localStorage, sessionStorage, IndexedDB,
 *    or application credentials.
 * 2. Inside that iframe, a dedicated Blob Web Worker runs the instrumented code so
 *    infinite loops can be hard-terminated with `worker.terminate()` without freezing the UI.
 * 3. Inside the Worker, network & timer globals (`fetch`, `XMLHttpRequest`, `WebSocket`,
 *    `EventSource`, `importScripts`, `navigator.sendBeacon`) are disabled before user code runs.
 * 4. Strict CSP meta tag inside the iframe blocks all network connections (`connect-src 'none'`).
 */
export function buildSandboxIframeHtml(): string {
  const escapedRuntime = JSON.stringify(TRACE_RUNTIME_FACTORY_SOURCE);
  return `<!DOCTYPE html>
<html>
<head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; connect-src 'none'; img-src 'none'; style-src 'none'; frame-src 'none';">
</head>
<body>
<script>
(function() {
  var RUNTIME_SRC = ${escapedRuntime};

  window.addEventListener("message", function(ev) {
    var data = ev.data;
    if (!data || data.type !== "run" || !data.channel) return;
    var channel = data.channel;
    var code = data.code;
    var rawCode = data.rawCode || "";
    var entryFunction = data.entryFunction;
    var argsJson = data.argsJson;
    var adaptersJson = data.adaptersJson || "[]";
    var limits = data.limits;

    var workerSrc = [
      '"use strict";',
      // Disable network and dynamic worker APIs before user code executes
      'var __blocked = function() { throw new Error("Network and external access are disabled in the Code Visualizer sandbox."); };',
      'try { Object.defineProperty(self, "fetch", { value: __blocked, writable: false, configurable: false }); } catch(_e) {}',
      'try { Object.defineProperty(self, "XMLHttpRequest", { value: __blocked, writable: false, configurable: false }); } catch(_e) {}',
      'try { Object.defineProperty(self, "WebSocket", { value: __blocked, writable: false, configurable: false }); } catch(_e) {}',
      'try { Object.defineProperty(self, "EventSource", { value: __blocked, writable: false, configurable: false }); } catch(_e) {}',
      'try { Object.defineProperty(self, "importScripts", { value: __blocked, writable: false, configurable: false }); } catch(_e) {}',
      'try { if (self.navigator && self.navigator.sendBeacon) Object.defineProperty(self.navigator, "sendBeacon", { value: __blocked, writable: false, configurable: false }); } catch(_e) {}',
      'var __post = self.postMessage.bind(self);',
      RUNTIME_SRC,
      'self.onmessage = function(e) {',
      '  var d = e.data;',
      '  var __df = __createDayflowTracer(d.limits);',
      '  var __dfRawArgs = JSON.parse(d.argsJson);',
      '  var __dfAdapters = JSON.parse(d.adaptersJson || "[]");',
      '  try {',
      '    var preamble = "";',
      '    if (!/\\b(?:class|function)\\s+ListNode\\b/.test(d.rawCode || "")) { preamble += "class ListNode { constructor(val = 0, next = null) { this.val = val; this.next = next; } };"; }',
      '    if (!/\\b(?:class|function)\\s+TreeNode\\b/.test(d.rawCode || "")) { preamble += "class TreeNode { constructor(val = 0, left = null, right = null) { this.val = val; this.left = left; this.right = right; } };"; }',
      '    var runner = new Function("__df", "__dfRawArgs", "__dfAdapters", preamble + String.fromCharCode(10) + d.code + String.fromCharCode(10) + ";var __dfCallArgs = __df.buildArgs(__dfRawArgs, __dfAdapters, ListNode, TreeNode);return (" + d.entryFunction + ").apply(undefined, __dfCallArgs);");',
      '    var out = runner(__df, __dfRawArgs, __dfAdapters);',
      '    __post({ ok: true, result: __df.finish(out, null, null) });',
      '  } catch (err) {',
      '    var eType = (err && err.__dfType) ? err.__dfType : "runtime";',
      '    var eMsg = (err && err.message) ? err.message : String(err);',
      '    __post({ ok: false, result: __df.finish(null, eMsg, eType) });',
      '  }',
      '};'
    ].join(String.fromCharCode(10));

    var blobUrl = URL.createObjectURL(new Blob([workerSrc], { type: "text/javascript" }));
    var worker;
    var settled = false;

    function finish(payload) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (worker) {
        try { worker.terminate(); } catch(_e) {}
      }
      URL.revokeObjectURL(blobUrl);
      parent.postMessage({ channel: channel, payload: payload }, "*");
    }

    var timer = setTimeout(function() {
      finish({
        ok: false,
        steps: [],
        output: null,
        logs: [],
        error: "Execution timed out after " + limits.timeoutMs + "ms (worker forcefully terminated).",
        errorType: "timeout",
        durationMs: limits.timeoutMs,
        truncated: true
      });
    }, limits.timeoutMs + 150);

    try {
      worker = new Worker(blobUrl);
      worker.onmessage = function(we) {
        finish(we.data && we.data.result ? we.data.result : {
          ok: false, steps: [], output: null, logs: [],
          error: "Sandbox worker returned empty result.", errorType: "runtime", durationMs: 0, truncated: false
        });
      };
      worker.onerror = function(we) {
        finish({
          ok: false, steps: [], output: null, logs: [],
          error: we.message || "Sandbox worker runtime error.", errorType: "runtime", durationMs: 0, truncated: false
        });
      };
      worker.postMessage({ code: code, rawCode: rawCode, entryFunction: entryFunction, argsJson: argsJson, adaptersJson: adaptersJson, limits: limits });
    } catch (err) {
      finish({
        ok: false, steps: [], output: null, logs: [],
        error: err && err.message ? err.message : "Could not start sandbox worker.", errorType: "runtime", durationMs: 0, truncated: false
      });
    }
  });
})();
</script>
</body>
</html>`;
}

export async function runJavaScriptInSandbox(
  source: string,
  rawInput: string,
  options?: {
    preferredEntry?: string;
    problemSlug?: string;
    adapters?: InputAdapterKind[];
    limits?: Partial<VisualizerLimits>;
  }
): Promise<TraceResult> {
  const limits: VisualizerLimits = {
    ...DEFAULT_VISUALIZER_LIMITS,
    ...options?.limits,
  };

  // 1. Validate & instrument AST strictly (no execution happens here)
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

  // 2. Parse input JSON safely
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

  // 3. Run inside opaque-origin sandboxed iframe + Web Worker
  const runId = `df_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const argsJson = JSON.stringify(parsedInput.args);

  return new Promise<TraceResult>((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("sandbox", "allow-scripts");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.pointerEvents = "none";
    iframe.style.opacity = "0";

    let done = false;

    const cleanup = () => {
      window.removeEventListener("message", onMessage);
      clearTimeout(outerTimer);
      iframe.remove();
    };

    const finish = (partial: Omit<TraceResult, "entryFunction" | "rawOutput">) => {
      if (done) return;
      done = true;
      cleanup();
      resolve({
        ...partial,
        rawOutput: undefined,
        entryFunction: instrumented.entryFunction,
      });
    };

    const outerTimer = setTimeout(() => {
      finish({
        ok: false,
        steps: [],
        output: null,
        logs: [],
        error: `Execution timed out after ${limits.timeoutMs}ms.`,
        errorType: "timeout",
        durationMs: limits.timeoutMs,
        truncated: true,
      });
    }, limits.timeoutMs + 800);

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const data = event.data as { channel?: string; payload?: Omit<TraceResult, "entryFunction" | "rawOutput"> };
      if (!data || data.channel !== runId || !data.payload) return;
      finish(data.payload);
    };

    window.addEventListener("message", onMessage);

    iframe.onload = () => {
      try {
        iframe.contentWindow?.postMessage(
          {
            type: "run",
            channel: runId,
            code: instrumented.code,
            rawCode: source,
            entryFunction: instrumented.entryFunction,
            argsJson,
            adaptersJson: JSON.stringify(adapters),
            limits,
          },
          "*"
        );
      } catch (err) {
        finish({
          ok: false,
          steps: [],
          output: null,
          logs: [],
          error: err instanceof Error ? err.message : "Failed to dispatch to sandbox.",
          errorType: "runtime",
          durationMs: 0,
          truncated: false,
        });
      }
    };

    iframe.srcdoc = buildSandboxIframeHtml();
    document.body.appendChild(iframe);
  });
}
