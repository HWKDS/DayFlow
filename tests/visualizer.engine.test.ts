import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { instrumentJavaScript } from "@/lib/visualizer/instrumenter";
import { buildSandboxIframeHtml } from "@/lib/visualizer/sandbox-runner";
import { runJavaScriptInTestVM } from "@/lib/visualizer/node-runner";
import { VISUALIZER_PRESETS } from "@/lib/visualizer/presets";
import {
  detectPointersForArray,
  extractCollections,
  formatSerializedValue,
} from "@/lib/visualizer/heuristics";

describe("Code Visualizer JavaScript Tracing Engine", () => {
  const containsDupCode = VISUALIZER_PRESETS["contains-duplicate"].code;

  it("traces Contains Duplicate with [1, 2, 3, 1] and returns true via early return", () => {
    const res = runJavaScriptInTestVM(containsDupCode, "[1, 2, 3, 1]");
    expect(res.ok).toBe(true);
    expect(res.error).toBeNull();
    expect(res.entryFunction).toBe("containsDuplicate");
    expect(formatSerializedValue(res.output)).toBe("true");

    // Must record real loop iterations, Set growth, conditional branches, and early return
    const loopSteps = res.steps.filter((s) => s.event === "loop");
    expect(loopSteps.length).toBe(4); // i = 0, 1, 2, 3
    expect(loopSteps[0].loopIteration).toBe(1);
    expect(loopSteps[3].loopIteration).toBe(4);

    const branchSteps = res.steps.filter((s) => s.event === "branch");
    expect(branchSteps.some((s) => s.branchTaken === false)).toBe(true);
    expect(branchSteps.some((s) => s.branchTaken === true)).toBe(true);

    // Check real Set contents captured before early return
    const trueBranch = branchSteps.find((s) => s.branchTaken === true)!;
    const { sets } = extractCollections(trueBranch.variables);
    expect(sets).toHaveLength(1);
    expect(sets[0].value.size).toBe(3);
    expect(sets[0].value.items.map((x) => formatSerializedValue(x))).toEqual([
      "1",
      "2",
      "3",
    ]);

    const returnStep = res.steps[res.steps.length - 1];
    expect(returnStep.event).toBe("return");
    expect(formatSerializedValue(returnStep.returnValue)).toBe("true");
  });

  it("records exact before/after Set operations and array accesses for Contains Duplicate [1,2,3,1]", () => {
    const res = runJavaScriptInTestVM(containsDupCode, "[1, 2, 3, 1]");
    expect(res.ok).toBe(true);

    // Every real array read nums[i] is captured in order: 0, 1, 2, 3
    const accessedIndices = res.steps.flatMap((s) =>
      s.arrayAccesses.filter((a) => a.target === "nums").map((a) => a.index)
    );
    expect(accessedIndices).toEqual([0, 1, 2, 3]);

    // Real Set.add operations: 1, 2, 3 (NO second 1 inserted!)
    const addOps = res.steps.filter((s) => s.operation?.kind === "set_add");
    expect(addOps).toHaveLength(3);
    expect(addOps[0].operation!.before).toMatchObject({ kind: "set", size: 0 });
    expect(addOps[0].operation!.after).toMatchObject({ kind: "set", size: 1 });
    expect(addOps[1].operation!.after).toMatchObject({ kind: "set", size: 2 });
    expect(addOps[2].operation!.after).toMatchObject({ kind: "set", size: 3 });

    // Real Set.has operations: false, false, false, true
    const hasOps = res.steps.filter((s) => s.operation?.kind === "set_has");
    expect(hasOps).toHaveLength(4);
    expect(hasOps.map((s) => formatSerializedValue(s.operation!.result))).toEqual([
      "false",
      "false",
      "false",
      "true",
    ]);
    expect(formatSerializedValue(hasOps[3].operation!.key)).toBe("1");
    expect(hasOps[3].operation!.after).toMatchObject({ kind: "set", size: 3 });
  });

  it("records real Map operations (set/has/get) for Two Sum", () => {
    const twoSumCode = VISUALIZER_PRESETS["two-sum"].code;
    const res = runJavaScriptInTestVM(twoSumCode, "[[2, 7, 11, 15], 9]");
    expect(res.ok).toBe(true);
    const mapOps = res.steps.filter((s) =>
      s.operation?.kind?.startsWith("map_")
    );
    expect(mapOps.some((s) => s.operation?.kind === "map_set")).toBe(true);
    expect(mapOps.some((s) => s.operation?.kind === "map_has")).toBe(true);
    expect(mapOps.some((s) => s.operation?.kind === "map_get")).toBe(true);
  });

  it("traces Contains Duplicate with [1, 2, 3, 4] and returns false", () => {
    const res = runJavaScriptInTestVM(containsDupCode, "[1, 2, 3, 4]");
    expect(res.ok).toBe(true);
    expect(formatSerializedValue(res.output)).toBe("false");

    const trueBranches = res.steps.filter(
      (s) => s.event === "branch" && s.branchTaken === true
    );
    expect(trueBranches).toHaveLength(0);

    const finalStep = res.steps[res.steps.length - 1];
    expect(finalStep.event).toBe("return");
    expect(formatSerializedValue(finalStep.returnValue)).toBe("false");
  });

  it("handles empty input [] cleanly", () => {
    const res = runJavaScriptInTestVM(containsDupCode, "[]");
    expect(res.ok).toBe(true);
    expect(formatSerializedValue(res.output)).toBe("false");
    expect(res.steps.filter((s) => s.event === "loop")).toHaveLength(0);
  });

  it("handles single-element array [42] cleanly", () => {
    const res = runJavaScriptInTestVM(containsDupCode, "[42]");
    expect(res.ok).toBe(true);
    expect(formatSerializedValue(res.output)).toBe("false");
    expect(res.steps.filter((s) => s.event === "loop")).toHaveLength(1);
  });

  it("handles multiple duplicate values accurately", () => {
    const res = runJavaScriptInTestVM(containsDupCode, "[7, 7, 8, 9]");
    expect(res.ok).toBe(true);
    expect(formatSerializedValue(res.output)).toBe("true");
    // Early return happens on 2nd iteration
    expect(res.steps.filter((s) => s.event === "loop")).toHaveLength(2);
  });

  it("handles multi-argument functions like Two Sum and records Map entries", () => {
    const twoSumCode = VISUALIZER_PRESETS["two-sum"].code;
    const res = runJavaScriptInTestVM(twoSumCode, "[[2, 7, 11, 15], 9]");
    expect(res.ok).toBe(true);
    expect(formatSerializedValue(res.output)).toBe("[0, 1]");

    const hasMap = res.steps.some((s) => {
      const { maps } = extractCollections(s.variables);
      return maps.some((m) => m.name === "seen" && m.value.size > 0);
    });
    expect(hasMap).toBe(true);
  });

  it("detects two pointers and sliding window from real trace snapshots", () => {
    const code = VISUALIZER_PRESETS["binary-search"].code;
    const res = runJavaScriptInTestVM(code, "[[-1, 0, 3, 5, 9, 12], 9]");
    expect(res.ok).toBe(true);
    expect(formatSerializedValue(res.output)).toBe("4");

    const stepWithPointers = res.steps.find((s) => {
      const { pointers, window: win } = detectPointersForArray(s.variables, 6);
      return pointers.length >= 2 && win !== null;
    });
    expect(stepWithPointers).toBeDefined();
  });

  it("reports invalid syntax clearly without crashing", () => {
    const res = runJavaScriptInTestVM(
      "function broken(nums { return nums;",
      "[1, 2]"
    );
    expect(res.ok).toBe(false);
    expect(res.errorType).toBe("syntax");
    expect(res.error).toBeTruthy();
  });

  it("aborts infinite loops via step limit / timeout protection", () => {
    const infiniteCode = `function spin(n) {
      let i = 0;
      while (true) {
        i++;
      }
      return i;
    }`;
    const res = runJavaScriptInTestVM(infiniteCode, "1", {
      limits: { timeoutMs: 300, maxSteps: 100 },
    });
    expect(res.ok).toBe(false);
    expect(["timeout", "step_limit"]).toContain(res.errorType);
    expect(res.truncated).toBe(true);
  });

  it("blocks dangerous globals, imports, eval, and network APIs", () => {
    const cases = [
      `function bad(x) { return fetch("https://example.com"); }`,
      `function bad(x) { return eval("1 + 1"); }`,
      `function bad(x) { return document.cookie; }`,
      `function bad(x) { return localStorage.getItem("token"); }`,
      `import fs from "fs"; function bad(x) { return x; }`,
    ];

    for (const code of cases) {
      const res = runJavaScriptInTestVM(code, "1");
      expect(res.ok).toBe(false);
      expect(res.errorType).toBe("security");
    }
  });

  it("reports unsupported JS constructs clearly instead of fabricating state", () => {
    const asyncRes = runJavaScriptInTestVM(
      "async function foo(x) { return x; }",
      "1"
    );
    expect(asyncRes.ok).toBe(false);
    expect(asyncRes.errorType).toBe("unsupported");

    const genRes = runJavaScriptInTestVM(
      "function* gen(x) { yield x; }",
      "1"
    );
    expect(genRes.ok).toBe(false);
    expect(genRes.errorType).toBe("unsupported");
  });

  it("validates malformed JSON input cleanly", () => {
    const res = runJavaScriptInTestVM(containsDupCode, "{not valid json");
    expect(res.ok).toBe(false);
    expect(res.errorType).toBe("input");
  });

  it("generates a syntactically valid browser sandbox iframe + worker script and executes Contains Duplicate", () => {
    const html = buildSandboxIframeHtml();
    const scriptMatch = html.match(/<script>([\s\S]*)<\/script>/);
    expect(scriptMatch).not.toBeNull();
    const iframeScript = scriptMatch![1];

    const inst = instrumentJavaScript(containsDupCode, "containsDuplicate");
    expect(inst.ok).toBe(true);
    if (!inst.ok) return;

    let capturedWorkerSrc = "";
    let postedResult: { ok: boolean; output: { value: string } | null; steps: unknown[] } | null = null;
    const iframeCtx: Record<string, unknown> = {
      window: {
        addEventListener: (_type: string, fn: (e: unknown) => void) => {
          iframeCtx._onmsg = fn;
        },
      },
      URL: {
        createObjectURL: (blob: { text: string }) => {
          capturedWorkerSrc = blob.text;
          return "blob:dayflow-test";
        },
        revokeObjectURL: () => {},
      },
      Blob: class {
        text: string;
        constructor(parts: string[]) {
          this.text = parts.join("");
        }
      },
      Worker: class {
        onmessage: ((e: unknown) => void) | null = null;
        onerror: ((e: unknown) => void) | null = null;
        postMessage(d: unknown) {
          const workerCtx: Record<string, unknown> = {
            self: null,
            Object,
            JSON,
            Date,
            Error,
            Math,
            Array,
            Set,
            Map,
            WeakSet,
            Number,
            String,
            Boolean,
            RegExp,
            Function,
            console,
          };
          workerCtx.self = workerCtx;
          workerCtx.postMessage = (msg: { result: typeof postedResult }) => {
            postedResult = msg.result;
          };
          vm.runInNewContext(capturedWorkerSrc, workerCtx, { filename: "worker.js" });
          (workerCtx.onmessage as (e: unknown) => void)({ data: d });
        }
        terminate() {}
      },
      parent: { postMessage: () => {} },
      setTimeout,
      clearTimeout,
      Object,
      JSON,
      Date,
      Error,
    };

    vm.runInNewContext(iframeScript, iframeCtx, { filename: "iframe.js" });
    (iframeCtx._onmsg as (e: unknown) => void)({
      data: {
        type: "run",
        channel: "ch_test",
        code: inst.code,
        entryFunction: inst.entryFunction,
        argsJson: JSON.stringify([[1, 2, 3, 1]]),
        limits: { timeoutMs: 2500, maxSteps: 500, maxCallDepth: 64 },
      },
    });

    expect(postedResult).not.toBeNull();
    expect(postedResult!.ok).toBe(true);
    expect(postedResult!.output?.value).toBe("true");
    expect(postedResult!.steps.length).toBeGreaterThan(5);
  });

  it("never calls document-scrolling APIs (scrollIntoView / window.scrollTo) in visualizer UI components", () => {
    const dir = path.resolve(process.cwd(), "src/components/visualizer");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".tsx"));
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const content = fs.readFileSync(path.join(dir, file), "utf-8");
      // Strip single-line comments so explanatory comments don't trigger false positives
      const codeOnly = content.replace(/\/\/.*$/gm, "");
      expect(codeOnly, `${file} must not call scrollIntoView`).not.toMatch(/\.scrollIntoView\s*\(/);
      expect(codeOnly, `${file} must not call window.scrollTo`).not.toMatch(/window\.scrollTo\s*\(/);
      expect(codeOnly, `${file} must not call window.scroll`).not.toMatch(/window\.scroll\s*\(/);
      expect(codeOnly, `${file} must not call window.scrollBy`).not.toMatch(/window\.scrollBy\s*\(/);
    }

    const editorContent = fs.readFileSync(path.join(dir, "CodeEditorPanel.tsx"), "utf-8");
    expect(editorContent).toContain("container.scrollTop");
    expect(editorContent).toContain("scrollContainerRef");
  });
});
