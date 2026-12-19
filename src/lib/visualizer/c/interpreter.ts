import {
  parseCProgram,
  type CBlockStmt,
  type CExpr,
  type CFunctionDef,
  type CProgram,
  type CStmt,
  type CStructDef,
  type CType,
} from "@/lib/visualizer/c/parser";
import {
  getProblemSignature,
  resolveParamAdapters,
} from "@/lib/visualizer/core/input-adapters";
import {
  DEFAULT_VISUALIZER_LIMITS,
  type InputAdapterKind,
  type MutationRecord,
  type ObjectSnapshot,
  type ReferenceSnapshot,
  type SerializedValue,
  type TraceEventType,
  type TraceOperation,
  type TraceResult,
  type TraceStep,
  type VisualizerLimits,
} from "@/lib/visualizer/types";

type CVal =
  | { t: "num"; v: number; kind: "int" | "double" | "char" | "bool" }
  | { t: "ptr"; addr: number; offset: number };

interface HeapStruct {
  kind: "struct";
  structName: string;
  fields: Map<string, CVal>;
  objId: string;
  freed: boolean;
}

interface HeapArray {
  kind: "array";
  elemType: string;
  elements: CVal[];
  objId: string;
  freed: boolean;
}

interface HeapCell {
  kind: "cell";
  get: () => CVal;
  set: (v: CVal) => void;
  label: string;
  objId: string;
  freed: boolean;
}

type HeapBlock = HeapStruct | HeapArray | HeapCell;

class ReturnSignal {
  constructor(public value: CVal) {}
}
class BreakSignal {}
class ContinueSignal {}

const NULL_PTR: CVal = { t: "ptr", addr: 0, offset: 0 };

const BLOCKED_C_CALLS = new Set([
  "system",
  "popen",
  "exec",
  "execl",
  "execv",
  "execvp",
  "fork",
  "fopen",
  "freopen",
  "open",
  "remove",
  "rename",
]);

function isTruthy(v: CVal): boolean {
  return v.t === "num" ? v.v !== 0 : v.addr !== 0;
}

function asNum(v: CVal): number {
  return v.t === "num" ? v.v : v.addr;
}

function numVal(v: number, kind: "int" | "double" | "char" | "bool" = "int"): CVal {
  return { t: "num", v: kind === "int" || kind === "char" ? Math.trunc(v) : kind === "bool" ? (v ? 1 : 0) : v, kind };
}

function getDefaultStructFields(name: string): string[] {
  if (name === "ListNode") return ["val", "next"];
  if (name === "TreeNode") return ["val", "left", "right"];
  if (name === "Node") return ["val", "next"];
  return ["val"];
}

function detectCEntryFunction(program: CProgram, preferred?: string): CFunctionDef | null {
  if (program.functions.length === 0) return null;
  if (preferred) {
    const exact = program.functions.find((f) => f.name === preferred);
    if (exact) return exact;
  }
  const nonMain = program.functions.find((f) => f.name !== "main");
  return nonMain ?? program.functions[0];
}

