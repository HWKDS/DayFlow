import type { SerializedValue, TraceStep } from "@/lib/visualizer/types";

const POINTER_NAME_SET = new Set([
  "i",
  "j",
  "k",
  "l",
  "r",
  "left",
  "right",
  "start",
  "end",
  "low",
  "high",
  "lo",
  "hi",
  "mid",
  "slow",
  "fast",
  "p1",
  "p2",
  "ptr",
  "idx",
  "index",
  "winstart",
  "winend",
]);

const WINDOW_PAIRS: Array<[string, string]> = [
  ["left", "right"],
  ["l", "r"],
  ["start", "end"],
  ["low", "high"],
  ["lo", "hi"],
  ["winstart", "winend"],
];

export function formatSerializedValue(val: SerializedValue | null | undefined): string {
  if (!val) return "undefined";
  switch (val.kind) {
    case "primitive":
      return val.type === "string" ? `"${val.value}"` : val.value;
    case "array":
      return `[${val.items.map(formatSerializedValue).join(", ")}${val.truncated ? ", ..." : ""}]`;
    case "set":
      return `Set(${val.size}) { ${val.items.map(formatSerializedValue).join(", ")}${val.truncated ? ", ..." : ""} }`;
    case "map":
      return `Map(${val.size}) { ${val.entries
        .map((e) => `${formatSerializedValue(e.key)} => ${formatSerializedValue(e.value)}`)
        .join(", ")}${val.truncated ? ", ..." : ""} }`;
    case "object":
      return `${val.typeName ? `${val.typeName} ` : ""}{ ${val.entries
        .map((e) => `${e.key}: ${formatSerializedValue(e.value)}`)
        .join(", ")}${val.truncated ? ", ..." : ""} }`;
    case "ref":
      return val.preview || `${val.typeName}#${val.objectId}`;
    case "function":
      return `[Function ${val.name}]`;
    case "circular":
      return "[Circular]";
  }
}

export function getChangedVariableKeys(
  curr: TraceStep,
  prev?: TraceStep | null
): Set<string> {
  const changed = new Set<string>();
  if (!prev) {
    Object.keys(curr.variables).forEach((k) => changed.add(k));
    return changed;
  }
  for (const key of Object.keys(curr.variables)) {
    if (
      !(key in prev.variables) ||
      JSON.stringify(curr.variables[key]) !== JSON.stringify(prev.variables[key])
    ) {
      changed.add(key);
    }
  }
  return changed;
}

export interface DetectedPointer {
  name: string;
  index: number;
}

export interface DetectedWindow {
  leftName: string;
  rightName: string;
  start: number;
  end: number;
}

/**
 * Inspects numeric variables from a real execution snapshot to identify
 * array pointers (e.g., i, j, l, r, left, right, mid, slow, fast) and
 * sliding window ranges.
 */
export function detectPointersForArray(
  variables: Record<string, SerializedValue>,
  arrayLength: number
): { pointers: DetectedPointer[]; window: DetectedWindow | null } {
  const pointers: DetectedPointer[] = [];
  const lowerIndexMap = new Map<string, { name: string; value: number }>();

  for (const [name, val] of Object.entries(variables)) {
    if (val.kind !== "primitive" || val.type !== "number") continue;
    const num = Number(val.value);
    if (!Number.isInteger(num) || num < 0 || num >= arrayLength) continue;

    const lower = name.toLowerCase();
    if (POINTER_NAME_SET.has(lower)) {
      pointers.push({ name, index: num });
      lowerIndexMap.set(lower, { name, value: num });
    }
  }

  let detectedWindow: DetectedWindow | null = null;
  for (const [leftKey, rightKey] of WINDOW_PAIRS) {
    const l = lowerIndexMap.get(leftKey);
    const r = lowerIndexMap.get(rightKey);
    if (l && r && l.value <= r.value) {
      detectedWindow = {
        leftName: l.name,
        rightName: r.name,
        start: l.value,
        end: r.value,
      };
      break;
    }
  }

  return { pointers, window: detectedWindow };
}

export function extractCollections(variables: Record<string, SerializedValue>) {
  const arrays: Array<{ name: string; value: Extract<SerializedValue, { kind: "array" }> }> = [];
  const sets: Array<{ name: string; value: Extract<SerializedValue, { kind: "set" }> }> = [];
  const maps: Array<{ name: string; value: Extract<SerializedValue, { kind: "map" }> }> = [];

  for (const [name, val] of Object.entries(variables)) {
    if (val.kind === "array") arrays.push({ name, value: val });
    else if (val.kind === "set") sets.push({ name, value: val });
    else if (val.kind === "map") maps.push({ name, value: val });
  }

  return { arrays, sets, maps };
}
