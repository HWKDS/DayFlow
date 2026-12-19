import { describe, expect, it } from "vitest";
import vm from "node:vm";
import { runCProgram } from "@/lib/visualizer/c/interpreter";
import { formatSerializedValue } from "@/lib/visualizer/heuristics";
import { runJavaScriptInTestVM } from "@/lib/visualizer/node-runner";
import { validateAndInspectPython } from "@/lib/visualizer/python/parser";
import { buildPythonWorkerScript } from "@/lib/visualizer/python/sandbox";
import { getTemplateForProblemLanguage } from "@/lib/visualizer/shared/language-presets";
import { detectStructures } from "@/lib/visualizer/structure-detector";
import type { ObjectSnapshot, SerializedValue } from "@/lib/visualizer/types";

function walkListValuesFromOutput(
  output: SerializedValue | null,
  objects: ObjectSnapshot[]
): number[] {
  if (!output) return [];
  if (output.kind === "primitive" && output.type === "null") return [];
  const headId =
    output.kind === "object"
      ? output.objectId
      : output.kind === "ref"
        ? output.objectId
        : undefined;
  if (!headId) return [];
  const map = new Map(objects.map((o) => [o.id, o]));
  const vals: number[] = [];
  const seen = new Set<string>();
  let curr: string | null = headId;
  while (curr && map.has(curr) && !seen.has(curr)) {
    seen.add(curr);
    const node: ObjectSnapshot = map.get(curr)!;
    const v: SerializedValue | undefined = node.properties.val;
    if (v?.kind === "primitive") vals.push(Number(v.value));
    const n: SerializedValue | undefined = node.properties.next;
    curr = n && n.kind === "ref" ? n.objectId : null;
  }
  return vals;
}

describe("Multi-Language LeetCode Visualizer — JavaScript (LeetCode Signatures + Native Inputs)", () => {
  it("runs verbatim LeetCode `var reverseList = function(head)` with [1,2,3,4,5], [1,2], [9], []", () => {
    const code = getTemplateForProblemLanguage("reverse-linked-list", "javascript").code;

    const r1 = runJavaScriptInTestVM(code, "[1,2,3,4,5]", { problemSlug: "reverse-linked-list" });
    expect(r1.ok).toBe(true);
    expect(walkListValuesFromOutput(r1.output, r1.steps[r1.steps.length - 1].objects)).toEqual([5, 4, 3, 2, 1]);
    expect(r1.steps.some((s) => s.mutations.some((m) => m.kind === "prop_write" && m.property === "next"))).toBe(true);
    expect(detectStructures(r1.steps, r1.steps[r1.steps.length - 1]).some((s) => s.type === "linked-list")).toBe(true);

    const r2 = runJavaScriptInTestVM(code, "[1,2]", { problemSlug: "reverse-linked-list" });
    expect(r2.ok).toBe(true);
    expect(walkListValuesFromOutput(r2.output, r2.steps[r2.steps.length - 1].objects)).toEqual([2, 1]);

    const r3 = runJavaScriptInTestVM(code, "[9]", { problemSlug: "reverse-linked-list" });
    expect(r3.ok).toBe(true);
    expect(walkListValuesFromOutput(r3.output, r3.steps[r3.steps.length - 1].objects)).toEqual([9]);

    const r4 = runJavaScriptInTestVM(code, "[]", { problemSlug: "reverse-linked-list" });
    expect(r4.ok).toBe(true);
    expect(formatSerializedValue(r4.output)).toBe("null");
  });

  it("runs LeetCode JS mergeTwoLists, maxDepth, and numIslands with native adapters", () => {
    const mergeCode = getTemplateForProblemLanguage("merge-two-sorted-lists", "javascript").code;
    const mRes = runJavaScriptInTestVM(mergeCode, "[[1,2,4],[1,3,4]]", { problemSlug: "merge-two-sorted-lists" });
    expect(mRes.ok).toBe(true);
    expect(walkListValuesFromOutput(mRes.output, mRes.steps[mRes.steps.length - 1].objects)).toEqual([1, 1, 2, 3, 4, 4]);

    const depthCode = getTemplateForProblemLanguage("maximum-depth-of-binary-tree", "javascript").code;
    const dRes = runJavaScriptInTestVM(depthCode, "[3,9,20,null,null,15,7]", { problemSlug: "maximum-depth-of-binary-tree" });
    expect(dRes.ok).toBe(true);
    expect(formatSerializedValue(dRes.output)).toBe("3");

    const islCode = getTemplateForProblemLanguage("number-of-islands", "javascript").code;
    const iRes = runJavaScriptInTestVM(
      islCode,
      '[["1","1","0","0","0"],["1","1","0","0","0"],["0","0","1","0","0"],["0","0","0","1","1"]]',
      { problemSlug: "number-of-islands" }
    );
    expect(iRes.ok).toBe(true);
    expect(formatSerializedValue(iRes.output)).toBe("3");
  });
});

