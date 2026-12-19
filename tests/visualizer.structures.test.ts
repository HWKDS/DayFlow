import { describe, expect, it } from "vitest";
import { runJavaScriptInTestVM } from "@/lib/visualizer/node-runner";
import { VISUALIZER_PRESETS } from "@/lib/visualizer/presets";
import { detectStructures } from "@/lib/visualizer/structure-detector";
import { formatSerializedValue } from "@/lib/visualizer/heuristics";
import type { ObjectSnapshot } from "@/lib/visualizer/types";

function walkLinkedListValues(
  headId: string | null,
  objects: ObjectSnapshot[]
): string[] {
  const map = new Map(objects.map((o) => [o.id, o]));
  const values: string[] = [];
  const seen = new Set<string>();
  let curr = headId;
  while (curr && map.has(curr) && !seen.has(curr)) {
    seen.add(curr);
    const node = map.get(curr)!;
    values.push(formatSerializedValue(node.properties.val));
    const next = node.properties.next;
    curr = next && next.kind === "ref" ? next.objectId : null;
  }
  return values;
}

describe("Phase 12 — Universal Data Structure Visualization Engine", () => {
  it("reverses a LeetCode ListNode linked list 1->2->3->4->5 to 5->4->3->2->1 with exact pointer mutations", () => {
    const code = VISUALIZER_PRESETS["reverse-linked-list"].code;
    const res = runJavaScriptInTestVM(code, "[1, 2, 3, 4, 5]", {
      preferredEntry: "reverseList",
    });

    expect(res.ok).toBe(true);
    expect(res.error).toBeNull();

    // Every `curr.next = prev` mutation inside reverseList must be captured with real object IDs
    const nextRewires = res.steps.filter(
      (s) =>
        s.functionName === "reverseList" &&
        s.mutations.some((m) => m.kind === "prop_write" && m.property === "next")
    );
    expect(nextRewires.length).toBe(5);
    expect(
      nextRewires.every((s) =>
        s.mutations.some((m) => m.fromObjectId !== null)
      )
    ).toBe(true);

    // Final step must detect linked-list structure and traverse 5 -> 4 -> 3 -> 2 -> 1
    const lastStep = res.steps[res.steps.length - 1];
    const structs = detectStructures(res.steps, lastStep);
    const listStruct = structs.find((s) => s.type === "linked-list");
    expect(listStruct).toBeDefined();
    expect(listStruct!.metadata?.hasCycle).toBe(false);
    expect(
      walkLinkedListValues(listStruct!.rootIds[0], lastStep.objects)
    ).toEqual(["5", "4", "3", "2", "1"]);
  });

  it("handles circular linked lists safely without crashing and flags hasCycle", () => {
    const code = `class ListNode {
      constructor(val, next = null) {
        this.val = val;
        this.next = next;
      }
    }
    function buildCycle() {
      const a = new ListNode(1);
      const b = new ListNode(2);
      const c = new ListNode(3);
      a.next = b;
      b.next = c;
      c.next = a;
      const head = a;
      return head;
    }`;

    const res = runJavaScriptInTestVM(code, "[]", {
      preferredEntry: "buildCycle",
    });
    expect(res.ok).toBe(true);

    const lastStep = res.steps[res.steps.length - 1];
    const structs = detectStructures(res.steps, lastStep);
    const listStruct = structs.find((s) => s.type === "linked-list");
    expect(listStruct).toBeDefined();
    expect(listStruct!.metadata?.hasCycle).toBe(true);
    expect(listStruct!.metadata?.cycleEntryId).toBeTruthy();
    expect(walkLinkedListValues(listStruct!.rootIds[0], lastStep.objects)).toEqual([
      "1",
      "2",
      "3",
    ]);
  });

  it("detects stack from real push/pop operations (10,20,30 -> pop -> 10,20) and never guesses from name alone", () => {
    const stackCode = `function stackDemo() {
      const st = [];
      st.push(10);
      st.push(20);
      st.push(30);
      const popped = st.pop();
      return st;
    }`;

    const res = runJavaScriptInTestVM(stackCode, "[]");
    expect(res.ok).toBe(true);
    expect(formatSerializedValue(res.output)).toBe("[10, 20]");

    const popStep = res.steps.find((s) => s.operation?.kind === "array_pop")!;
    expect(popStep).toBeDefined();
    expect(formatSerializedValue(popStep.operation!.result)).toBe("30");
    expect(formatSerializedValue(popStep.variables.st)).toBe("[10, 20]");

    const popStructs = detectStructures(res.steps, popStep);
    const stStruct = popStructs.find((s) => s.name === "st");
    expect(stStruct?.type).toBe("stack");
    expect(stStruct?.pointers.top).toBe(1); // index 1 -> value 20

    // Before pop (after pushing 30), TOP is 30 (index 2)
    const push30Step = res.steps.find(
      (s) =>
        s.operation?.kind === "array_push" &&
        formatSerializedValue(s.operation.value) === "30"
    )!;
    const beforePopStructs = detectStructures(res.steps, push30Step);
    expect(beforePopStructs.find((s) => s.name === "st")?.pointers.top).toBe(2);

    // Anti-heuristic check: array named `stack` with NO stack operations must stay an `array`!
    const fakeStackCode = `function notAStack(stack) {
      return stack[0];
    }`;
    const fakeRes = runJavaScriptInTestVM(fakeStackCode, "[1, 2, 3]");
    expect(fakeRes.ok).toBe(true);
    const fakeStructs = detectStructures(
      fakeRes.steps,
      fakeRes.steps[fakeRes.steps.length - 1]
    );
    expect(fakeStructs.find((s) => s.name === "stack")?.type).toBe("array");
  });

  it("detects queue from real enqueue/dequeue operations (10,20,30 -> shift -> FRONT=20)", () => {
    const queueCode = `function queueDemo() {
      const q = [];
      q.push(10);
      q.push(20);
      q.push(30);
      const removed = q.shift();
      return q;
    }`;

    const res = runJavaScriptInTestVM(queueCode, "[]");
    expect(res.ok).toBe(true);
    expect(formatSerializedValue(res.output)).toBe("[20, 30]");

    const deqStep = res.steps.find((s) => s.operation?.kind === "array_shift")!;
    expect(deqStep).toBeDefined();
    expect(formatSerializedValue(deqStep.operation!.result)).toBe("10");

    const structs = detectStructures(res.steps, deqStep);
    const qStruct = structs.find((s) => s.name === "q");
    expect(qStruct?.type).toBe("queue");
    expect(qStruct?.pointers.front).toBe(0);
    expect(formatSerializedValue(deqStep.variables.q)).toBe("[20, 30]");
  });

  it("traces binary tree creation and inorder traversal via ES6 TreeNode class", () => {
    const treeCode = `class TreeNode {
      constructor(val, left = null, right = null) {
        this.val = val;
        this.left = left;
        this.right = right;
      }
    }
    function inorderTraversal() {
      const root = new TreeNode(
        1,
        new TreeNode(2, new TreeNode(4), new TreeNode(5)),
        new TreeNode(3)
      );
      const order = [];
      function dfs(node) {
        if (!node) return;
        dfs(node.left);
        order.push(node.val);
        dfs(node.right);
      }
      dfs(root);
      return order;
    }`;

    const res = runJavaScriptInTestVM(treeCode, "[]", {
      preferredEntry: "inorderTraversal",
    });
    expect(res.ok).toBe(true);
    expect(formatSerializedValue(res.output)).toBe("[4, 2, 5, 1, 3]");

    const lastStep = res.steps[res.steps.length - 1];
    const structs = detectStructures(res.steps, lastStep);
    const tree = structs.find((s) => s.type === "tree");
    expect(tree).toBeDefined();
    expect(tree!.objectIds.length).toBe(5);
  });

  it("traces Graph BFS (queue frontier) and DFS (stack frontier) from adjacency objects", () => {
    const bfsCode = `function bfs() {
      const graph = {
        A: ["B", "C"],
        B: ["D"],
        C: ["D"],
        D: [],
      };
      const visited = new Set(["A"]);
      const queue = ["A"];
      const order = [];
      while (queue.length > 0) {
        const curr = queue.shift();
        order.push(curr);
        for (const nb of graph[curr]) {
          if (!visited.has(nb)) {
            visited.add(nb);
            queue.push(nb);
          }
        }
      }
      return order;
    }`;

    const bfsRes = runJavaScriptInTestVM(bfsCode, "[]");
    expect(bfsRes.ok).toBe(true);
    expect(formatSerializedValue(bfsRes.output)).toBe('["A", "B", "C", "D"]');

    const midBfsStep = bfsRes.steps.find((s) => s.operation?.kind === "array_shift")!;
    const bfsStructs = detectStructures(bfsRes.steps, midBfsStep);
    const bfsGraph = bfsStructs.find((s) => s.type === "graph");
    expect(bfsGraph).toBeDefined();
    expect(bfsGraph!.metadata?.isDirected).toBe(true);
    expect(bfsGraph!.metadata?.visitedIds).toContain("A");

    const dfsCode = `function dfs() {
      const graph = {
        A: ["B", "C"],
        B: ["A", "D"],
        C: ["A"],
        D: ["B"],
      };
      const visited = new Set();
      const stack = ["A"];
      const order = [];
      while (stack.length > 0) {
        const curr = stack.pop();
        if (visited.has(curr)) continue;
        visited.add(curr);
        order.push(curr);
        for (const nb of graph[curr]) {
          if (!visited.has(nb)) stack.push(nb);
        }
      }
      return order;
    }`;

    const dfsRes = runJavaScriptInTestVM(dfsCode, "[]");
    expect(dfsRes.ok).toBe(true);
    expect(dfsRes.output).not.toBeNull();
    const midDfsStep = dfsRes.steps.find((s) => s.operation?.kind === "array_pop")!;
    const dfsGraph = detectStructures(dfsRes.steps, midDfsStep).find(
      (s) => s.type === "graph"
    );
    expect(dfsGraph).toBeDefined();
    expect(dfsGraph!.metadata?.isDirected).toBe(false);
  });

  it("supports class-backed Stack and detects Matrix / ambiguous Object fallback safely", () => {
    const classStack = `class Stack {
      constructor() {
        this.items = [];
      }
      push(x) {
        this.items.push(x);
      }
      pop() {
        return this.items.pop();
      }
    }
    function run() {
      const s = new Stack();
      s.push(10);
      s.push(20);
      s.push(30);
      s.pop();
      return s.items;
    }`;

    const res = runJavaScriptInTestVM(classStack, "[]", {
      preferredEntry: "run",
    });
    expect(res.ok).toBe(true);
    expect(formatSerializedValue(res.output)).toBe("[10, 20]");
    const lastStep = res.steps[res.steps.length - 1];
    expect(
      detectStructures(res.steps, lastStep).some((st) => st.type === "stack")
    ).toBe(true);

    // Matrix detection
    const matRes = runJavaScriptInTestVM(
      `function walk(grid) { let r = 0; let c = 1; return grid[r][c]; }`,
      "[[1, 2], [3, 4]]"
    );
    expect(matRes.ok).toBe(true);
    expect(
      detectStructures(matRes.steps, matRes.steps[matRes.steps.length - 1]).some(
        (st) => st.type === "matrix"
      )
    ).toBe(true);
  });

  it("keeps sandbox security intact when ES6 classes are enabled", () => {
    const blocked = [
      `class Evil { run() { return fetch("https://example.com"); } } function go() { return new Evil().run(); }`,
      `class Evil { run() { return eval("1"); } } function go() { return new Evil().run(); }`,
      `function pollute(obj) { obj.__proto__ = {}; return obj; }`,
      `class Foo {} function bad() { Foo.prototype.x = 1; }`,
    ];
    for (const code of blocked) {
      const res = runJavaScriptInTestVM(code, "[{}]");
      expect(res.ok).toBe(false);
      expect(res.errorType).toBe("security");
    }

    // Private fields reported clearly as unsupported
    const privRes = runJavaScriptInTestVM(
      `class Secret { #x = 1; get() { return this.#x; } } function go() { return new Secret().get(); }`,
      "[]"
    );
    expect(privRes.ok).toBe(false);
    expect(privRes.errorType).toBe("unsupported");

    // Infinite loop inside class method still terminates safely
    const loopRes = runJavaScriptInTestVM(
      `class Spinner { spin() { while (true) {} } } function go() { new Spinner().spin(); }`,
      "[]",
      { limits: { timeoutMs: 250, maxSteps: 80 } }
    );
    expect(loopRes.ok).toBe(false);
    expect(["timeout", "step_limit"]).toContain(loopRes.errorType);
    expect(loopRes.truncated).toBe(true);
  });
});
