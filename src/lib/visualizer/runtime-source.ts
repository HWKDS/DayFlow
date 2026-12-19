/**
 * Self-contained JavaScript runtime collector string executed INSIDE the isolated
 * sandbox (browser opaque-origin iframe Web Worker or Vitest Node vm context).
 *
 * Uses ES2019+ syntax with zero external dependencies and strictly bounded serialization.
 */
export const TRACE_RUNTIME_FACTORY_SOURCE = `
function __createDayflowTracer(limits) {
  var maxSteps = (limits && limits.maxSteps) || 500;
  var maxCallDepth = (limits && limits.maxCallDepth) || 64;
  var timeoutMs = (limits && limits.timeoutMs) || 2500;
  var maxArrayPreview = (limits && limits.maxArrayPreview) || 60;
  var maxCollectionPreview = (limits && limits.maxCollectionPreview) || 60;
  var maxObjectKeys = (limits && limits.maxObjectKeys) || 30;
  var maxStringLength = (limits && limits.maxStringLength) || 200;
  var maxDepth = (limits && limits.maxDepth) || 4;

  var startTime = Date.now();
  var deadline = startTime + timeoutMs;
  var guardTicks = 0;
  var steps = [];
  var callStack = [];
  var logs = [];
  var pendingAccesses = [];
  var truncated = false;

  function serialize(val, depth, seen) {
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

    if (depth >= maxDepth) {
      return { kind: "primitive", type: "string", value: "[Max depth]" };
    }

    if (!seen) seen = new WeakSet();
    if (seen.has(val)) return { kind: "circular" };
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
      return {
        kind: "object",
        keys: keys.length,
        entries: objEntries,
        truncated: keys.length > maxObjectKeys,
      };
    } catch (_e) {
      return { kind: "primitive", type: "string", value: "[Unserializable]" };
    } finally {
      seen.delete(val);
    }
  }

  function formatShort(ser) {
    if (!ser) return "undefined";
    if (ser.kind === "primitive") return ser.type === "string" ? '"' + ser.value + '"' : ser.value;
    if (ser.kind === "array") return "Array(" + ser.length + ")";
    if (ser.kind === "set") return "Set(" + ser.size + ")";
    if (ser.kind === "map") return "Map(" + ser.size + ")";
    if (ser.kind === "object") return "Object{" + ser.keys + "}";
    if (ser.kind === "function") return "[fn " + ser.name + "]";
    return "[Circular]";
  }

  function snapshotVars(scopeFn) {
    var vars = {};
    if (typeof scopeFn !== "function") return vars;
    try {
      var raw = scopeFn();
      if (raw && typeof raw === "object") {
        var keys = Object.keys(raw);
        for (var i = 0; i < keys.length; i++) {
          var k = keys[i];
          vars[k] = serialize(raw[k], 0);
        }
      }
    } catch (_e) {
      // Ignore TDZ reads before declaration completes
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
    var accesses = pendingAccesses.length > 0 ? pendingAccesses.slice(-6) : [];
    pendingAccesses = [];

    var step = {
      index: steps.length,
      line: line,
      event: event,
      functionName: fnName || (callStack.length > 0 ? callStack[callStack.length - 1] : "global"),
      description: description || "",
      loopIteration: typeof loopIteration === "number" ? loopIteration : null,
      branchTaken: typeof branchTaken === "boolean" ? branchTaken : null,
      variables: snapshotVars(scopeFn),
      callStack: callStack.slice(),
      returnValue: returnVal !== undefined ? serialize(returnVal, 0) : null,
      operation: operation || null,
      arrayAccesses: accesses,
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
        durationMs: Math.max(0, Date.now() - startTime),
        truncated: truncated,
      };
    },
  };
}
`;
