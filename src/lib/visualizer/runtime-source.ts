/**
 * Self-contained JavaScript runtime collector string executed INSIDE the isolated
 * sandbox (browser opaque-origin iframe Web Worker or Vitest Node vm context).
 *
 * Uses ES2019+ syntax with zero external dependencies, stable WeakMap object IDs,
 * canonical normalized object/reference snapshots, and strictly bounded serialization.
 */
export const TRACE_RUNTIME_FACTORY_SOURCE = `
function __createDayflowTracer(limits) {
  var maxSteps = (limits && limits.maxSteps) || 500;
  var maxCallDepth = (limits && limits.maxCallDepth) || 64;
  var timeoutMs = (limits && limits.timeoutMs) || 2500;
  var maxArrayPreview = (limits && limits.maxArrayPreview) || 60;
  var maxCollectionPreview = (limits && limits.maxCollectionPreview) || 60;
  var maxObjectKeys = (limits && limits.maxObjectKeys) || 30;
  var maxObjectSnapshots = (limits && limits.maxObjectSnapshots) || 80;
  var maxStringLength = (limits && limits.maxStringLength) || 200;
  var maxDepth = (limits && limits.maxDepth) || 5;

  var startTime = Date.now();
  var deadline = startTime + timeoutMs;
  var guardTicks = 0;
  var steps = [];
  var callStack = [];
  var logs = [];
  var pendingAccesses = [];
  var pendingMutations = [];
  var truncated = false;

  // Stable object identity tracking (never alters user objects)
  var objectIds = new WeakMap();
  var nextObjectId = 1;

  function isTrackableObject(val) {
    return val !== null && typeof val === "object";
  }

  function getObjectId(val) {
    if (!isTrackableObject(val)) return null;
    var existing = objectIds.get(val);
    if (existing) return existing;
    var id = "obj_" + (nextObjectId++);
    objectIds.set(val, id);
    return id;
  }

  function peekObjectId(val) {
    if (!isTrackableObject(val)) return null;
    return objectIds.get(val) || null;
  }

  function getClassName(val) {
    if (!isTrackableObject(val)) return null;
    if (Array.isArray(val)) return "Array";
    if (val instanceof Set) return "Set";
    if (val instanceof Map) return "Map";
    try {
      var proto = Object.getPrototypeOf(val);
      if (proto && proto.constructor && typeof proto.constructor.name === "string") {
        var name = proto.constructor.name;
        return name && name !== "Object" ? name : null;
      }
    } catch (_e) {}
    return null;
  }

  function classifyObjectType(val) {
    if (Array.isArray(val)) return "array";
    if (val instanceof Set) return "set";
    if (val instanceof Map) return "map";
    var cls = getClassName(val) || "";
    var hasNext = Object.prototype.hasOwnProperty.call(val, "next");
    var hasPrev = Object.prototype.hasOwnProperty.call(val, "prev") || Object.prototype.hasOwnProperty.call(val, "previous");
    var hasLeft = Object.prototype.hasOwnProperty.call(val, "left");
    var hasRight = Object.prototype.hasOwnProperty.call(val, "right");
    var hasVal =
      Object.prototype.hasOwnProperty.call(val, "val") ||
      Object.prototype.hasOwnProperty.call(val, "value") ||
      Object.prototype.hasOwnProperty.call(val, "data") ||
      Object.prototype.hasOwnProperty.call(val, "key");

    if ((hasLeft || hasRight) && (hasVal || /tree/i.test(cls)) && !hasNext) {
      return "tree-node";
    }
    if ((hasNext || hasPrev) && (hasVal || /list|node/i.test(cls))) {
      return "linked-list-node";
    }
    if (/treenode/i.test(cls)) return "tree-node";
    if (/listnode/i.test(cls)) return "linked-list-node";
    return "object";
  }

  function previewObject(val) {
    if (Array.isArray(val)) return "Array(" + val.length + ")";
    if (val instanceof Set) return "Set(" + val.size + ")";
    if (val instanceof Map) return "Map(" + val.size + ")";
    var cls = getClassName(val);
    var v = val.val !== undefined ? val.val : (val.value !== undefined ? val.value : val.data);
    if (v !== undefined && (v === null || typeof v !== "object")) {
      return (cls || "Node") + "(" + String(v) + ")";
    }
    return cls || "Object";
  }

  function serializePrimitive(val) {
    if (val === null) return { kind: "primitive", type: "null", value: "null" };
    if (val === undefined) return { kind: "primitive", type: "undefined", value: "undefined" };
    var t = typeof val;
    if (t === "number") {
      return { kind: "primitive", type: "number", value: Object.is(val, -0) ? "-0" : String(val) };
    }
    if (t === "boolean") {
      return { kind: "primitive", type: "boolean", value: String(val) };
    }
    if (t === "string") {
      var s = val.length > maxStringLength ? val.slice(0, maxStringLength) + "..." : val;
      return { kind: "primitive", type: "string", value: s };
    }
    if (t === "bigint") {
      return { kind: "primitive", type: "bigint", value: val.toString() + "n" };
    }
    if (t === "symbol") {
      return { kind: "primitive", type: "symbol", value: val.toString() };
    }
    if (t === "function") {
      return { kind: "function", name: val.name || "anonymous" };
    }
    return null;
  }

  function serialize(val, depth, seen) {
    var prim = serializePrimitive(val);
    if (prim) return prim;

    var objId = getObjectId(val);
    if (depth >= maxDepth) {
      return { kind: "primitive", type: "string", value: previewObject(val) };
    }

    if (!seen) seen = new WeakSet();
    if (seen.has(val)) return { kind: "circular", objectId: objId || undefined };
    seen.add(val);

    try {
      if (Array.isArray(val)) {
        var arrItems = [];
        var len = Math.min(val.length, maxArrayPreview);
        for (var i = 0; i < len; i++) {
          arrItems.push(serialize(val[i], depth + 1, seen));
        }
        return {
          kind: "array",
          length: val.length,
          items: arrItems,
          truncated: val.length > maxArrayPreview,
          objectId: objId || undefined,
        };
      }

      if (val instanceof Set) {
        var setItems = [];
        var sIdx = 0;
        var it = val.values();
        var next = it.next();
        while (!next.done && sIdx < maxCollectionPreview) {
          setItems.push(serialize(next.value, depth + 1, seen));
          sIdx++;
          next = it.next();
        }
        return {
          kind: "set",
          size: val.size,
          items: setItems,
          truncated: val.size > maxCollectionPreview,
          objectId: objId || undefined,
        };
      }

      if (val instanceof Map) {
        var mapEntries = [];
        var mIdx = 0;
        var mit = val.entries();
        var mnext = mit.next();
        while (!mnext.done && mIdx < maxCollectionPreview) {
          mapEntries.push({
            key: serialize(mnext.value[0], depth + 1, seen),
            value: serialize(mnext.value[1], depth + 1, seen),
          });
          mIdx++;
          mnext = mit.next();
        }
        return {
          kind: "map",
          size: val.size,
          entries: mapEntries,
          truncated: val.size > maxCollectionPreview,
          objectId: objId || undefined,
        };
      }

      var keys = Object.keys(val);
      var objEntries = [];
      var kLen = Math.min(keys.length, maxObjectKeys);
      for (var k = 0; k < kLen; k++) {
        var key = keys[k];
        objEntries.push({
          key: key,
          value: serialize(val[key], depth + 1, seen),
        });
      }
      var clsName = getClassName(val);
      return {
        kind: "object",
        keys: keys.length,
        entries: objEntries,
        truncated: keys.length > maxObjectKeys,
        objectId: objId || undefined,
        typeName: clsName || undefined,
      };
    } catch (_e) {
      return { kind: "primitive", type: "string", value: "[Unserializable]" };
    } finally {
      seen.delete(val);
    }
  }

  /**
   * Produces a normalized, cycle-safe heap snapshot (objects[] + references[])
   * from all values currently reachable via scope variables.
   */
  function captureHeapGraph(rawScope) {
    var objects = [];
    var references = [];
    if (!rawScope || typeof rawScope !== "object") {
      return { objects: objects, references: references };
    }

    var visited = new Set();
    var queue = [];

    function enqueue(val) {
      if (!isTrackableObject(val)) return null;
      var id = getObjectId(val);
      if (!visited.has(id) && visited.size < maxObjectSnapshots) {
        visited.add(id);
        queue.push(val);
      }
      return id;
    }

    function toRefOrPrimitive(val) {
      var prim = serializePrimitive(val);
      if (prim) return prim;
      var targetId = enqueue(val);
      return {
        kind: "ref",
        objectId: targetId,
        typeName: getClassName(val) || (Array.isArray(val) ? "Array" : "Object"),
        preview: previewObject(val),
      };
    }

    var scopeKeys = Object.keys(rawScope);
    for (var s = 0; s < scopeKeys.length; s++) {
      enqueue(rawScope[scopeKeys[s]]);
    }

    var qi = 0;
    while (qi < queue.length && objects.length < maxObjectSnapshots) {
      var curr = queue[qi++];
      var currId = getObjectId(curr);
      var objType = classifyObjectType(curr);
      var clsName = getClassName(curr);
      var snap = {
        id: currId,
        type: objType,
        className: clsName,
        properties: {},
      };

      try {
        if (Array.isArray(curr)) {
          snap.length = curr.length;
          snap.truncated = curr.length > maxArrayPreview;
          snap.items = [];
          var aLen = Math.min(curr.length, maxArrayPreview);
          for (var ai = 0; ai < aLen; ai++) {
            var itemVal = curr[ai];
            var itemSer = toRefOrPrimitive(itemVal);
            snap.items.push(itemSer);
            if (itemSer && itemSer.kind === "ref") {
              references.push({
                fromObjectId: currId,
                property: String(ai),
                toObjectId: itemSer.objectId,
              });
            }
          }
        } else if (curr instanceof Set) {
          snap.size = curr.size;
          snap.truncated = curr.size > maxCollectionPreview;
          snap.items = [];
          var sit = curr.values();
          var sn = sit.next();
          var si = 0;
          while (!sn.done && si < maxCollectionPreview) {
            var sv = toRefOrPrimitive(sn.value);
            snap.items.push(sv);
            if (sv && sv.kind === "ref") {
              references.push({
                fromObjectId: currId,
                property: String(si),
                toObjectId: sv.objectId,
              });
            }
            si++;
            sn = sit.next();
          }
        } else if (curr instanceof Map) {
          snap.size = curr.size;
          snap.truncated = curr.size > maxCollectionPreview;
          snap.entries = [];
          var mit = curr.entries();
          var mn = mit.next();
          var mi = 0;
          while (!mn.done && mi < maxCollectionPreview) {
            var mk = toRefOrPrimitive(mn.value[0]);
            var mv = toRefOrPrimitive(mn.value[1]);
            snap.entries.push({ key: mk, value: mv });
            if (mv && mv.kind === "ref") {
              references.push({
                fromObjectId: currId,
                property: formatShort(mk),
                toObjectId: mv.objectId,
              });
            }
            mi++;
            mn = mit.next();
          }
        } else {
          var propKeys = Object.keys(curr);
          snap.truncated = propKeys.length > maxObjectKeys;
          var pLen = Math.min(propKeys.length, maxObjectKeys);
          for (var pi = 0; pi < pLen; pi++) {
            var pk = propKeys[pi];
            var pv = curr[pk];
            var pvSer = toRefOrPrimitive(pv);
            snap.properties[pk] = pvSer;
            if (pvSer && pvSer.kind === "ref") {
              references.push({
                fromObjectId: currId,
                property: pk,
                toObjectId: pvSer.objectId,
              });
            } else if (pv === null && (pk === "next" || pk === "prev" || pk === "previous" || pk === "left" || pk === "right")) {
              references.push({
                fromObjectId: currId,
                property: pk,
                toObjectId: null,
              });
            }
          }
        }
      } catch (_e) {
        // Skip unreadable getter properties safely
      }

      objects.push(snap);
    }

    return { objects: objects, references: references };
  }

  function formatShort(ser) {
    if (!ser) return "undefined";
    if (ser.kind === "primitive") return ser.type === "string" ? '"' + ser.value + '"' : ser.value;
    if (ser.kind === "ref") return ser.preview || ser.typeName;
    if (ser.kind === "array") return "Array(" + ser.length + ")";
    if (ser.kind === "set") return "Set(" + ser.size + ")";
    if (ser.kind === "map") return "Map(" + ser.size + ")";
    if (ser.kind === "object") return (ser.typeName || "Object") + "{" + ser.keys + "}";
    if (ser.kind === "function") return "[fn " + ser.name + "]";
    return "[Circular]";
  }

  function readScopeRaw(scopeFn) {
    if (typeof scopeFn !== "function") return {};
    try {
      var raw = scopeFn();
      if (raw && typeof raw === "object") return raw;
    } catch (_e) {}
    return {};
  }

  function snapshotVarsFromRaw(raw) {
    var vars = {};
    var keys = Object.keys(raw);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      vars[k] = serialize(raw[k], 0);
    }
    return vars;
  }

  function pushStep(line, event, fnName, description, loopIteration, branchTaken, scopeFn, returnVal, operation) {
    if (steps.length >= maxSteps) {
      truncated = true;
      var stepErr = new Error("Trace step limit exceeded (" + maxSteps + " steps). Simplify the input or algorithm.");
      stepErr.__dfType = "step_limit";
      throw stepErr;
    }
    if (Date.now() > deadline) {
      var tErr = new Error("Execution timed out after " + timeoutMs + "ms.");
      tErr.__dfType = "timeout";
      throw tErr;
    }
    var accesses = pendingAccesses.length > 0 ? pendingAccesses.slice(-8) : [];
    pendingAccesses = [];
    var mutations = pendingMutations.length > 0 ? pendingMutations.slice(-8) : [];
    pendingMutations = [];

    var rawScope = readScopeRaw(scopeFn);
    var heap = captureHeapGraph(rawScope);

    var step = {
      index: steps.length,
      line: line,
      event: event,
      functionName: fnName || (callStack.length > 0 ? callStack[callStack.length - 1] : "global"),
      description: description || "",
      loopIteration: typeof loopIteration === "number" ? loopIteration : null,
      branchTaken: typeof branchTaken === "boolean" ? branchTaken : null,
      variables: snapshotVarsFromRaw(rawScope),
      callStack: callStack.slice(),
      returnValue: returnVal !== undefined ? serialize(returnVal, 0) : null,
      operation: operation || null,
      arrayAccesses: accesses,
      objects: heap.objects,
      references: heap.references,
      mutations: mutations,
      logs: logs.slice(-20),
    };
    steps.push(step);
  }

  return {
    guard: function (line) {
      guardTicks++;
      if (guardTicks > maxSteps * 40) {
        var gErr = new Error("Execution aborted: too many loop/function iterations.");
        gErr.__dfType = "step_limit";
        throw gErr;
      }
      if ((guardTicks & 63) === 0 && Date.now() > deadline) {
        var tErr = new Error("Execution timed out after " + timeoutMs + "ms.");
        tErr.__dfType = "timeout";
        throw tErr;
      }
      return line;
    },
    get: function (target, targetName, key) {
      var val = target[key];
      if ((Array.isArray(target) || typeof target === "string") && typeof key === "number" && Number.isInteger(key) && key >= 0 && key < target.length) {
        pendingAccesses.push({
          target: targetName,
          index: key,
          value: serialize(val, 0),
        });
      }
      return val;
    },
    setProp: function (target, targetName, prop, value, line, loopIteration, scopeFn) {
      var targetId = isTrackableObject(target) ? getObjectId(target) : null;
      var propStr = String(prop);
      var prevRaw;
      try {
        prevRaw = target[prop];
      } catch (_e) {
        prevRaw = undefined;
      }
      var prevObjId = peekObjectId(prevRaw);
      var beforeSer = serialize(prevRaw, 0);

      // Perform the actual property/index assignment
      target[prop] = value;

      var newObjId = isTrackableObject(value) ? getObjectId(value) : null;
      var afterSer = serialize(value, 0);
      var isArrWrite = Array.isArray(target);
      var kind = isArrWrite ? "array_write" : "prop_write";

      var summary = isArrWrite
        ? targetName + "[" + propStr + "] = " + formatShort(afterSer)
        : targetName + "." + propStr + " = " + formatShort(afterSer);

      pendingMutations.push({
        kind: kind,
        objectId: targetId,
        targetName: targetName,
        property: propStr,
        before: beforeSer,
        after: afterSer,
        fromObjectId: targetId,
        previousToObjectId: prevObjId,
        toObjectId: newObjId,
      });

      var operation = {
        kind: kind,
        target: targetName,
        key: { kind: "primitive", type: isArrWrite ? "number" : "string", value: propStr },
        value: afterSer,
        result: afterSer,
        before: beforeSer,
        after: afterSer,
        summary: summary,
      };

      pushStep(line, "operation", null, summary, loopIteration, null, scopeFn, undefined, operation);
      return value;
    },
    op: function (target, targetName, method, args, line, loopIteration, scopeFn) {
      if (!target || typeof target[method] !== "function") {
        return target[method].apply(target, args);
      }

      var isSet = target instanceof Set && (method === "add" || method === "has" || method === "delete");
      var isMap = target instanceof Map && (method === "set" || method === "get" || method === "has" || method === "delete");
      var isArr = Array.isArray(target) && (method === "push" || method === "pop" || method === "shift" || method === "unshift");

      if (!isSet && !isMap && !isArr) {
        return target[method].apply(target, args);
      }

      var targetId = getObjectId(target);
      var before = serialize(target, 0);
      var result = target[method].apply(target, args);
      var after = serialize(target, 0);

      var kind = isSet ? ("set_" + method) : isMap ? ("map_" + method) : ("array_" + method);
      var serArg0 = args.length > 0 ? serialize(args[0], 0) : null;
      var serArg1 = args.length > 1 ? serialize(args[1], 0) : null;
      var serRes = serialize(result, 0);

      var summary = targetName + "." + method + "(" + (args.length > 0 ? formatShort(serArg0) : "") + (args.length > 1 ? ", " + formatShort(serArg1) : "") + ")";
      if (method === "has" || method === "get" || method === "delete" || method === "pop" || method === "shift") {
        summary += " -> " + formatShort(serRes);
      }

      if (
        kind === "array_push" ||
        kind === "array_pop" ||
        kind === "array_shift" ||
        kind === "array_unshift" ||
        kind === "set_add" ||
        kind === "set_delete" ||
        kind === "map_set" ||
        kind === "map_delete"
      ) {
        pendingMutations.push({
          kind: kind,
          objectId: targetId,
          targetName: targetName,
          before: before,
          after: after,
          toObjectId: isArr && args.length > 0 ? peekObjectId(args[0]) : null,
        });
      }

      var operation = {
        kind: kind,
        target: targetName,
        key: isArr ? null : serArg0,
        value: isMap && method === "set" ? serArg1 : (isArr ? serArg0 : null),
        result: serRes,
        before: before,
        after: after,
        summary: summary,
      };

      pushStep(line, "operation", null, summary, loopIteration, null, scopeFn, undefined, operation);
      return result;
    },
    construct: function (className, instance, line, loopIteration, scopeFn) {
      if (isTrackableObject(instance)) {
        var id = getObjectId(instance);
        pendingMutations.push({
          kind: "create",
          objectId: id,
          targetName: className || "Object",
          after: serialize(instance, 0),
        });
      }
      return instance;
    },
    enter: function (fnName, line, scopeFn) {
      if (callStack.length >= maxCallDepth) {
        var dErr = new Error("Maximum call depth exceeded (" + maxCallDepth + ").");
        dErr.__dfType = "runtime";
        throw dErr;
      }
      callStack.push(fnName || "anonymous");
      pushStep(line, "call", fnName || "anonymous", "Entered " + (fnName || "anonymous") + "()", null, null, scopeFn);
    },
    exit: function (fnName, line, value, scopeFn) {
      pushStep(line, "return", fnName || "anonymous", "Returned from " + (fnName || "anonymous") + "()", null, null, scopeFn, value);
      if (callStack.length > 0) callStack.pop();
      return value;
    },
    popCall: function () {
      if (callStack.length > 0) callStack.pop();
    },
    step: function (line, event, description, loopIteration, scopeFn) {
      pushStep(line, event || "line", null, description || ("Executing line " + line), loopIteration, null, scopeFn);
    },
    cond: function (result, line, label, loopIteration, scopeFn) {
      var taken = Boolean(result);
      pushStep(
        line,
        "branch",
        null,
        (label ? "Condition (" + label + ")" : "Condition") + " evaluated to " + taken,
        loopIteration,
        taken,
        scopeFn
      );
      return result;
    },
    log: function () {
      var parts = [];
      for (var i = 0; i < arguments.length; i++) {
        var v = arguments[i];
        if (typeof v === "string") parts.push(v);
        else {
          try {
            parts.push(JSON.stringify(v));
          } catch (_e) {
            parts.push(String(v));
          }
        }
      }
      var msg = parts.join(" ");
      if (msg.length > 300) msg = msg.slice(0, 300) + "...";
      if (logs.length < 100) logs.push(msg);
      return msg;
    },
    serialize: function (val) {
      return serialize(val, 0);
    },
    finish: function (output, error, errorType) {
      return {
        ok: !error,
        steps: steps,
        output: error ? null : serialize(output, 0),
        logs: logs,
        error: error ? String(error) : null,
        errorType: errorType || null,
        language: "javascript",
        durationMs: Math.max(0, Date.now() - startTime),
        truncated: truncated,
      };
    },
    buildArgs: function (rawArgs, adapters, ListNodeCtor, TreeNodeCtor) {
      if (!Array.isArray(rawArgs) || !Array.isArray(adapters)) return rawArgs;
      function buildList(arr, doubly) {
        if (!Array.isArray(arr) || arr.length === 0) return null;
        var head = new ListNodeCtor(arr[0], null);
        getObjectId(head);
        var curr = head;
        for (var i = 1; i < arr.length; i++) {
          var node = new ListNodeCtor(arr[i], null);
          getObjectId(node);
          if (doubly) node.prev = curr;
          curr.next = node;
          curr = node;
        }
        return head;
      }
      function buildTree(arr) {
        if (!Array.isArray(arr) || arr.length === 0 || arr[0] === null || arr[0] === undefined) return null;
        var root = new TreeNodeCtor(arr[0], null, null);
        getObjectId(root);
        var q = [root];
        var i = 1;
        while (q.length > 0 && i < arr.length) {
          var node = q.shift();
          if (i < arr.length && arr[i] !== null && arr[i] !== undefined) {
            node.left = new TreeNodeCtor(arr[i], null, null);
            getObjectId(node.left);
            q.push(node.left);
          }
          i++;
          if (i < arr.length && arr[i] !== null && arr[i] !== undefined) {
            node.right = new TreeNodeCtor(arr[i], null, null);
            getObjectId(node.right);
            q.push(node.right);
          }
          i++;
        }
        return root;
      }
      return rawArgs.map(function (arg, idx) {
        var kind = adapters[idx] || "raw";
        if (kind === "linked-list") return buildList(arg, false);
        if (kind === "doubly-linked-list") return buildList(arg, true);
        if (kind === "binary-tree") return buildTree(arg);
        return arg;
      });
    },
  };
}
`;