describe("Multi-Language LeetCode Visualizer — C (Sandboxed AST + Memory-Heap VM)", () => {
  it("executes Reverse Linked List in C with [1,2,3,4,5], [1,2], [9], [] and records real pointer rewires", () => {
    const code = getTemplateForProblemLanguage("reverse-linked-list", "c").code;

    const r1 = runCProgram(code, "[1,2,3,4,5]", { problemSlug: "reverse-linked-list" });
    expect(r1.ok).toBe(true);
    expect(r1.language).toBe("c");
    expect(walkListValuesFromOutput(r1.output, r1.steps[r1.steps.length - 1].objects)).toEqual([5, 4, 3, 2, 1]);
    expect(r1.steps.filter((s) => s.mutations.some((m) => m.kind === "prop_write" && m.property === "next")).length).toBe(5);
    expect(detectStructures(r1.steps, r1.steps[r1.steps.length - 1]).some((s) => s.type === "linked-list")).toBe(true);

    const r2 = runCProgram(code, "[1,2]", { problemSlug: "reverse-linked-list" });
    expect(r2.ok).toBe(true);
    expect(walkListValuesFromOutput(r2.output, r2.steps[r2.steps.length - 1].objects)).toEqual([2, 1]);

    const r3 = runCProgram(code, "[9]", { problemSlug: "reverse-linked-list" });
    expect(r3.ok).toBe(true);
    expect(walkListValuesFromOutput(r3.output, r3.steps[r3.steps.length - 1].objects)).toEqual([9]);

    const r4 = runCProgram(code, "[]", { problemSlug: "reverse-linked-list" });
    expect(r4.ok).toBe(true);
    expect(formatSerializedValue(r4.output)).toBe("null");
  });

  it("executes Two Sum, Valid Parentheses, Binary Search, Max Depth, Merge Lists, and Number of Islands in C", () => {
    const twoSum = runCProgram(
      getTemplateForProblemLanguage("two-sum", "c").code,
      "[[2,7,11,15], 9]",
      { problemSlug: "two-sum" }
    );
    expect(twoSum.ok).toBe(true);
    expect(formatSerializedValue(twoSum.output)).toBe("[0, 1]");

    const validP = getTemplateForProblemLanguage("valid-parentheses", "c").code;
    expect(formatSerializedValue(runCProgram(validP, '"({[]})"', { problemSlug: "valid-parentheses" }).output)).toBe("true");
    expect(formatSerializedValue(runCProgram(validP, '"(]"', { problemSlug: "valid-parentheses" }).output)).toBe("false");
    expect(formatSerializedValue(runCProgram(validP, '""', { problemSlug: "valid-parentheses" }).output)).toBe("true");

    const bSearch = getTemplateForProblemLanguage("binary-search", "c").code;
    expect(formatSerializedValue(runCProgram(bSearch, "[[-1,0,3,5,9,12], 9]", { problemSlug: "binary-search" }).output)).toBe("4");
    expect(formatSerializedValue(runCProgram(bSearch, "[[-1,0,3,5,9,12], 2]", { problemSlug: "binary-search" }).output)).toBe("-1");

    const maxD = getTemplateForProblemLanguage("maximum-depth-of-binary-tree", "c").code;
    expect(formatSerializedValue(runCProgram(maxD, "[3,9,20,null,null,15,7]", { problemSlug: "maximum-depth-of-binary-tree" }).output)).toBe("3");
    expect(formatSerializedValue(runCProgram(maxD, "[]", { problemSlug: "maximum-depth-of-binary-tree" }).output)).toBe("0");

    const merge = runCProgram(
      getTemplateForProblemLanguage("merge-two-sorted-lists", "c").code,
      "[[1,2,4],[1,3,4]]",
      { problemSlug: "merge-two-sorted-lists" }
    );
    expect(merge.ok).toBe(true);
    expect(walkListValuesFromOutput(merge.output, merge.steps[merge.steps.length - 1].objects)).toEqual([1, 1, 2, 3, 4, 4]);

    const islands = runCProgram(
      getTemplateForProblemLanguage("number-of-islands", "c").code,
      '[["1","1","0","0","0"],["1","1","0","0","0"],["0","0","1","0","0"],["0","0","0","1","1"]]',
      { problemSlug: "number-of-islands", preferredEntry: "numIslands" }
    );
    expect(islands.ok).toBe(true);
    expect(formatSerializedValue(islands.output)).toBe("3");
  });

  it("enforces C memory safety, security blocks, unsupported syntax reporting, and loop limits", () => {
    const nullDeref = runCProgram(
      `int boom(struct ListNode* head) { return head->val; }`,
      "[]",
      { problemSlug: "reverse-linked-list" }
    );
    expect(nullDeref.ok).toBe(false);
    expect(nullDeref.errorType).toBe("runtime");
    expect(nullDeref.error).toMatch(/NULL pointer/i);

    const sysBlock = runCProgram(`int bad() { return system("ls"); }`, "[]");
    expect(sysBlock.ok).toBe(false);
    expect(sysBlock.errorType).toBe("security");

    const gotoRes = runCProgram(`int bad() { goto end; end: return 0; }`, "[]");
    expect(gotoRes.ok).toBe(false);
    expect(gotoRes.errorType).toBe("unsupported");

    const syntaxErr = runCProgram(`int broken( { return 0; }`, "[]");
    expect(syntaxErr.ok).toBe(false);
    expect(syntaxErr.errorType).toBe("compile");

    const infLoop = runCProgram(`int spin() { while (1) {} return 0; }`, "[]", {
      limits: { timeoutMs: 250, maxSteps: 60 },
    });
    expect(infLoop.ok).toBe(false);
    expect(["timeout", "step_limit"]).toContain(infLoop.errorType);
    expect(infLoop.truncated).toBe(true);
  });
});