export function runCProgram(
  source: string,
  rawInput: string,
  options?: {
    preferredEntry?: string;
    problemSlug?: string;
    adapters?: InputAdapterKind[];
    limits?: Partial<VisualizerLimits>;
  }
): TraceResult {
  const startMs = Date.now();
  const limits: VisualizerLimits = {
    ...DEFAULT_VISUALIZER_LIMITS,
    ...options?.limits,
  };
  const deadline = startMs + limits.timeoutMs;

  if (source.length > limits.maxCodeLength) {
    return {
      ok: false,
      steps: [],
      output: null,
      rawOutput: undefined,
      logs: [],
      error: `Code exceeds maximum allowed length of ${limits.maxCodeLength} characters.`,
      errorType: "unsupported",
      entryFunction: null,
      language: "c",
      durationMs: 0,
      truncated: false,
    };
  }

  const parsed = parseCProgram(source);
  if (!parsed.ok) {
    return {
      ok: false,
      steps: [],
      output: null,
      rawOutput: undefined,
      logs: [],
      error: parsed.error,
      errorType: parsed.errorType,
      entryFunction: null,
      language: "c",
      durationMs: Date.now() - startMs,
      truncated: false,
    };
  }

  const program = parsed.program;
  const structMap = new Map<string, CStructDef>();
  for (const s of program.structs) structMap.set(s.name, s);
  const fnMap = new Map<string, CFunctionDef>();
  for (const f of program.functions) fnMap.set(f.name, f);

  const sigForEntry = getProblemSignature(options?.problemSlug);
  const entryFn = detectCEntryFunction(
    program,
    options?.preferredEntry ?? sigForEntry?.entryFunction
  );
  if (!entryFn) {
    return {
      ok: false,
      steps: [],
      output: null,
      rawOutput: undefined,
      logs: [],
      error: "No C function definition found.",
      errorType: "compile",
      entryFunction: null,
      language: "c",
      durationMs: Date.now() - startMs,
      truncated: false,
    };
  }

  // Parse JSON input
  let parsedJson: unknown;
  try {
    parsedJson = rawInput.trim() ? JSON.parse(rawInput.trim()) : [];
  } catch (err) {
    return {
      ok: false,
      steps: [],
      output: null,
      rawOutput: undefined,
      logs: [],
      error: `Invalid JSON input: ${err instanceof Error ? err.message : "parse failed"}.`,
      errorType: "input",
      entryFunction: entryFn.name,
      language: "c",
      durationMs: Date.now() - startMs,
      truncated: false,
    };
  }

  // Memory heap
  const heap = new Map<number, HeapBlock>();
  let nextAddr = 0x1000;
  let nextObjSeq = 1;
  const logs: string[] = [];
  const steps: TraceStep[] = [];
  const callStack: string[] = [];
  const srcLines = source.split(/\r?\n/);
  let truncated = false;
  let opsCount = 0;

  // Scope frames: stack of maps (varName -> { val, type })
  interface VarSlot { val: CVal; type: CType }
  const scopes: Array<Map<string, VarSlot>> = [];

  function allocStruct(structName: string): { addr: number; block: HeapStruct } {
    const addr = nextAddr;
    nextAddr += 0x20;
    const objId = `obj_${nextObjSeq++}`;
    const def = structMap.get(structName);
    const fields = new Map<string, CVal>();
    const fieldDefs = def ? def.fields : getDefaultStructFields(structName).map((n) => ({
      name: n,
      type: { base: n === "val" ? "int" : structName, pointerDepth: n === "val" ? 0 : 1 },
    }));
    for (const f of fieldDefs) {
      fields.set(f.name, f.type.pointerDepth > 0 ? NULL_PTR : numVal(0));
    }
    const block: HeapStruct = { kind: "struct", structName, fields, objId, freed: false };
    heap.set(addr, block);
    return { addr, block };
  }

  function allocArray(elemType: string, size: number, initial?: CVal[]): { addr: number; block: HeapArray } {
    if (size < 0 || size > 2000) {
      throw new Error(`Invalid allocation size: ${size}`);
    }
    const addr = nextAddr;
    nextAddr += Math.max(0x20, size * 0x8);
    const objId = `obj_${nextObjSeq++}`;
    const elements: CVal[] = [];
    for (let i = 0; i < size; i++) {
      elements.push(initial && i < initial.length ? initial[i] : (elemType.includes("*") ? NULL_PTR : numVal(0)));
    }
    const block: HeapArray = { kind: "array", elemType, elements, objId, freed: false };
    heap.set(addr, block);
    return { addr, block };
  }

  function allocString(str: string): CVal {
    const chars: CVal[] = [];
    for (let i = 0; i < str.length; i++) {
      chars.push(numVal(str.charCodeAt(i), "char"));
    }
    chars.push(numVal(0, "char")); // null terminator
    const { addr } = allocArray("char", chars.length, chars);
    return { t: "ptr", addr, offset: 0 };
  }

  function readCString(ptr: CVal): string | null {
    if (ptr.t !== "ptr" || ptr.addr === 0) return null;
    const block = heap.get(ptr.addr);
    if (!block || block.kind !== "array" || block.elemType !== "char") return null;
    let out = "";
    for (let i = ptr.offset; i < block.elements.length; i++) {
      const ch = asNum(block.elements[i]);
      if (ch === 0) break;
      out += String.fromCharCode(ch);
      if (out.length >= 200) break;
    }
    return out;
  }

  function allocCell(get: () => CVal, set: (v: CVal) => void, label: string): CVal {
    const addr = nextAddr;
    nextAddr += 0x10;
    const objId = `obj_${nextObjSeq++}`;
    heap.set(addr, { kind: "cell", get, set, label, objId, freed: false });
    return { t: "ptr", addr, offset: 0 };
  }

  function lookupVar(name: string): VarSlot | null {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const slot = scopes[i].get(name);
      if (slot) return slot;
    }
    return null;
  }

  function defineVar(name: string, val: CVal, type: CType) {
    scopes[scopes.length - 1].set(name, { val, type });
  }

  function buildListFromArray(arr: unknown): CVal {
    if (!Array.isArray(arr) || arr.length === 0) return NULL_PTR;
    const first = allocStruct("ListNode");
    first.block.fields.set("val", numVal(Number(arr[0])));
    let curr = first.block;
    for (let i = 1; i < arr.length; i++) {
      const next = allocStruct("ListNode");
      next.block.fields.set("val", numVal(Number(arr[i])));
      curr.fields.set("next", { t: "ptr", addr: next.addr, offset: 0 });
      curr = next.block;
    }
    return { t: "ptr", addr: first.addr, offset: 0 };
  }

  function buildTreeFromArray(arr: unknown): CVal {
    if (!Array.isArray(arr) || arr.length === 0 || arr[0] === null || arr[0] === undefined) {
      return NULL_PTR;
    }
    const root = allocStruct("TreeNode");
    root.block.fields.set("val", numVal(Number(arr[0])));
    const q: Array<HeapStruct> = [root.block];
    let i = 1;
    while (q.length > 0 && i < arr.length) {
      const node = q.shift()!;
      if (i < arr.length && arr[i] !== null && arr[i] !== undefined) {
        const left = allocStruct("TreeNode");
        left.block.fields.set("val", numVal(Number(arr[i])));
        node.fields.set("left", { t: "ptr", addr: left.addr, offset: 0 });
        q.push(left.block);
      }
      i++;
      if (i < arr.length && arr[i] !== null && arr[i] !== undefined) {
        const right = allocStruct("TreeNode");
        right.block.fields.set("val", numVal(Number(arr[i])));
        node.fields.set("right", { t: "ptr", addr: right.addr, offset: 0 });
        q.push(right.block);
      }
      i++;
    }
    return { t: "ptr", addr: root.addr, offset: 0 };
  }

  function serializePrim(v: CVal): SerializedValue | null {
    if (v.t === "num") {
      if (v.kind === "bool") return { kind: "primitive", type: "boolean", value: v.v ? "true" : "false" };
      if (v.kind === "char") return { kind: "primitive", type: "string", value: String.fromCharCode(v.v) };
      return { kind: "primitive", type: "number", value: String(v.v) };
    }
    if (v.addr === 0) return { kind: "primitive", type: "null", value: "null" };
    return null;
  }

  function previewBlock(block: HeapBlock): string {
    if (block.kind === "struct") {
      const val = block.fields.get("val");
      return `${block.structName}(${val && val.t === "num" ? val.v : ""})`;
    }
    if (block.kind === "array") {
      return `${block.elemType}[${block.elements.length}]`;
    }
    return `ptr(${block.label})`;
  }

  function serializeVal(v: CVal, depth = 0, seen = new Set<number>()): SerializedValue {
    const prim = serializePrim(v);
    if (prim) return prim;
    if (v.t !== "ptr" || v.addr === 0) return { kind: "primitive", type: "null", value: "null" };
    const block = heap.get(v.addr);
    if (!block) return { kind: "primitive", type: "string", value: `0x${v.addr.toString(16)}` };
    if (block.freed) return { kind: "primitive", type: "string", value: "[freed]" };
    if (block.kind === "array" && block.elemType === "char") {
      const str = readCString(v);
      return { kind: "primitive", type: "string", value: str ?? "" };
    }
    if (depth >= limits.maxDepth) {
      return { kind: "primitive", type: "string", value: previewBlock(block) };
    }
    if (seen.has(v.addr)) return { kind: "circular", objectId: block.objId };
    seen.add(v.addr);

    try {
      if (block.kind === "struct") {
        const entries: Array<{ key: string; value: SerializedValue }> = [];
        for (const [fk, fv] of block.fields.entries()) {
          entries.push({ key: fk, value: serializeVal(fv, depth + 1, seen) });
        }
        return {
          kind: "object",
          keys: entries.length,
          entries,
          truncated: false,
          objectId: block.objId,
          typeName: block.structName,
        };
      }
      if (block.kind === "array") {
        const len = Math.min(block.elements.length - v.offset, limits.maxArrayPreview);
        const items: SerializedValue[] = [];
        for (let i = 0; i < Math.max(0, len); i++) {
          items.push(serializeVal(block.elements[v.offset + i], depth + 1, seen));
        }
        return {
          kind: "array",
          length: Math.max(0, block.elements.length - v.offset),
          items,
          truncated: block.elements.length - v.offset > limits.maxArrayPreview,
          objectId: block.objId,
        };
      }
      return serializeVal(block.get(), depth + 1, seen);
    } finally {
      seen.delete(v.addr);
    }
  }

  function captureHeapGraph(): { objects: ObjectSnapshot[]; references: ReferenceSnapshot[] } {
    const objects: ObjectSnapshot[] = [];
    const references: ReferenceSnapshot[] = [];
    const visited = new Set<number>();
    const queue: number[] = [];

    function enqueue(v: CVal) {
      if (v.t === "ptr" && v.addr !== 0 && heap.has(v.addr) && !visited.has(v.addr) && visited.size < limits.maxObjectSnapshots) {
        visited.add(v.addr);
        queue.push(v.addr);
      }
    }

    function toRefOrPrim(v: CVal): SerializedValue {
      const prim = serializePrim(v);
      if (prim) return prim;
      if (v.t !== "ptr" || v.addr === 0) return { kind: "primitive", type: "null", value: "null" };
      const block = heap.get(v.addr);
      if (!block) return { kind: "primitive", type: "string", value: `0x${v.addr.toString(16)}` };
      if (block.kind === "array" && block.elemType === "char") {
        return { kind: "primitive", type: "string", value: readCString(v) ?? "" };
      }
      enqueue(v);
      return {
        kind: "ref",
        objectId: block.objId,
        typeName: block.kind === "struct" ? block.structName : block.kind === "array" ? "Array" : "Ptr",
        preview: previewBlock(block),
      };
    }

    // Seed from all active scope variables
    for (const scope of scopes) {
      for (const slot of scope.values()) enqueue(slot.val);
    }

    let qi = 0;
    while (qi < queue.length && objects.length < limits.maxObjectSnapshots) {
      const addr = queue[qi++];
      const block = heap.get(addr)!;
      if (block.freed || block.kind === "cell") continue;

      if (block.kind === "struct") {
        const clsLower = block.structName.toLowerCase();
        const isList = clsLower.includes("listnode") || block.fields.has("next");
        const isTree = clsLower.includes("treenode") || (block.fields.has("left") && block.fields.has("right"));
        const props: Record<string, SerializedValue> = {};
        for (const [fk, fv] of block.fields.entries()) {
          const sv = toRefOrPrim(fv);
          props[fk] = sv;
          if (sv.kind === "ref") {
            references.push({ fromObjectId: block.objId, property: fk, toObjectId: sv.objectId });
          } else if (fv.t === "ptr" && fv.addr === 0 && (fk === "next" || fk === "prev" || fk === "left" || fk === "right")) {
            references.push({ fromObjectId: block.objId, property: fk, toObjectId: null });
          }
        }
        objects.push({
          id: block.objId,
          type: isTree ? "tree-node" : isList ? "linked-list-node" : "object",
          className: block.structName,
          properties: props,
        });
      } else if (block.kind === "array") {
        const items = block.elements.slice(0, limits.maxArrayPreview).map(toRefOrPrim);
        items.forEach((it, idx) => {
          if (it.kind === "ref") {
            references.push({ fromObjectId: block.objId, property: String(idx), toObjectId: it.objectId });
          }
        });
        objects.push({
          id: block.objId,
          type: "array",
          className: null,
          properties: {},
          items,
          length: block.elements.length,
          truncated: block.elements.length > limits.maxArrayPreview,
        });
      }
    }

    return { objects, references };
  }

  function snapshotVars(): Record<string, SerializedValue> {
    const out: Record<string, SerializedValue> = {};
    for (const scope of scopes) {
      for (const [k, slot] of scope.entries()) {
        out[k] = serializeVal(slot.val, 0);
      }
    }
    return out;
  }

  function checkBudget() {
    opsCount++;
    if (opsCount > limits.maxSteps * 60) {
      truncated = true;
      const err = new Error(`Execution aborted: too many operations.`);
      (err as Error & { __dfType?: string }).__dfType = "step_limit";
      throw err;
    }
    if ((opsCount & 63) === 0 && Date.now() > deadline) {
      truncated = true;
      const err = new Error(`Execution timed out after ${limits.timeoutMs}ms.`);
      (err as Error & { __dfType?: string }).__dfType = "timeout";
      throw err;
    }
  }

  function recordStep(
    line: number,
    event: TraceEventType,
    description: string,
    opts?: {
      operation?: TraceOperation | null;
      mutations?: MutationRecord[];
      returnValue?: SerializedValue | null;
      branchTaken?: boolean | null;
    }
  ) {
    if (steps.length >= limits.maxSteps) {
      truncated = true;
      const err = new Error(`Trace step limit exceeded (${limits.maxSteps} steps).`);
      (err as Error & { __dfType?: string }).__dfType = "step_limit";
      throw err;
    }
    checkBudget();
    const { objects, references } = captureHeapGraph();
    steps.push({
      index: steps.length,
      line,
      event,
      functionName: callStack[callStack.length - 1] ?? entryFn!.name,
      description,
      loopIteration: null,
      branchTaken: opts?.branchTaken ?? null,
      variables: snapshotVars(),
      callStack: callStack.slice(),
      returnValue: opts?.returnValue ?? null,
      operation: opts?.operation ?? null,
      arrayAccesses: [],
      objects,
      references,
      mutations: opts?.mutations ?? [],
      logs: logs.slice(-20),
    });
  }

  function requireBlock(ptr: CVal, line: number): HeapBlock {
    if (ptr.t !== "ptr" || ptr.addr === 0) {
      throw new Error(`Line ${line}: Segmentation fault — dereferenced NULL pointer.`);
    }
    const block = heap.get(ptr.addr);
    if (!block) throw new Error(`Line ${line}: Invalid pointer address 0x${ptr.addr.toString(16)}.`);
    if (block.freed) throw new Error(`Line ${line}: Use-after-free on freed memory.`);
    return block;
  }

  function evalExpr(expr: CExpr): CVal {
    checkBudget();
    switch (expr.kind) {
      case "num": return numVal(expr.value, expr.isFloat ? "double" : "int");
      case "str": return allocString(expr.value);
      case "char": return numVal(expr.value, "char");
      case "null": return NULL_PTR;
      case "bool": return numVal(expr.value ? 1 : 0, "bool");
      case "id": {
        if (expr.name === "INT_MAX") return numVal(2147483647, "int");
        if (expr.name === "INT_MIN") return numVal(-2147483648, "int");
        const slot = lookupVar(expr.name);
        if (!slot) throw new Error(`Line ${expr.line}: Undeclared identifier '${expr.name}'.`);
        return slot.val;
      }
      case "cast": {
        return evalExpr(expr.arg);
      }
      case "sizeof": {
        const base = expr.targetType?.base ?? "int";
        if (expr.targetType && expr.targetType.pointerDepth > 0) return numVal(8);
        if (base === "char") return numVal(1);
        if (base === "double") return numVal(8);
        if (base === "ListNode" || base === "TreeNode") return numVal(16);
        return numVal(4);
      }
      case "unary": {
        if (expr.op === "-") {
          const v = evalExpr(expr.arg);
          return numVal(-asNum(v), v.t === "num" ? v.kind : "int");
        }
        if (expr.op === "+") return evalExpr(expr.arg);
        if (expr.op === "!") return numVal(isTruthy(evalExpr(expr.arg)) ? 0 : 1, "bool");
        if (expr.op === "~") return numVal(~asNum(evalExpr(expr.arg)), "int");
        if (expr.op === "&") {
          if (expr.arg.kind === "id") {
            const slot = lookupVar(expr.arg.name);
            if (!slot) throw new Error(`Line ${expr.line}: Undeclared identifier '${expr.arg.name}'.`);
            // Value-semantics struct variable (e.g. `struct ListNode dummy;`) is already backed by its heap struct address
            if (slot.type.pointerDepth === 0 && (slot.type.isStruct || structMap.has(slot.type.base))) {
              return slot.val;
            }
            return allocCell(() => slot.val, (nv) => { slot.val = nv; }, expr.arg.name);
          }
          if (expr.arg.kind === "index") {
            const arrPtr = evalExpr(expr.arg.object);
            const idx = asNum(evalExpr(expr.arg.index));
            const blk = requireBlock(arrPtr, expr.line);
            if (blk.kind === "array") {
              return { t: "ptr", addr: arrPtr.t === "ptr" ? arrPtr.addr : 0, offset: (arrPtr.t === "ptr" ? arrPtr.offset : 0) + idx };
            }
          }
          throw new Error(`Line ${expr.line}: Unsupported address-of operand.`);
        }
        if (expr.op === "*") {
          const ptr = evalExpr(expr.arg);
          const blk = requireBlock(ptr, expr.line);
          if (blk.kind === "cell") return blk.get();
          if (blk.kind === "array") {
            const off = ptr.t === "ptr" ? ptr.offset : 0;
            if (off < 0 || off >= blk.elements.length) throw new Error(`Line ${expr.line}: Array index out of bounds (${off}).`);
            return blk.elements[off];
          }
          return ptr;
        }
        if (expr.op === "++" || expr.op === "--") {
          const delta = expr.op === "++" ? 1 : -1;
          const next = numVal(asNum(evalExpr(expr.arg)) + delta);
          assignTarget(expr.arg, next, expr.line, false);
          return next;
        }
        throw new Error(`Line ${expr.line}: Unsupported unary operator '${expr.op}'.`);
      }
      case "postfix": {
        const curr = evalExpr(expr.arg);
        const delta = expr.op === "++" ? 1 : -1;
        if (curr.t === "ptr") {
          assignTarget(expr.arg, { t: "ptr", addr: curr.addr, offset: curr.offset + delta }, expr.line, false);
        } else {
          assignTarget(expr.arg, numVal(curr.v + delta, curr.kind), expr.line, false);
        }
        return curr;
      }
      case "ternary": {
        return isTruthy(evalExpr(expr.test)) ? evalExpr(expr.consequent) : evalExpr(expr.alternate);
      }
      case "binary": {
        if (expr.op === "&&") return numVal(isTruthy(evalExpr(expr.left)) && isTruthy(evalExpr(expr.right)) ? 1 : 0, "bool");
        if (expr.op === "||") return numVal(isTruthy(evalExpr(expr.left)) || isTruthy(evalExpr(expr.right)) ? 1 : 0, "bool");
        const l = evalExpr(expr.left);
        const r = evalExpr(expr.right);
        if (expr.op === "==") {
          if (l.t === "ptr" && r.t === "ptr") return numVal(l.addr === r.addr && l.offset === r.offset ? 1 : 0, "bool");
          return numVal(asNum(l) === asNum(r) ? 1 : 0, "bool");
        }
        if (expr.op === "!=") {
          if (l.t === "ptr" && r.t === "ptr") return numVal(l.addr !== r.addr || l.offset !== r.offset ? 1 : 0, "bool");
          return numVal(asNum(l) !== asNum(r) ? 1 : 0, "bool");
        }
        if (expr.op === "+" && l.t === "ptr") return { t: "ptr", addr: l.addr, offset: l.offset + asNum(r) };
        if (expr.op === "-" && l.t === "ptr" && r.t === "num") return { t: "ptr", addr: l.addr, offset: l.offset - r.v };
        if (expr.op === "-" && l.t === "ptr" && r.t === "ptr") return numVal(l.offset - r.offset);
        const lv = asNum(l);
        const rv = asNum(r);
        switch (expr.op) {
          case "+": return numVal(lv + rv, l.t === "num" && l.kind === "double" ? "double" : "int");
          case "-": return numVal(lv - rv, l.t === "num" && l.kind === "double" ? "double" : "int");
          case "*": return numVal(lv * rv, l.t === "num" && l.kind === "double" ? "double" : "int");
          case "/":
            if (rv === 0) throw new Error(`Line ${expr.line}: Division by zero.`);
            return numVal(l.t === "num" && l.kind === "double" ? lv / rv : Math.trunc(lv / rv));
          case "%":
            if (rv === 0) throw new Error(`Line ${expr.line}: Modulo by zero.`);
            return numVal(lv % rv);
          case "<": return numVal(lv < rv ? 1 : 0, "bool");
          case "<=": return numVal(lv <= rv ? 1 : 0, "bool");
          case ">": return numVal(lv > rv ? 1 : 0, "bool");
          case ">=": return numVal(lv >= rv ? 1 : 0, "bool");
          case "&": return numVal(lv & rv);
          case "|": return numVal(lv | rv);
          case "^": return numVal(lv ^ rv);
          case "<<": return numVal(lv << rv);
          case ">>": return numVal(lv >> rv);
        }
        throw new Error(`Line ${expr.line}: Unsupported operator '${expr.op}'.`);
      }
      case "assign": {
        let nextVal = evalExpr(expr.right);
        if (expr.op !== "=") {
          const curr = evalExpr(expr.left);
          const bop = expr.op.slice(0, -1);
          const lv = asNum(curr);
          const rv = asNum(nextVal);
          if (bop === "+") nextVal = numVal(lv + rv);
          else if (bop === "-") nextVal = numVal(lv - rv);
          else if (bop === "*") nextVal = numVal(lv * rv);
          else if (bop === "/") nextVal = numVal(Math.trunc(lv / rv));
          else if (bop === "%") nextVal = numVal(lv % rv);
          else if (bop === "&") nextVal = numVal(lv & rv);
          else if (bop === "|") nextVal = numVal(lv | rv);
          else if (bop === "^") nextVal = numVal(lv ^ rv);
        }
        assignTarget(expr.left, nextVal, expr.line, true);
        return nextVal;
      }
      case "index": {
        const ptr = evalExpr(expr.object);
        const idx = asNum(evalExpr(expr.index));
        const blk = requireBlock(ptr, expr.line);
        if (blk.kind !== "array") throw new Error(`Line ${expr.line}: Subscript target is not an array.`);
        const off = (ptr.t === "ptr" ? ptr.offset : 0) + idx;
        if (off < 0 || off >= blk.elements.length) {
          throw new Error(`Line ${expr.line}: Array index ${off} out of bounds (length ${blk.elements.length}).`);
        }
        return blk.elements[off];
      }
      case "member": {
        const ptr = evalExpr(expr.object);
        const blk = requireBlock(ptr, expr.line);
        if (blk.kind !== "struct") throw new Error(`Line ${expr.line}: Member '${expr.property}' accessed on non-struct.`);
        const fval = blk.fields.get(expr.property);
        if (fval === undefined) throw new Error(`Line ${expr.line}: Struct '${blk.structName}' has no field '${expr.property}'.`);
        return fval;
      }
      case "call": {
        return evalCall(expr.callee, expr.args, expr.line);
      }
    }
  }

  function assignTarget(left: CExpr, value: CVal, line: number, emitStep: boolean) {
    if (left.kind === "id") {
      const slot = lookupVar(left.name);
      if (!slot) throw new Error(`Line ${line}: Undeclared identifier '${left.name}'.`);
      slot.val = value;
      return;
    }
    if (left.kind === "unary" && left.op === "*") {
      const ptr = evalExpr(left.arg);
      const blk = requireBlock(ptr, line);
      if (blk.kind === "cell") {
        blk.set(value);
      } else if (blk.kind === "array") {
        const off = ptr.t === "ptr" ? ptr.offset : 0;
        if (off < 0 || off >= blk.elements.length) throw new Error(`Line ${line}: Out of bounds write.`);
        blk.elements[off] = value;
      }
      return;
    }
    if (left.kind === "member") {
      const ptr = evalExpr(left.object);
      const blk = requireBlock(ptr, line);
      if (blk.kind !== "struct") throw new Error(`Line ${line}: Cannot assign field on non-struct.`);
      const prev = blk.fields.get(left.property) ?? NULL_PTR;
      const prevObjId = prev.t === "ptr" && prev.addr !== 0 ? heap.get(prev.addr)?.objId ?? null : null;
      const newObjId = value.t === "ptr" && value.addr !== 0 ? heap.get(value.addr)?.objId ?? null : null;
      blk.fields.set(left.property, value);
      if (emitStep) {
        const mut: MutationRecord = {
          kind: "prop_write",
          objectId: blk.objId,
          targetName: blk.objId,
          property: left.property,
          before: serializeVal(prev, 0),
          after: serializeVal(value, 0),
          fromObjectId: blk.objId,
          previousToObjectId: prevObjId,
          toObjectId: newObjId,
        };
        const op: TraceOperation = {
          kind: "prop_write",
          target: blk.objId,
          key: { kind: "primitive", type: "string", value: left.property },
          value: serializeVal(value, 0),
          result: serializeVal(value, 0),
          before: serializeVal(prev, 0),
          after: serializeVal(value, 0),
          summary: `${blk.objId}.${left.property} = ${newObjId ?? (value.t === "num" ? String(value.v) : "NULL")}`,
        };
        recordStep(line, "operation", op.summary, { operation: op, mutations: [mut] });
      }
      return;
    }
    if (left.kind === "index") {
      const ptr = evalExpr(left.object);
      const idx = asNum(evalExpr(left.index));
      const blk = requireBlock(ptr, line);
      if (blk.kind !== "array") throw new Error(`Line ${line}: Subscript write on non-array.`);
      const off = (ptr.t === "ptr" ? ptr.offset : 0) + idx;
      if (off < 0 || off >= blk.elements.length) throw new Error(`Line ${line}: Array write out of bounds (${off}).`);
      const prev = blk.elements[off];
      blk.elements[off] = value;
      if (emitStep) {
        const op: TraceOperation = {
          kind: "array_write",
          target: blk.objId,
          key: { kind: "primitive", type: "number", value: String(off) },
          value: serializeVal(value, 0),
          result: serializeVal(value, 0),
          before: serializeVal(prev, 0),
          after: serializeVal(value, 0),
          summary: `${blk.objId}[${off}] = ${value.t === "num" ? value.v : "ptr"}`,
        };
        recordStep(line, "operation", op.summary, {
          operation: op,
          mutations: [{ kind: "array_write", objectId: blk.objId, targetName: blk.objId, property: String(off), before: op.before, after: op.after }],
        });
      }
      return;
    }
    throw new Error(`Line ${line}: Invalid assignment target.`);
  }

  function evalCall(name: string, argExprs: CExpr[], line: number): CVal {
    if (BLOCKED_C_CALLS.has(name)) {
      const err = new Error(`Line ${line}: Blocked unsafe C call '${name}()' inside sandbox.`);
      (err as Error & { __dfType?: string }).__dfType = "security";
      throw err;
    }

    const args = argExprs.map(evalExpr);

    // Built-in safe standard C library helpers
    if (name === "malloc" || name === "calloc") {
      const count = name === "calloc" ? asNum(args[0]) : Math.max(1, Math.ceil(asNum(args[0]) / 4));
      const { addr } = allocArray("int", Math.min(2000, count));
      return { t: "ptr", addr, offset: 0 };
    }
    if (name === "free") {
      const ptr = args[0];
      if (ptr && ptr.t === "ptr" && ptr.addr !== 0) {
        const blk = heap.get(ptr.addr);
        if (blk) blk.freed = true;
      }
      return numVal(0);
    }
    if (name === "strlen") {
      const s = readCString(args[0]);
      return numVal(s ? s.length : 0);
    }
    if (name === "strcmp") {
      const a = readCString(args[0]) ?? "";
      const b = readCString(args[1]) ?? "";
      return numVal(a < b ? -1 : a > b ? 1 : 0);
    }
    if (name === "abs") return numVal(Math.abs(asNum(args[0])));
    if (name === "fmax") return numVal(Math.max(asNum(args[0]), asNum(args[1])), "double");
    if (name === "fmin") return numVal(Math.min(asNum(args[0]), asNum(args[1])), "double");
    if (name === "printf") {
      const msg = args.map((a) => (a.t === "ptr" ? (readCString(a) ?? `0x${a.addr.toString(16)}`) : String(a.v))).join(" ");
      if (logs.length < 100) logs.push(msg);
      return numVal(msg.length);
    }

    const fn = fnMap.get(name);
    if (!fn) {
      throw new Error(`Line ${line}: Undefined function '${name}()'.`);
    }
    return invokeFunction(fn, args);
  }

  function invokeFunction(fn: CFunctionDef, args: CVal[]): CVal {
    if (callStack.length >= limits.maxCallDepth) {
      throw new Error(`Maximum call depth exceeded (${limits.maxCallDepth}).`);
    }
    callStack.push(fn.name);
    scopes.push(new Map());
    for (let i = 0; i < fn.params.length; i++) {
      const p = fn.params[i];
      defineVar(p.name, args[i] ?? NULL_PTR, p.type);
    }
    recordStep(fn.line, "call", `Entered ${fn.name}()`);

    let retVal: CVal = numVal(0);
    try {
      execBlock(fn.body, false);
    } catch (sig) {
      if (sig instanceof ReturnSignal) {
        retVal = sig.value;
      } else {
        callStack.pop();
        scopes.pop();
        throw sig;
      }
    }
    recordStep(fn.line, "return", `Returned from ${fn.name}()`, {
      returnValue: serializeVal(retVal, 0),
    });
    callStack.pop();
    scopes.pop();
    return retVal;
  }

  function execBlock(block: CBlockStmt, createScope = true) {
    if (createScope) scopes.push(new Map());
    try {
      for (const s of block.body) execStmt(s);
    } finally {
      if (createScope) scopes.pop();
    }
  }

  function execStmt(stmt: CStmt) {
    checkBudget();
    switch (stmt.kind) {
      case "block":
        execBlock(stmt, true);
        break;
      case "var": {
        for (const d of stmt.decls) {
          let val: CVal;
          if (d.arraySize !== null) {
            const len = d.initList
              ? d.initList.length
              : Math.max(0, asNum(evalExpr(d.arraySize)));
            const initVals = d.initList ? d.initList.map(evalExpr) : undefined;
            const { addr } = allocArray(d.type.base, len, initVals);
            val = { t: "ptr", addr, offset: 0 };
          } else if (d.init) {
            // If assigning malloc(...) to a typed struct pointer, allocate actual struct!
            if (
              d.init.kind === "cast" &&
              d.init.arg.kind === "call" &&
              (d.init.arg.callee === "malloc" || d.init.arg.callee === "calloc") &&
              (d.type.isStruct || d.type.base === "ListNode" || d.type.base === "TreeNode")
            ) {
              const { addr } = allocStruct(d.type.base);
              val = { t: "ptr", addr, offset: 0 };
            } else if (
              d.init.kind === "call" &&
              d.init.callee === "malloc" &&
              (d.type.isStruct || d.type.base === "ListNode" || d.type.base === "TreeNode")
            ) {
              const { addr } = allocStruct(d.type.base);
              val = { t: "ptr", addr, offset: 0 };
            } else {
              val = evalExpr(d.init);
            }
          } else if (d.type.pointerDepth === 0 && (d.type.isStruct || structMap.has(d.type.base))) {
            const { addr } = allocStruct(d.type.base);
            val = { t: "ptr", addr, offset: 0 };
          } else {
            val = d.type.pointerDepth > 0 ? NULL_PTR : numVal(0);
          }
          defineVar(d.name, val, d.type);
        }
        recordStep(stmt.line, "line", srcLines[stmt.line - 1]?.trim() || `Line ${stmt.line}`);
        break;
      }
      case "expr": {
        if (!stmt.expr) break;
        const alreadyRecorded = stmt.expr.kind === "assign" && (stmt.expr.left.kind === "member" || stmt.expr.left.kind === "index");
        evalExpr(stmt.expr);
        if (!alreadyRecorded) {
          recordStep(stmt.line, "line", srcLines[stmt.line - 1]?.trim() || `Line ${stmt.line}`);
        }
        break;
      }
      case "if": {
        const cond = isTruthy(evalExpr(stmt.test));
        recordStep(stmt.line, "branch", `Condition evaluated to ${cond}`, { branchTaken: cond });
        if (cond) execStmt(stmt.consequent);
        else if (stmt.alternate) execStmt(stmt.alternate);
        break;
      }
      case "while": {
        while (true) {
          const cond = isTruthy(evalExpr(stmt.test));
          recordStep(stmt.line, "branch", `while condition -> ${cond}`, { branchTaken: cond });
          if (!cond) break;
          try {
            execStmt(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        break;
      }
      case "dowhile": {
        do {
          try {
            execStmt(stmt.body);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) { /* fall to condition */ }
            else throw sig;
          }
          const cond = isTruthy(evalExpr(stmt.test));
          recordStep(stmt.line, "branch", `do-while condition -> ${cond}`, { branchTaken: cond });
          if (!cond) break;
        } while (true);
        break;
      }
      case "for": {
        scopes.push(new Map());
        try {
          if (stmt.init) {
            if ("kind" in stmt.init && stmt.init.kind === "var") execStmt(stmt.init);
            else evalExpr(stmt.init as CExpr);
          }
          while (true) {
            if (stmt.test) {
              const cond = isTruthy(evalExpr(stmt.test));
              recordStep(stmt.line, "branch", `for condition -> ${cond}`, { branchTaken: cond });
              if (!cond) break;
            }
            try {
              execStmt(stmt.body);
            } catch (sig) {
              if (sig instanceof BreakSignal) break;
              if (!(sig instanceof ContinueSignal)) throw sig;
            }
            if (stmt.update) evalExpr(stmt.update);
          }
        } finally {
          scopes.pop();
        }
        break;
      }
      case "return": {
        const val = stmt.value ? evalExpr(stmt.value) : numVal(0);
        throw new ReturnSignal(val);
      }
      case "break":
        throw new BreakSignal();
      case "continue":
        throw new ContinueSignal();
    }
  }

  // Bind JSON arguments to C entry function parameters using problem metadata adapters
  try {
    const sig = getProblemSignature(options?.problemSlug);
    const nonMetaParams = entryFn.params.filter(
      (p) => !/Size$/i.test(p.name) && p.name !== "returnSize" && p.name !== "returnColumnSizes"
    );
    const adapters = resolveParamAdapters(nonMetaParams.length, sig, options?.adapters);

    let logicalArgs: unknown[];
    if (nonMetaParams.length === 0) logicalArgs = [];
    else if (nonMetaParams.length === 1) logicalArgs = [parsedJson];
    else if (Array.isArray(parsedJson) && parsedJson.length >= nonMetaParams.length) {
      logicalArgs = parsedJson.slice(0, nonMetaParams.length);
    } else {
      throw new Error(`Expected JSON array with ${nonMetaParams.length} arguments.`);
    }

    const returnSizeCell = { val: numVal(0) };
    const callArgs: CVal[] = [];
    let logicalIdx = 0;
    let lastArrayLen = 0;
    let lastGridCols: number[] = [];

    for (const p of entryFn.params) {
      if (p.name === "returnSize") {
        callArgs.push(allocCell(() => returnSizeCell.val, (nv) => { returnSizeCell.val = nv; }, "returnSize"));
        continue;
      }
      if (/ColSize$/i.test(p.name)) {
        const { addr } = allocArray("int", lastGridCols.length, lastGridCols.map((c) => numVal(c)));
        callArgs.push({ t: "ptr", addr, offset: 0 });
        continue;
      }
      if (/Size$/i.test(p.name)) {
        callArgs.push(numVal(lastArrayLen));
        continue;
      }

      const raw = logicalArgs[logicalIdx];
      const kind = adapters[logicalIdx] ?? "raw";
      logicalIdx++;

      if (kind === "linked-list" || kind === "doubly-linked-list" || p.type.base === "ListNode") {
        callArgs.push(buildListFromArray(raw));
      } else if (kind === "binary-tree" || p.type.base === "TreeNode") {
        callArgs.push(buildTreeFromArray(raw));
      } else if (kind === "matrix" && Array.isArray(raw)) {
        const rowPtrs: CVal[] = [];
        lastGridCols = [];
        for (const r of raw) {
          if (Array.isArray(r)) {
            const cells = r.map((c) =>
              typeof c === "string" ? numVal(c.charCodeAt(0) || 0, "char") : numVal(Number(c))
            );
            const elemT = r.some((c) => typeof c === "string") ? "char" : "int";
            const { addr } = allocArray(elemT, cells.length, cells);
            rowPtrs.push({ t: "ptr", addr, offset: 0 });
            lastGridCols.push(cells.length);
          }
        }
        lastArrayLen = rowPtrs.length;
        const { addr } = allocArray("char*", rowPtrs.length, rowPtrs);
        callArgs.push({ t: "ptr", addr, offset: 0 });
      } else if (typeof raw === "string") {
        lastArrayLen = raw.length;
        callArgs.push(allocString(raw));
      } else if (Array.isArray(raw)) {
        lastArrayLen = raw.length;
        const { addr } = allocArray("int", raw.length, raw.map((x) => numVal(Number(x))));
        callArgs.push({ t: "ptr", addr, offset: 0 });
      } else if (typeof raw === "boolean") {
        callArgs.push(numVal(raw ? 1 : 0, "bool"));
      } else {
        callArgs.push(numVal(Number(raw ?? 0)));
      }
    }

    const resultVal = invokeFunction(entryFn, callArgs);
    let outputSer = serializeVal(resultVal, 0);

    // If C function filled `*returnSize` for a heap-allocated return array, slice accurately
    if (
      resultVal.t === "ptr" &&
      resultVal.addr !== 0 &&
      returnSizeCell.val.t === "num" &&
      returnSizeCell.val.v > 0
    ) {
      const retBlk = heap.get(resultVal.addr);
      if (retBlk?.kind === "array") {
        const sliced = retBlk.elements.slice(0, returnSizeCell.val.v).map((x) => serializeVal(x, 0));
        outputSer = {
          kind: "array",
          length: sliced.length,
          items: sliced,
          truncated: false,
          objectId: retBlk.objId,
        };
      }
    }

    return {
      ok: true,
      steps,
      output: outputSer,
      rawOutput: undefined,
      logs,
      error: null,
      errorType: null,
      entryFunction: entryFn.name,
      language: "c",
      durationMs: Math.max(0, Date.now() - startMs),
      truncated,
    };
  } catch (err) {
    const typed = err as Error & { __dfType?: TraceResult["errorType"] };
    return {
      ok: false,
      steps,
      output: null,
      rawOutput: undefined,
      logs,
      error: typed.message || String(err),
      errorType: typed.__dfType ?? "runtime",
      entryFunction: entryFn.name,
      language: "c",
      durationMs: Math.max(0, Date.now() - startMs),
      truncated,
    };
  }
}
