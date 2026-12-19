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
  | "array_unshift";

export type SerializedValue =
  | {
      kind: "primitive";
      type: "number" | "string" | "boolean" | "null" | "undefined" | "bigint" | "symbol";
      value: string;
    }
  | { kind: "array"; length: number; items: SerializedValue[]; truncated: boolean }
  | { kind: "set"; size: number; items: SerializedValue[]; truncated: boolean }
  | {
      kind: "map";
      size: number;
      entries: Array<{ key: SerializedValue; value: SerializedValue }>;
      truncated: boolean;
    }
  | {
      kind: "object";
      keys: number;
      entries: Array<{ key: string; value: SerializedValue }>;
      truncated: boolean;
    }
  | { kind: "function"; name: string }
  | { kind: "circular" };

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
  maxStringLength: 200,
  maxDepth: 4,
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
    | "unsupported"
    | "security"
    | "timeout"
    | "step_limit"
    | "input"
    | "runtime"
    | null;
  entryFunction: string | null;
  durationMs: number;
  truncated: boolean;
}

export interface ProblemExampleCase {
  label: string;
  input: string; // JSON representation of arguments array or single argument
  expected?: string;
}

export interface VisualizerPreset {
  slug: string;
  entryFunction: string;
  language: "javascript";
  title: string;
  code: string;
  notes?: string;
  examples: ProblemExampleCase[];
}
