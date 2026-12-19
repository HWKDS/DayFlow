import type {
  ObjectSnapshot,
  ReferenceSnapshot,
  SerializedValue,
  StructureSnapshot,
  TraceOperationKind,
  TraceStep,
} from "@/lib/visualizer/types";

export interface ObservedObjectOps {
  ops: Set<TraceOperationKind>;
  lastOp: TraceOperationKind | null;
  hasPush: boolean;
  hasPop: boolean;
  hasShift: boolean;
  hasUnshift: boolean;
  hasRandomWrite: boolean;
  enqueueCount: number;
  dequeueCount: number;
}

export function collectObservedOperations(
  steps: TraceStep[],
  upToIndex: number
): Map<string, ObservedObjectOps> {
  const byObject = new Map<string, ObservedObjectOps>();

  function getEntry(key: string): ObservedObjectOps {
    let existing = byObject.get(key);
    if (!existing) {
      existing = {
        ops: new Set(),
        lastOp: null,
        hasPush: false,
        hasPop: false,
        hasShift: false,
        hasUnshift: false,
        hasRandomWrite: false,
        enqueueCount: 0,
        dequeueCount: 0,
      };
      byObject.set(key, existing);
    }
    return existing;
  }

  const end = Math.min(upToIndex, steps.length - 1);
  for (let i = 0; i <= end; i++) {
    const step = steps[i];
    if (!step) continue;

    for (const mut of step.mutations ?? []) {
      const targetKey = mut.objectId || `name:${mut.targetName}`;
      const entry = getEntry(targetKey);
      if (
        mut.kind === "array_push" ||
        mut.kind === "array_pop" ||
        mut.kind === "array_shift" ||
        mut.kind === "array_unshift" ||
        mut.kind === "array_write"
      ) {
        entry.ops.add(mut.kind);
        entry.lastOp = mut.kind;
        if (mut.kind === "array_push") {
          entry.hasPush = true;
          entry.enqueueCount++;
        } else if (mut.kind === "array_pop") {
          entry.hasPop = true;
          entry.dequeueCount++;
        } else if (mut.kind === "array_shift") {
          entry.hasShift = true;
          entry.dequeueCount++;
        } else if (mut.kind === "array_unshift") {
          entry.hasUnshift = true;
          entry.enqueueCount++;
        } else if (mut.kind === "array_write") {
          entry.hasRandomWrite = true;
        }
      }
      if (mut.targetName && mut.objectId) {
        byObject.set(`name:${mut.targetName}`, entry);
      }
    }
  }

  return byObject;
}

function getVarObjectId(val: SerializedValue | undefined): string | null {
  if (!val) return null;
  if (val.kind === "ref") return val.objectId;
  if (val.kind === "array" || val.kind === "set" || val.kind === "map" || val.kind === "object") {
    return val.objectId ?? null;
  }
  return null;
}

function getPrimitiveString(val: SerializedValue | undefined): string | null {
  if (!val) return null;
  if (val.kind === "primitive") return val.value;
  return null;
}

function isGraphAdjacencyMap(obj: ObjectSnapshot): {
  isGraph: boolean;
  vertices: string[];
  isDirected: boolean;
} {
  if (obj.type === "map" && obj.entries && obj.entries.length > 0) {
    const keys: string[] = [];
    const edgeMap = new Map<string, Set<string>>();

    for (const entry of obj.entries) {
      if (entry.key.kind !== "primitive") return { isGraph: false, vertices: [], isDirected: false };
      if (entry.value.kind !== "ref" || entry.value.typeName !== "Array") {
        // Might be resolved via items? Graph check uses resolved objects below.
        return { isGraph: false, vertices: [], isDirected: false };
      }
      keys.push(entry.key.value);
      edgeMap.set(entry.key.value, new Set());
    }
    return { isGraph: keys.length >= 2, vertices: keys, isDirected: false };
  }
  return { isGraph: false, vertices: [], isDirected: false };
}

