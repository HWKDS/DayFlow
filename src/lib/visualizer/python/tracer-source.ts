/**
 * Self-contained CPython `sys.settrace` execution & reference tracer.
 * Runs inside a dedicated Pyodide Web Worker in the browser (never on the Next.js server).
 * Emits the exact shared DAYFLOW `TraceResult` JSON schema.
 */
export const PYTHON_TRACER_SOURCE = String.raw`
import sys, json, time, io, math, heapq
from collections import deque, Counter, defaultdict
from typing import List, Optional, Dict, Set, Tuple, Any

class _DfDefaultListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next

_DfDefaultListNode.__name__ = "ListNode"

class _DfDefaultTreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right

_DfDefaultTreeNode.__name__ = "TreeNode"

def __df_run(user_code, entry_class, entry_fn, raw_args_json, adapters_json, limits_json):
    limits = json.loads(limits_json)
    raw_args = json.loads(raw_args_json)
    adapters = json.loads(adapters_json)

    max_steps = int(limits.get("maxSteps", 500))
    max_depth = int(limits.get("maxDepth", 5))
    max_obj_snaps = int(limits.get("maxObjectSnapshots", 80))
    max_arr_preview = int(limits.get("maxArrayPreview", 60))
    max_str_len = int(limits.get("maxStringLength", 200))
    timeout_sec = float(limits.get("timeoutMs", 2500)) / 1000.0
    max_call_depth = int(limits.get("maxCallDepth", 64))

    start_mono = time.monotonic()
    deadline = start_mono + timeout_sec
    steps = []
    call_stack = []
    obj_id_map = {}
    obj_counter = [0]
    prev_heap_map = {}
    truncated = [False]
    last_error = [None]
    last_error_type = [None]
    stdout_buf = io.StringIO()
    old_stdout = sys.stdout
    user_lines = user_code.splitlines()

    def get_obj_id(obj):
        py_id = id(obj)
        existing = obj_id_map.get(py_id)
        if existing is not None:
            return existing
        obj_counter[0] += 1
        oid = f"obj_{obj_counter[0]}"
        obj_id_map[py_id] = oid
        return oid

    def get_class_name(obj):
        t = type(obj).__name__
        if t in ("dict", "list", "tuple", "set", "frozenset"):
            return None
        return t

    def classify_obj(obj):
        if isinstance(obj, (list, tuple, deque)):
            return "array"
        if isinstance(obj, (set, frozenset)):
            return "set"
        if isinstance(obj, dict):
            return "map"
        if hasattr(obj, "__dict__"):
            d = vars(obj)
            cls = type(obj).__name__.lower()
            has_next = "next" in d
            has_prev = "prev" in d or "previous" in d
            has_lr = "left" in d or "right" in d
            has_val = any(k in d for k in ("val", "value", "data", "key"))
            if has_lr and (has_val or "tree" in cls) and not has_next:
                return "tree-node"
            if (has_next or has_prev) and (has_val or "list" in cls or "node" in cls):
                return "linked-list-node"
        return "object"

    def preview_obj(obj):
        if isinstance(obj, (list, tuple, deque)):
            return f"Array({len(obj)})"
        if isinstance(obj, (set, frozenset)):
            return f"Set({len(obj)})"
        if isinstance(obj, dict):
            return f"Map({len(obj)})"
        cls = type(obj).__name__
        if hasattr(obj, "__dict__"):
            d = vars(obj)
            for k in ("val", "value", "data"):
                if k in d and not isinstance(d[k], (dict, list, set, tuple)) and not hasattr(d[k], "__dict__"):
                    return f"{cls}({d[k]})"
        return cls

    def ser_prim(val):
        if val is None:
            return {"kind": "primitive", "type": "null", "value": "null"}
        if isinstance(val, bool):
            return {"kind": "primitive", "type": "boolean", "value": "true" if val else "false"}
        if isinstance(val, (int, float)):
            return {"kind": "primitive", "type": "number", "value": str(val)}
        if isinstance(val, str):
            s = val[:max_str_len] + "..." if len(val) > max_str_len else val
            return {"kind": "primitive", "type": "string", "value": s}
        if callable(val):
            return {"kind": "function", "name": getattr(val, "__name__", "callable")}
        return None

    def serialize(val, depth=0, seen=None):
        prim = ser_prim(val)
        if prim is not None:
            return prim
        oid = get_obj_id(val)
        if depth >= max_depth:
            return {"kind": "primitive", "type": "string", "value": preview_obj(val)}
        if seen is None:
            seen = set()
        if id(val) in seen:
            return {"kind": "circular", "objectId": oid}
        seen.add(id(val))
        try:
            if isinstance(val, (list, tuple, deque)):
                seq = list(val)
                items = [serialize(x, depth + 1, seen) for x in seq[:max_arr_preview]]
                return {"kind": "array", "length": len(seq), "items": items, "truncated": len(seq) > max_arr_preview, "objectId": oid}
            if isinstance(val, (set, frozenset)):
                seq = list(val)
                items = [serialize(x, depth + 1, seen) for x in seq[:max_arr_preview]]
                return {"kind": "set", "size": len(seq), "items": items, "truncated": len(seq) > max_arr_preview, "objectId": oid}
            if isinstance(val, dict):
                pairs = list(val.items())
                entries = [{"key": serialize(k, depth + 1, seen), "value": serialize(v, depth + 1, seen)} for k, v in pairs[:max_arr_preview]]
                return {"kind": "map", "size": len(pairs), "entries": entries, "truncated": len(pairs) > max_arr_preview, "objectId": oid}
            if hasattr(val, "__dict__"):
                d = {k: v for k, v in vars(val).items() if not k.startswith("__")}
                keys = list(d.keys())
                entries = [{"key": k, "value": serialize(d[k], depth + 1, seen)} for k in keys[:30]]
                return {"kind": "object", "keys": len(keys), "entries": entries, "truncated": len(keys) > 30, "objectId": oid, "typeName": type(val).__name__}
            return {"kind": "primitive", "type": "string", "value": str(val)[:max_str_len]}
        finally:
            seen.discard(id(val))

    def capture_heap(local_vars):
        objects = []
        references = []
        visited = set()
        queue = deque()

        def enqueue(val):
            if ser_prim(val) is not None or callable(val):
                return None
            oid = get_obj_id(val)
            if oid not in visited and len(visited) < max_obj_snaps:
                visited.add(oid)
                queue.append(val)
            return oid

        def to_ref_or_prim(val):
            prim = ser_prim(val)
            if prim is not None:
                return prim
            tid = enqueue(val)
            return {"kind": "ref", "objectId": tid, "typeName": type(val).__name__, "preview": preview_obj(val)}

        for k, v in local_vars.items():
            if k.startswith("__df") or k == "self":
                continue
            enqueue(v)

        while queue and len(objects) < max_obj_snaps:
            curr = queue.popleft()
            cid = get_obj_id(curr)
            ctype = classify_obj(curr)
            snap = {"id": cid, "type": ctype, "className": get_class_name(curr), "properties": {}}
            if isinstance(curr, (list, tuple, deque)):
                seq = list(curr)
                snap["length"] = len(seq)
                snap["truncated"] = len(seq) > max_arr_preview
                snap["items"] = []
                for idx, item in enumerate(seq[:max_arr_preview]):
                    si = to_ref_or_prim(item)
                    snap["items"].append(si)
                    if si and si.get("kind") == "ref":
                        references.append({"fromObjectId": cid, "property": str(idx), "toObjectId": si["objectId"]})
            elif isinstance(curr, (set, frozenset)):
                seq = list(curr)
                snap["size"] = len(seq)
                snap["truncated"] = len(seq) > max_arr_preview
                snap["items"] = [to_ref_or_prim(x) for x in seq[:max_arr_preview]]
            elif isinstance(curr, dict):
                pairs = list(curr.items())
                snap["size"] = len(pairs)
                snap["truncated"] = len(pairs) > max_arr_preview
                snap["entries"] = []
                for mk, mv in pairs[:max_arr_preview]:
                    sk = to_ref_or_prim(mk)
                    sv = to_ref_or_prim(mv)
                    snap["entries"].append({"key": sk, "value": sv})
                    if sv and sv.get("kind") == "ref":
                        references.append({"fromObjectId": cid, "property": str(mk), "toObjectId": sv["objectId"]})
            elif hasattr(curr, "__dict__"):
                for pk, pv in list(vars(curr).items())[:30]:
                    if pk.startswith("__"):
                        continue
                    sv = to_ref_or_prim(pv)
                    snap["properties"][pk] = sv
                    if sv and sv.get("kind") == "ref":
                        references.append({"fromObjectId": cid, "property": pk, "toObjectId": sv["objectId"]})
                    elif pv is None and pk in ("next", "prev", "previous", "left", "right"):
                        references.append({"fromObjectId": cid, "property": pk, "toObjectId": None})
            objects.append(snap)
        return objects, references

    def diff_mutations(curr_objects, prev_map):
        muts = []
        op = None
        for obj in curr_objects:
            oid = obj["id"]
            prev = prev_map.get(oid)
            if prev is None:
                continue
            if obj["type"] == "linked-list-node" or obj["type"] == "tree-node" or obj["type"] == "object":
                for pk, pv in obj["properties"].items():
                    old_v = prev["properties"].get(pk)
                    if old_v != pv:
                        prev_to = old_v.get("objectId") if isinstance(old_v, dict) and old_v.get("kind") == "ref" else None
                        new_to = pv.get("objectId") if isinstance(pv, dict) and pv.get("kind") == "ref" else None
                        m = {
                            "kind": "prop_write",
                            "objectId": oid,
                            "targetName": oid,
                            "property": pk,
                            "before": old_v,
                            "after": pv,
                            "fromObjectId": oid,
                            "previousToObjectId": prev_to,
                            "toObjectId": new_to,
                        }
                        muts.append(m)
                        op = {
                            "kind": "prop_write",
                            "target": oid,
                            "key": {"kind": "primitive", "type": "string", "value": pk},
                            "value": pv,
                            "result": pv,
                            "before": old_v,
                            "after": pv,
                            "summary": f"{oid}.{pk} updated",
                        }
            elif obj["type"] == "array" and "items" in obj and "items" in prev:
                old_items = prev["items"]
                new_items = obj["items"]
                if len(new_items) == len(old_items) + 1 and new_items[:-1] == old_items:
                    muts.append({"kind": "array_push", "objectId": oid, "targetName": oid, "after": new_items[-1]})
                    op = {"kind": "array_push", "target": oid, "key": None, "value": new_items[-1], "result": None, "before": None, "after": None, "summary": f"append({oid})"}
                elif len(new_items) == len(old_items) - 1 and old_items[:-1] == new_items:
                    muts.append({"kind": "array_pop", "objectId": oid, "targetName": oid, "before": old_items[-1]})
                    op = {"kind": "array_pop", "target": oid, "key": None, "value": None, "result": old_items[-1], "before": None, "after": None, "summary": f"pop({oid})"}
                elif len(new_items) == len(old_items) - 1 and old_items[1:] == new_items:
                    muts.append({"kind": "array_shift", "objectId": oid, "targetName": oid, "before": old_items[0]})
                    op = {"kind": "array_shift", "target": oid, "key": None, "value": None, "result": old_items[0], "before": None, "after": None, "summary": f"popleft({oid})"}
                elif len(new_items) == len(old_items) and new_items != old_items:
                    muts.append({"kind": "array_write", "objectId": oid, "targetName": oid})
            elif obj["type"] == "set" and "items" in obj and "items" in prev:
                if len(obj["items"]) > len(prev["items"]):
                    muts.append({"kind": "set_add", "objectId": oid, "targetName": oid})
            elif obj["type"] == "map" and "entries" in obj and "entries" in prev:
                if len(obj["entries"]) != len(prev["entries"]) or obj["entries"] != prev["entries"]:
                    muts.append({"kind": "map_set", "objectId": oid, "targetName": oid})
        return muts[:8], op

    def tracer(frame, event, arg):
        if frame.f_code.co_filename != "<user_code>":
            return None
        if len(steps) >= max_steps:
            truncated[0] = True
            raise RuntimeError(f"Trace step limit exceeded ({max_steps} steps).")
        if time.monotonic() > deadline:
            truncated[0] = True
            raise TimeoutError(f"Execution timed out after {int(timeout_sec * 1000)}ms.")
        if event == "call":
            if len(call_stack) >= max_call_depth:
                raise RuntimeError(f"Maximum call depth exceeded ({max_call_depth}).")
            call_stack.append(frame.f_code.co_name)
        fn_name = frame.f_code.co_name
        lineno = frame.f_lineno
        local_clean = {k: v for k, v in frame.f_locals.items() if not k.startswith("__df") and k != "self"}
        var_snap = {k: serialize(v, 0) for k, v in local_clean.items()}
        objects, references = capture_heap(local_clean)
        muts, op = diff_mutations(objects, prev_heap_map)
        prev_heap_map.clear()
        for o in objects:
            prev_heap_map[o["id"]] = o

        src_line = user_lines[lineno - 1].strip() if 1 <= lineno <= len(user_lines) else ""
        ev_map = {"call": "call", "line": "operation" if op else "line", "return": "return", "exception": "error"}
        ev_type = ev_map.get(event, "line")
        desc = op["summary"] if op else (f"Entered {fn_name}()" if event == "call" else (f"Returned from {fn_name}()" if event == "return" else (src_line or f"Executing line {lineno}")))

        steps.append({
            "index": len(steps),
            "line": lineno,
            "event": ev_type,
            "functionName": fn_name,
            "description": desc,
            "loopIteration": None,
            "branchTaken": None,
            "variables": var_snap,
            "callStack": list(call_stack),
            "returnValue": serialize(arg, 0) if event == "return" else None,
            "operation": op,
            "arrayAccesses": [],
            "objects": objects,
            "references": references,
            "mutations": muts,
            "logs": stdout_buf.getvalue().splitlines()[-20:],
        })
        if event == "return" and call_stack:
            call_stack.pop()
        return tracer

    def build_list(arr, ListNodeCls, doubly=False):
        if not isinstance(arr, list) or len(arr) == 0:
            return None
        head = ListNodeCls(arr[0])
        get_obj_id(head)
        curr = head
        for v in arr[1:]:
            node = ListNodeCls(v)
            get_obj_id(node)
            if doubly:
                node.prev = curr
            curr.next = node
            curr = node
        return head

    def build_tree(arr, TreeNodeCls):
        if not isinstance(arr, list) or len(arr) == 0 or arr[0] is None:
            return None
        root = TreeNodeCls(arr[0])
        get_obj_id(root)
        q = deque([root])
        i = 1
        while q and i < len(arr):
            node = q.popleft()
            if i < len(arr) and arr[i] is not None:
                node.left = TreeNodeCls(arr[i])
                get_obj_id(node.left)
                q.append(node.left)
            i += 1
            if i < len(arr) and arr[i] is not None:
                node.right = TreeNodeCls(arr[i])
                get_obj_id(node.right)
                q.append(node.right)
            i += 1
        return root

    ns = {
        "__name__": "__main__",
        "List": List, "Optional": Optional, "Dict": Dict, "Set": Set, "Tuple": Tuple, "Any": Any,
        "deque": deque, "Counter": Counter, "defaultdict": defaultdict,
        "heapq": heapq, "math": math,
        "ListNode": _DfDefaultListNode,
        "TreeNode": _DfDefaultTreeNode,
    }

    output_val = None
    try:
        compiled = compile(user_code, "<user_code>", "exec")
        sys.stdout = stdout_buf
        exec(compiled, ns)
        ln_cls = ns.get("ListNode", _DfDefaultListNode)
        tn_cls = ns.get("TreeNode", _DfDefaultTreeNode)

        call_args = []
        for idx, arg in enumerate(raw_args):
            kind = adapters[idx] if idx < len(adapters) else "raw"
            if kind == "linked-list":
                call_args.append(build_list(arg, ln_cls, False))
            elif kind == "doubly-linked-list":
                call_args.append(build_list(arg, ln_cls, True))
            elif kind == "binary-tree":
                call_args.append(build_tree(arg, tn_cls))
            else:
                call_args.append(arg)

        if entry_class and entry_class in ns:
            target = getattr(ns[entry_class](), entry_fn)
        else:
            target = ns[entry_fn]

        sys.settrace(tracer)
        output_val = target(*call_args)
    except SyntaxError as se:
        last_error[0] = f"SyntaxError (line {se.lineno}): {se.msg}"
        last_error_type[0] = "syntax"
    except TimeoutError as te:
        last_error[0] = str(te)
        last_error_type[0] = "timeout"
    except Exception as ex:
        last_error[0] = f"{type(ex).__name__}: {ex}"
        last_error_type[0] = "step_limit" if "step limit" in str(ex).lower() else "runtime"
    finally:
        sys.settrace(None)
        sys.stdout = old_stdout

    result = {
        "ok": last_error[0] is None,
        "steps": steps,
        "output": None if last_error[0] else serialize(output_val, 0),
        "logs": stdout_buf.getvalue().splitlines()[-100:],
        "error": last_error[0],
        "errorType": last_error_type[0],
        "entryFunction": f"{entry_class}.{entry_fn}" if entry_class else entry_fn,
        "language": "python",
        "durationMs": int((time.monotonic() - start_mono) * 1000),
        "truncated": truncated[0],
    }
    return json.dumps(result)
`;
