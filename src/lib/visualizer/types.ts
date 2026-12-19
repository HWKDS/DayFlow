export type TraceEventType =
  | "call"
  | "line"
  | "loop"
  | "branch"
  | "operation"
  | "return"
  | "console"
  | "error";

export type TraceOperationKind =
  | "set_add"
  | "set_has"
  | "set_delete"
  | "map_set"
  | "map_get"
  | "map_has"
  | "map_delete"
  | "array_push"
  | "array_pop"
  | "array_shift"
  | "array_unshift"
  | "array_write"
  | "prop_write"
  | "prop_delete"
  | "obj_create"
  | "method_call";

export type SerializedValue =
  | {
      kind: "primitive";
      type: "number" | "string" | "boolean" | "null" | "undefined" | "bigint" | "symbol";
      value: string;
    }
  | { kind: "array"; length: number; items: SerializedValue[]; truncated: boolean; objectId?: string }
  | { kind: "set"; size: number; items: SerializedValue[]; truncated: boolean; objectId?: string }
  | {
      kind: "map";
      size: number;
      entries: Array<{ key: SerializedValue; value: SerializedValue }>;
      truncated: boolean;
      objectId?: string;
    }
  | {
      kind: "object";
      keys: number;
      entries: Array<{ key: string; value: SerializedValue }>;
      truncated: boolean;
      objectId?: string;
      typeName?: string;
    }
  | {
      kind: "ref";
      objectId: string;
      typeName: string;
      preview?: string;
    }
  | { kind: "function"; name: string }
  | { kind: "circular"; objectId?: string };

export type ObjectSnapshotType =
  | "array"
  | "object"
  | "set"
  | "map"
  | "linked-list-node"
  | "tree-node";

export interface ObjectSnapshot {
  id: string;
  type: ObjectSnapshotType;
  className: string | null;
  properties: Record<string, SerializedValue>;
  items?: SerializedValue[];
  entries?: Array<{ key: SerializedValue; value: SerializedValue }>;
  length?: number;
  size?: number;
  truncated?: boolean;
}

export interface ReferenceSnapshot {
  fromObjectId: string;
  property: string;
  toObjectId: string | null;
}

export interface MutationRecord {
  kind:
    | "create"
    | "prop_write"
    | "prop_delete"
    | "array_push"
    | "array_pop"
    | "array_shift"
    | "array_unshift"
    | "array_write"
    | "set_add"
    | "set_delete"
    | "map_set"
    | "map_delete";
  objectId: string | null;
  targetName: string;
  property?: string;
  before?: SerializedValue | null;
  after?: SerializedValue | null;
  fromObjectId?: string | null;
  toObjectId?: string | null;
  previousToObjectId?: string | null;
}

export type StructureType =
  | "array"
  | "stack"
  | "queue"
  | "linked-list"
  | "tree"
  | "graph"
  | "heap"
  | "hashmap"
  | "matrix"
  | "set"
  | "string"
  | "object-graph";

export interface StructureSnapshot {
  id: string;
  name: string;
  type: StructureType;
  rootIds: string[];
  objectIds: string[];
  pointers: Record<string, string | number | null>;
  confidence: "exact" | "topology" | "operations" | "fallback";
  metadata?: {
    hasCycle?: boolean;
    cycleEntryId?: string | null;
    isDoubly?: boolean;
    isDirected?: boolean;
    visitedIds?: string[];
    frontierIds?: string[];
    frontierKind?: "queue" | "stack" | null;
    activeNodeId?: string | null;
    traversalOrder?: string[];
    backing?: "array" | "linked-list";
    dimensions?: { rows: number; cols: number };
    lastOp?: TraceOperationKind | null;
    isCircularQueue?: boolean;
    frontIndex?: number | null;
    rearIndex?: number | null;
    className?: string | null;
    changedRefs?: Array<{
      fromObjectId: string;
      property: string;
      previousToObjectId: string | null;
      toObjectId: string | null;
    }>;
  };
}

export interface TraceOperation {
  kind: TraceOperationKind;
  target: string;
  key: SerializedValue | null;
  value: SerializedValue | null;
  result: SerializedValue | null;
  before: SerializedValue | null;
  after: SerializedValue | null;
  summary: string;
}

export interface ArrayAccessRecord {
  target: string;
  index: number;
  value: SerializedValue;
}

export interface TraceStep {
  index: number;
  line: number;
  event: TraceEventType;
  functionName: string;
  description: string;
  loopIteration: number | null;
  branchTaken: boolean | null;
  variables: Record<string, SerializedValue>;
  callStack: string[];
  returnValue: SerializedValue | null;
  operation: TraceOperation | null;
  arrayAccesses: ArrayAccessRecord[];
  objects: ObjectSnapshot[];
  references: ReferenceSnapshot[];
  mutations: MutationRecord[];
  logs: string[];
}

export interface VisualizerLimits {
  timeoutMs: number;
  maxSteps: number;
  maxCallDepth: number;
  maxCodeLength: number;
  maxInputLength: number;
  maxArrayPreview: number;
  maxCollectionPreview: number;
  maxObjectKeys: number;
  maxObjectSnapshots: number;
  maxStringLength: number;
  maxDepth: number;
}

export const DEFAULT_VISUALIZER_LIMITS: VisualizerLimits = {
  timeoutMs: 2500,
  maxSteps: 500,
  maxCallDepth: 64,
  maxCodeLength: 30000,
  maxInputLength: 64000,
  maxArrayPreview: 60,
  maxCollectionPreview: 60,
  maxObjectKeys: 30,
  maxObjectSnapshots: 80,
  maxStringLength: 200,
  maxDepth: 5,
};

export interface TraceResult {
  ok: boolean;
  steps: TraceStep[];
  output: SerializedValue | null;
  rawOutput: unknown;
  logs: string[];
  error: string | null;
  errorType:
    | "syntax"
    | "compile"
    | "unsupported"
    | "security"
    | "timeout"
    | "step_limit"
    | "input"
    | "runtime"
    | null;
  entryFunction: string | null;
  language?: "javascript" | "python" | "c";
  durationMs: number;
  truncated: boolean;
}

export interface ProblemExampleCase {
  label: string;
  input: string; // JSON representation of arguments array or single argument
  expected?: string;
}

export type InputAdapterKind =
  | "raw"
  | "linked-list"
  | "doubly-linked-list"
  | "binary-tree"
  | "matrix"
  | "string"
  | "number"
  | "graph";

export interface ProblemParamSpec {
  name: string;
  kind: InputAdapterKind;
}

export interface ProblemSignatureMeta {
  slug: string;
  entryFunction: string;
  params: ProblemParamSpec[];
  returnKind?: InputAdapterKind;
  examples: ProblemExampleCase[];
}

export interface VisualizerPreset {
  slug: string;
  entryFunction: string;
  language: "javascript" | "python" | "c";
  title: string;
  code: string;
  notes?: string;
  examples: ProblemExampleCase[];
}