function inspectAdjacencyObject(
  obj: ObjectSnapshot,
  objectMap: Map<string, ObjectSnapshot>
): { isGraph: boolean; vertices: string[]; edges: Array<[string, string]>; isDirected: boolean } {
  const vertices: string[] = [];
  const edgeSet = new Set<string>();
  const edges: Array<[string, string]> = [];

  if (obj.type === "object") {
    const propKeys = Object.keys(obj.properties);
    if (propKeys.length < 2) {
      return { isGraph: false, vertices: [], edges: [], isDirected: false };
    }
    // Every property value must be an Array reference of primitives (or [node, weight] pairs)
    for (const k of propKeys) {
      const v = obj.properties[k];
      if (!v || v.kind !== "ref") return { isGraph: false, vertices: [], edges: [], isDirected: false };
      const arr = objectMap.get(v.objectId);
      if (!arr || arr.type !== "array" || !arr.items) {
        return { isGraph: false, vertices: [], edges: [], isDirected: false };
      }
      for (const neighbor of arr.items) {
        if (neighbor.kind === "primitive" && (neighbor.type === "string" || neighbor.type === "number")) {
          edges.push([k, neighbor.value]);
          edgeSet.add(`${k}->${neighbor.value}`);
        } else {
          return { isGraph: false, vertices: [], edges: [], isDirected: false };
        }
      }
      vertices.push(k);
    }
  } else if (obj.type === "map" && obj.entries && obj.entries.length >= 2) {
    for (const entry of obj.entries) {
      if (entry.key.kind !== "primitive") return { isGraph: false, vertices: [], edges: [], isDirected: false };
      const k = entry.key.value;
      const v = entry.value;
      if (!v || v.kind !== "ref") return { isGraph: false, vertices: [], edges: [], isDirected: false };
      const arr = objectMap.get(v.objectId);
      if (!arr || arr.type !== "array" || !arr.items) {
        return { isGraph: false, vertices: [], edges: [], isDirected: false };
      }
      for (const neighbor of arr.items) {
        if (neighbor.kind === "primitive" && (neighbor.type === "string" || neighbor.type === "number")) {
          edges.push([k, neighbor.value]);
          edgeSet.add(`${k}->${neighbor.value}`);
        } else {
          return { isGraph: false, vertices: [], edges: [], isDirected: false };
        }
      }
      vertices.push(k);
    }
  } else {
    return { isGraph: false, vertices: [], edges: [], isDirected: false };
  }

  // Must reference at least one vertex that also exists as a key to avoid misclassifying Map<string, string[]> (groupAnagrams)
  const vertexSet = new Set(vertices);
  if (edges.length === 0) return { isGraph: false, vertices: [], edges: [], isDirected: false };
  const allTargetsAreVertices = edges.every(([, to]) => vertexSet.has(to));
  if (!allTargetsAreVertices) return { isGraph: false, vertices: [], edges: [], isDirected: false };

  const isDirected = edges.some(([from, to]) => !edgeSet.has(`${to}->${from}`));
  return { isGraph: true, vertices, edges, isDirected };
}

function isMatrixArray(obj: ObjectSnapshot, objectMap: Map<string, ObjectSnapshot>): {
  isMatrix: boolean;
  rows: number;
  cols: number;
} {
  if (obj.type !== "array" || !obj.items || obj.items.length === 0) {
    return { isMatrix: false, rows: 0, cols: 0 };
  }
  let cols = -1;
  for (const rowRef of obj.items) {
    if (rowRef.kind !== "ref") return { isMatrix: false, rows: 0, cols: 0 };
    const rowObj = objectMap.get(rowRef.objectId);
    if (!rowObj || rowObj.type !== "array" || !rowObj.items || rowObj.items.length === 0) {
      return { isMatrix: false, rows: 0, cols: 0 };
    }
    if (cols === -1) cols = rowObj.items.length;
    else if (rowObj.items.length !== cols) return { isMatrix: false, rows: 0, cols: 0 };
    // Ensure cells are primitives
    if (!rowObj.items.every((c) => c.kind === "primitive")) {
      return { isMatrix: false, rows: 0, cols: 0 };
    }
  }
  return { isMatrix: cols > 0, rows: obj.items.length, cols };
}