describe("Multi-Language LeetCode Visualizer — Python (Parser, Security, Pyodide Worker Script)", () => {
  it("detects LeetCode Solution class methods and blocks unsafe Python imports/calls", () => {
    const pyCode = getTemplateForProblemLanguage("reverse-linked-list", "python").code;
    const info = validateAndInspectPython(pyCode, "reverseList");
    expect(info).toEqual({
      ok: true,
      className: "Solution",
      functionName: "reverseList",
      paramCount: 1,
    });

    const twoSumInfo = validateAndInspectPython(
      getTemplateForProblemLanguage("two-sum", "python").code
    );
    expect(twoSumInfo).toMatchObject({ ok: true, className: "Solution", functionName: "twoSum", paramCount: 2 });

    expect(validateAndInspectPython("import os\ndef f(): pass").ok).toBe(false);
    expect(validateAndInspectPython("def f(): return eval('1')").ok).toBe(false);
    expect(validateAndInspectPython("def f(): return open('/etc/passwd')").ok).toBe(false);
    expect(validateAndInspectPython("async def f(): return 1")).toMatchObject({
      ok: false,
      errorType: "unsupported",
    });

    // Confirm generated Pyodide worker script is syntactically valid JS
    expect(() => new vm.Script(buildPythonWorkerScript())).not.toThrow();
  });
});