function detectListCycle(
  startId: string,
  objectMap: Map<string, ObjectSnapshot>
): { orderedIds: string[]; hasCycle: boolean; cycleEntryId: string | null } {
  const orderedIds: string[] = [];
  const seen = new Set<string>();
  let currId: string | null = startId;

  while (currId && objectMap.has(currId)) {
    if (seen.has(currId)) {
      return { orderedIds, hasCycle: true, cycleEntryId: currId };
    }
    seen.add(currId);
    orderedIds.push(currId);
    const node: ObjectSnapshot = objectMap.get(currId)!;
    const nextProp: SerializedValue | undefined = node.properties.next;
    currId = nextProp && nextProp.kind === "ref" ? nextProp.objectId : null;
  }

  return { orderedIds, hasCycle: false, cycleEntryId: null };
}

function buildConnectedGroups(
  nodeIds: string[],
  refs: ReferenceSnapshot[],
  allowedProps: Set<string>
): string[][] {
  const nodeSet = new Set(nodeIds);
  const adj = new Map<string, Set<string>>();
  for (const id of nodeIds) adj.set(id, new Set());

  for (const r of refs) {
    if (!allowedProps.has(r.property)) continue;
    if (r.toObjectId && nodeSet.has(r.fromObjectId) && nodeSet.has(r.toObjectId)) {
      adj.get(r.fromObjectId)!.add(r.toObjectId);
      adj.get(r.toObjectId)!.add(r.fromObjectId);
    }
  }

  const visited = new Set<string>();
  const groups: string[][] = [];
  for (const id of nodeIds) {
    if (visited.has(id)) continue;
    const group: string[] = [];
    const stack = [id];
    visited.add(id);
    while (stack.length > 0) {
      const curr = stack.pop()!;
      group.push(curr);
      for (const next of adj.get(curr) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          stack.push(next);
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

/**
 * Deterministic structure detection engine.
 * Classifies data structures using real runtime object types, observed operation
 * histories, and object-reference topology — never guessing solely from variable names.
 */
export function detectStructures(
  steps: TraceStep[],
  activeStep: TraceStep
): StructureSnapshot[] {
  const objects = activeStep.objects ?? [];
  const refs = activeStep.references ?? [];
  const objectMap = new Map<string, ObjectSnapshot>();
  for (const o of objects) objectMap.set(o.id, o);

  const observedOps = collectObservedOperations(steps, activeStep.index);
  const structures: StructureSnapshot[] = [];
  const consumedObjectIds = new Set<string>();

  // Map variable name -> objectId for real pointer labels
  const varToObjectId = new Map<string, string>();
  const objectIdToVars = new Map<string, string[]>();
  for (const [varName, val] of Object.entries(activeStep.variables)) {
    const oid = getVarObjectId(val);
    if (oid) {
      varToObjectId.set(varName, oid);
      const list = objectIdToVars.get(oid) ?? [];
      list.push(varName);
      objectIdToVars.set(oid, list);
    }
  }

  // Track changed references on this exact step for arrow animations
  const changedRefs = (activeStep.mutations ?? [])
    .filter((m) => m.kind === "prop_write" && m.fromObjectId && m.property)
    .map((m) => ({
      fromObjectId: m.fromObjectId!,
      property: m.property!,
      previousToObjectId: m.previousToObjectId ?? null,
      toObjectId: m.toObjectId ?? null,
    }));

  // 1. Detect class-backed wrapper instances (e.g., class Stack, class Queue, class MinHeap)
  for (const obj of objects) {
    if (obj.type !== "object" || !obj.className) continue;
    const clsLower = obj.className.toLowerCase();
    const backingEntry = Object.entries(obj.properties).find(
      ([, v]) => v.kind === "ref" && objectMap.get(v.objectId)?.type === "array"
    );

    if (clsLower.includes("heap") || clsLower.includes("priorityqueue")) {
      if (backingEntry) {
        const arrId = (backingEntry[1] as Extract<SerializedValue, { kind: "ref" }>).objectId;
        const ownerNames = objectIdToVars.get(obj.id) ?? [obj.className];
        const ops = observedOps.get(arrId);
        structures.push({
          id: `heap:${obj.id}`,
          name: ownerNames[0],
          type: "heap",
          rootIds: [arrId],
          objectIds: [obj.id, arrId],
          pointers: { backing: arrId },
          confidence: "exact",
          metadata: { className: obj.className, lastOp: ops?.lastOp ?? null, backing: "array" },
        });
        consumedObjectIds.add(obj.id);
        consumedObjectIds.add(arrId);
        continue;
      }
    }

    if (clsLower.includes("stack") && backingEntry) {
      const arrId = (backingEntry[1] as Extract<SerializedValue, { kind: "ref" }>).objectId;
      const arrObj = objectMap.get(arrId)!;
      const ownerNames = objectIdToVars.get(obj.id) ?? [obj.className];
      const ops = observedOps.get(arrId);
      const topIdx = arrObj.items && arrObj.items.length > 0 ? arrObj.items.length - 1 : null;
      structures.push({
        id: `stack:${obj.id}`,
        name: ownerNames[0],
        type: "stack",
        rootIds: [arrId],
        objectIds: [obj.id, arrId],
        pointers: { top: topIdx },
        confidence: "exact",
        metadata: { backing: "array", className: obj.className, lastOp: ops?.lastOp ?? null },
      });
      consumedObjectIds.add(obj.id);
      consumedObjectIds.add(arrId);
      continue;
    }

    if (clsLower.includes("queue") && backingEntry) {
      const arrId = (backingEntry[1] as Extract<SerializedValue, { kind: "ref" }>).objectId;
      const arrObj = objectMap.get(arrId)!;
      const ownerNames = objectIdToVars.get(obj.id) ?? [obj.className];
      const ops = observedOps.get(arrId);
      const frontProp = obj.properties.front;
      const rearProp = obj.properties.rear;
      const isCircular = frontProp?.kind === "primitive" && rearProp?.kind === "primitive";
      const frontIdx = isCircular
        ? Number(frontProp.value)
        : arrObj.items && arrObj.items.length > 0
          ? 0
          : null;
      const rearIdx = isCircular
        ? Number(rearProp.value)
        : arrObj.items && arrObj.items.length > 0
          ? arrObj.items.length - 1
          : null;

      structures.push({
        id: `queue:${obj.id}`,
        name: ownerNames[0],
        type: "queue",
        rootIds: [arrId],
        objectIds: [obj.id, arrId],
        pointers: { front: frontIdx, rear: rearIdx },
        confidence: "exact",
        metadata: {
          backing: "array",
          className: obj.className,
          lastOp: ops?.lastOp ?? null,
          isCircularQueue: isCircular,
          frontIndex: frontIdx,
          rearIndex: rearIdx,
        },
      });
      consumedObjectIds.add(obj.id);
      consumedObjectIds.add(arrId);
    }
  }

  // 2. Detect Linked Lists from actual `linked-list-node` runtime objects & `next`/`prev` topology
  const listNodeIds = objects
    .filter((o) => o.type === "linked-list-node" && !consumedObjectIds.has(o.id))
    .map((o) => o.id);

  if (listNodeIds.length > 0) {
    const listGroups = buildConnectedGroups(
      listNodeIds,
      refs,
      new Set(["next", "prev", "previous"])
    );

    listGroups.forEach((group, gIdx) => {
      const groupSet = new Set(group);
      const incoming = new Map<string, number>();
      for (const id of group) incoming.set(id, 0);
      let isDoubly = false;

      for (const r of refs) {
        if (!groupSet.has(r.fromObjectId)) continue;
        if (r.property === "prev" || r.property === "previous") isDoubly = true;
        if (r.property === "next" && r.toObjectId && groupSet.has(r.toObjectId)) {
          incoming.set(r.toObjectId, (incoming.get(r.toObjectId) ?? 0) + 1);
        }
      }

      // Collect all variables pointing to any node in this component
      const pointers: Record<string, string | number | null> = {};
      for (const [varName, oid] of varToObjectId.entries()) {
        if (groupSet.has(oid)) {
          pointers[varName] = oid;
        }
      }
      // Also include explicit null pointer vars when they look like list pointers
      for (const [varName, val] of Object.entries(activeStep.variables)) {
        if (
          val.kind === "primitive" &&
          val.type === "null" &&
          /^(head|tail|prev|curr|current|next|slow|fast|node|p1|p2)$/i.test(varName)
        ) {
          pointers[varName] = null;
        }
      }

      // Pick roots: prefer head / prev / curr, then in-degree 0 nodes
      const zeroInDegree = group.filter((id) => (incoming.get(id) ?? 0) === 0);
      const rootIds: string[] = [];
      if (typeof pointers.head === "string" && groupSet.has(pointers.head)) {
        rootIds.push(pointers.head);
      }
      for (const z of zeroInDegree) {
        if (!rootIds.includes(z)) rootIds.push(z);
      }
      if (rootIds.length === 0) rootIds.push(group[0]);

      const primary = detectListCycle(rootIds[0], objectMap);
      const relevantChangedRefs = changedRefs.filter(
        (cr) => groupSet.has(cr.fromObjectId) && (cr.property === "next" || cr.property === "prev" || cr.property === "previous")
      );

      structures.push({
        id: `linked-list:${gIdx}:${rootIds[0]}`,
        name: pointers.head ? "head" : (Object.keys(pointers)[0] ?? `List ${gIdx + 1}`),
        type: "linked-list",
        rootIds,
        objectIds: group,
        pointers,
        confidence: "topology",
        metadata: {
          hasCycle: primary.hasCycle,
          cycleEntryId: primary.cycleEntryId,
          isDoubly,
          changedRefs: relevantChangedRefs,
        },
      });

      for (const id of group) consumedObjectIds.add(id);
    });
  }

  // 3. Detect Trees from actual `tree-node` runtime objects & `left`/`right` topology
  const treeNodeIds = objects
    .filter((o) => o.type === "tree-node" && !consumedObjectIds.has(o.id))
    .map((o) => o.id);

  if (treeNodeIds.length > 0) {
    const treeGroups = buildConnectedGroups(treeNodeIds, refs, new Set(["left", "right"]));

    // Build real traversal visited history across steps 0..activeStep.index
    const visitedIds: string[] = [];
    const visitedSet = new Set<string>();
    const end = Math.min(activeStep.index, steps.length - 1);
    for (let i = 0; i <= end; i++) {
      const s = steps[i];
      if (s.event === "call" || s.event === "line") {
        for (const [vn, v] of Object.entries(s.variables)) {
          if (/^(node|curr|current|root)$/i.test(vn)) {
            const oid = getVarObjectId(v);
            if (oid && !visitedSet.has(oid) && treeNodeIds.includes(oid)) {
              visitedSet.add(oid);
              visitedIds.push(oid);
            }
          }
        }
      }
    }

    treeGroups.forEach((group, gIdx) => {
      const groupSet = new Set(group);
      const incoming = new Map<string, number>();
      for (const id of group) incoming.set(id, 0);
      for (const r of refs) {
        if (
          (r.property === "left" || r.property === "right") &&
          groupSet.has(r.fromObjectId) &&
          r.toObjectId &&
          groupSet.has(r.toObjectId)
        ) {
          incoming.set(r.toObjectId, (incoming.get(r.toObjectId) ?? 0) + 1);
        }
      }

      const pointers: Record<string, string | number | null> = {};
      for (const [varName, oid] of varToObjectId.entries()) {
        if (groupSet.has(oid)) pointers[varName] = oid;
      }

      const zeroIn = group.filter((id) => (incoming.get(id) ?? 0) === 0);
      const rootIds = zeroIn.length > 0 ? zeroIn : [group[0]];
      const activeNodeId =
        typeof pointers.node === "string"
          ? pointers.node
          : typeof pointers.curr === "string"
            ? pointers.curr
            : typeof pointers.current === "string"
              ? pointers.current
              : rootIds[0];

      structures.push({
        id: `tree:${gIdx}:${rootIds[0]}`,
        name: pointers.root ? "root" : (Object.keys(pointers)[0] ?? `Tree ${gIdx + 1}`),
        type: "tree",
        rootIds,
        objectIds: group,
        pointers,
        confidence: "topology",
        metadata: {
          visitedIds: visitedIds.filter((id) => groupSet.has(id)),
          traversalOrder: visitedIds.filter((id) => groupSet.has(id)),
          activeNodeId,
        },
      });
      for (const id of group) consumedObjectIds.add(id);
    });
  }

  // 4. Detect Graphs from actual adjacency list topology (Object or Map where values are arrays of vertices)
  for (const obj of objects) {
    if (consumedObjectIds.has(obj.id)) continue;
    if (obj.type !== "object" && obj.type !== "map") continue;
    const adjInfo = inspectAdjacencyObject(obj, objectMap);
    if (!adjInfo.isGraph) continue;

    // Look for real visited Set & frontier queue/stack referencing vertices of this graph
    const vertexSet = new Set(adjInfo.vertices);
    const visitedIds: string[] = [];
    for (const [varName, val] of Object.entries(activeStep.variables)) {
      void varName;
      if (val.kind === "set" && val.items.length > 0) {
        const matches = val.items
          .map(getPrimitiveString)
          .filter((x): x is string => x !== null && vertexSet.has(x));
        if (matches.length > 0) {
          for (const m of matches) if (!visitedIds.includes(m)) visitedIds.push(m);
        }
      }
    }

    let frontierIds: string[] = [];
    let frontierKind: "queue" | "stack" | null = null;
    for (const [varName, val] of Object.entries(activeStep.variables)) {
      if (val.kind !== "array") continue;
      const oid = val.objectId;
      const ops = (oid ? observedOps.get(oid) : undefined) ?? observedOps.get(`name:${varName}`);
      if (!ops) continue;
      if (ops.hasShift && !frontierKind) {
        frontierKind = "queue";
        frontierIds = val.items.map(getPrimitiveString).filter((x): x is string => x !== null && vertexSet.has(x));
      } else if (ops.hasPop && !frontierKind) {
        frontierKind = "stack";
        frontierIds = val.items.map(getPrimitiveString).filter((x): x is string => x !== null && vertexSet.has(x));
      }
    }

    const activeVertex =
      Object.values(activeStep.variables)
        .map(getPrimitiveString)
        .find((v) => v !== null && vertexSet.has(v)) ?? null;

    const ownerNames = objectIdToVars.get(obj.id) ?? ["graph"];
    structures.push({
      id: `graph:${obj.id}`,
      name: ownerNames[0],
      type: "graph",
      rootIds: [obj.id],
      objectIds: [obj.id],
      pointers: activeVertex ? { current: activeVertex } : {},
      confidence: "topology",
      metadata: {
        isDirected: adjInfo.isDirected,
        visitedIds,
        frontierIds,
        frontierKind,
        activeNodeId: activeVertex,
      },
    });
    consumedObjectIds.add(obj.id);
    // Mark backing adjacency arrays consumed so they don't spam the canvas
    if (obj.type === "object") {
      for (const v of Object.values(obj.properties)) {
        if (v.kind === "ref") consumedObjectIds.add(v.objectId);
      }
    } else if (obj.entries) {
      for (const e of obj.entries) {
        if (e.value.kind === "ref") consumedObjectIds.add(e.value.objectId);
      }
    }
  }

  // Keep reference helper alive for future map-only detection extensions
  void isGraphAdjacencyMap;

  // 5. Detect Matrix / Stack / Queue / Plain Array strictly from topology & observed operations
  for (const [varName, val] of Object.entries(activeStep.variables)) {
    if (val.kind !== "array") continue;
    const oid = val.objectId;
    if (oid && consumedObjectIds.has(oid)) continue;

    const obj = oid ? objectMap.get(oid) : undefined;
    if (obj) {
      const mat = isMatrixArray(obj, objectMap);
      if (mat.isMatrix) {
        const ptrs: Record<string, string | number | null> = {};
        for (const [pn, pv] of Object.entries(activeStep.variables)) {
          if (pv.kind !== "primitive" || pv.type !== "number") continue;
          const idx = Number(pv.value);
          if (!Number.isInteger(idx) || idx < 0) continue;
          if (/^(r|row|i)$/i.test(pn) && idx < mat.rows) ptrs[pn] = idx;
          if (/^(c|col|j)$/i.test(pn) && idx < mat.cols) ptrs[pn] = idx;
        }
        structures.push({
          id: `matrix:${oid || varName}`,
          name: varName,
          type: "matrix",
          rootIds: oid ? [oid] : [],
          objectIds: oid ? [oid] : [],
          pointers: ptrs,
          confidence: "topology",
          metadata: { dimensions: { rows: mat.rows, cols: mat.cols } },
        });
        if (oid) consumedObjectIds.add(oid);
        continue;
      }
    }

    const ops = (oid ? observedOps.get(oid) : undefined) ?? observedOps.get(`name:${varName}`);
    const isQueueByOps = Boolean(ops && (ops.hasShift || ops.hasUnshift));
    const isStackByOps = Boolean(ops && !isQueueByOps && (ops.hasPush || ops.hasPop) && !ops.hasRandomWrite);

    if (isQueueByOps) {
      structures.push({
        id: `queue:${oid || varName}`,
        name: varName,
        type: "queue",
        rootIds: oid ? [oid] : [],
        objectIds: oid ? [oid] : [],
        pointers: {
          front: val.length > 0 ? 0 : null,
          rear: val.length > 0 ? val.length - 1 : null,
        },
        confidence: "operations",
        metadata: {
          backing: "array",
          lastOp: ops?.lastOp ?? null,
          frontIndex: val.length > 0 ? 0 : null,
          rearIndex: val.length > 0 ? val.length - 1 : null,
        },
      });
    } else if (isStackByOps) {
      structures.push({
        id: `stack:${oid || varName}`,
        name: varName,
        type: "stack",
        rootIds: oid ? [oid] : [],
        objectIds: oid ? [oid] : [],
        pointers: { top: val.length > 0 ? val.length - 1 : null },
        confidence: "operations",
        metadata: {
          backing: "array",
          lastOp: ops?.lastOp ?? null,
        },
      });
    } else {
      structures.push({
        id: `array:${oid || varName}`,
        name: varName,
        type: "array",
        rootIds: oid ? [oid] : [],
        objectIds: oid ? [oid] : [],
        pointers: {},
        confidence: "exact",
      });
    }
    if (oid) consumedObjectIds.add(oid);
  }

  // 6. Sets & Maps (skipping Maps already claimed as Graphs)
  for (const [varName, val] of Object.entries(activeStep.variables)) {
    const oid = getVarObjectId(val);
    if (oid && consumedObjectIds.has(oid)) continue;
    if (val.kind === "set") {
      structures.push({
        id: `set:${oid || varName}`,
        name: varName,
        type: "set",
        rootIds: oid ? [oid] : [],
        objectIds: oid ? [oid] : [],
        pointers: {},
        confidence: "exact",
      });
      if (oid) consumedObjectIds.add(oid);
    } else if (val.kind === "map") {
      structures.push({
        id: `hashmap:${oid || varName}`,
        name: varName,
        type: "hashmap",
        rootIds: oid ? [oid] : [],
        objectIds: oid ? [oid] : [],
        pointers: {},
        confidence: "exact",
      });
      if (oid) consumedObjectIds.add(oid);
    }
  }

  // 7. Ambiguous plain objects / class instances → fallback Object Graph (never misclassified!)
  for (const [varName, val] of Object.entries(activeStep.variables)) {
    if (val.kind !== "object") continue;
    const oid = val.objectId;
    if (oid && consumedObjectIds.has(oid)) continue;
    structures.push({
      id: `object-graph:${oid || varName}`,
      name: varName,
      type: "object-graph",
      rootIds: oid ? [oid] : [],
      objectIds: oid ? [oid] : [],
      pointers: {},
      confidence: "fallback",
      metadata: { className: val.typeName ?? null },
    });
    if (oid) consumedObjectIds.add(oid);
  }

  return structures;
}
