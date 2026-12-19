import * as acorn from "acorn";
import { generate } from "astring";

type AstNode = acorn.Node & Record<string, unknown>;

export interface InstrumentationResult {
  ok: true;
  code: string;
  entryFunction: string;
  lineCount: number;
}

export interface InstrumentationError {
  ok: false;
  error: string;
  errorType: "syntax" | "unsupported" | "security";
}

const BLOCKED_IDENTIFIERS = new Set([
  "eval",
  "Function",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "importScripts",
  "require",
  "process",
  "globalThis",
  "global",
  "window",
  "document",
  "self",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "caches",
  "navigator",
  "postMessage",
  "__df",
  "__createDayflowTracer",
  "__dfArgs",
]);

function extractPatternNames(pattern: unknown, out: Set<string>) {
  if (!pattern || typeof pattern !== "object") return;
  const node = pattern as AstNode;
  switch (node.type) {
    case "Identifier":
      if (typeof node.name === "string" && !node.name.startsWith("__df")) {
        out.add(node.name);
      }
      break;
    case "AssignmentPattern":
      extractPatternNames(node.left, out);
      break;
    case "RestElement":
      extractPatternNames(node.argument, out);
      break;
    case "ArrayPattern":
      for (const el of (node.elements as unknown[]) || []) {
        extractPatternNames(el, out);
      }
      break;
    case "ObjectPattern":
      for (const prop of (node.properties as AstNode[]) || []) {
        if (prop.type === "RestElement") {
          extractPatternNames(prop.argument, out);
        } else {
          extractPatternNames(prop.value, out);
        }
      }
      break;
  }
}

function getLine(node: AstNode): number {
  const loc = node.loc as { start?: { line?: number } } | undefined;
  return loc?.start?.line ?? 1;
}

function makeScopeFnNode(vars: string[]): AstNode {
  const props: AstNode[] = vars.map((name) => ({
    type: "Property",
    start: 0,
    end: 0,
    key: { type: "Identifier", start: 0, end: 0, name },
    value: {
      type: "ConditionalExpression",
      start: 0,
      end: 0,
      test: {
        type: "BinaryExpression",
        start: 0,
        end: 0,
        operator: "!==",
        left: {
          type: "UnaryExpression",
          start: 0,
          end: 0,
          operator: "typeof",
          prefix: true,
          argument: { type: "Identifier", start: 0, end: 0, name },
        },
        right: { type: "Literal", start: 0, end: 0, value: "undefined", raw: '"undefined"' },
      },
      consequent: { type: "Identifier", start: 0, end: 0, name },
      alternate: { type: "Identifier", start: 0, end: 0, name: "undefined" },
    },
    kind: "init",
    method: false,
    shorthand: false,
    computed: false,
  }));

  // Return an object inside a try-guarded arrow function so TDZ never throws
  const bodyStatements: AstNode[] = vars.map((name) => ({
    type: "TryStatement",
    start: 0,
    end: 0,
    block: {
      type: "BlockStatement",
      start: 0,
      end: 0,
      body: [
        {
          type: "ExpressionStatement",
          start: 0,
          end: 0,
          expression: {
            type: "AssignmentExpression",
            start: 0,
            end: 0,
            operator: "=",
            left: {
              type: "MemberExpression",
              start: 0,
              end: 0,
              object: { type: "Identifier", start: 0, end: 0, name: "__s" },
              property: { type: "Literal", start: 0, end: 0, value: name, raw: JSON.stringify(name) },
              computed: true,
              optional: false,
            },
            right: { type: "Identifier", start: 0, end: 0, name },
          },
        },
      ],
    },
    handler: {
      type: "CatchClause",
      start: 0,
      end: 0,
      param: { type: "Identifier", start: 0, end: 0, name: "_tdz" },
      body: { type: "BlockStatement", start: 0, end: 0, body: [] },
    },
    finalizer: null,
  }));

  // Unused props guard removed — clean ES function returning __s
  void props;

  return {
    type: "ArrowFunctionExpression",
    start: 0,
    end: 0,
    id: null,
    expression: false,
    generator: false,
    async: false,
    params: [],
    body: {
      type: "BlockStatement",
      start: 0,
      end: 0,
      body: [
        {
          type: "VariableDeclaration",
          start: 0,
          end: 0,
          kind: "var",
          declarations: [
            {
              type: "VariableDeclarator",
              start: 0,
              end: 0,
              id: { type: "Identifier", start: 0, end: 0, name: "__s" },
              init: { type: "ObjectExpression", start: 0, end: 0, properties: [] },
            },
          ],
        },
        ...bodyStatements,
        {
          type: "ReturnStatement",
          start: 0,
          end: 0,
          argument: { type: "Identifier", start: 0, end: 0, name: "__s" },
        },
      ],
    },
  };
}

function lit(value: string | number | boolean | null): AstNode {
  return {
    type: "Literal",
    start: 0,
    end: 0,
    value,
    raw: JSON.stringify(value),
  };
}

function id(name: string): AstNode {
  return { type: "Identifier", start: 0, end: 0, name };
}

function callDf(method: string, args: AstNode[]): AstNode {
  return {
    type: "CallExpression",
    start: 0,
    end: 0,
    callee: {
      type: "MemberExpression",
      start: 0,
      end: 0,
      object: id("__df"),
      property: id(method),
      computed: false,
      optional: false,
    },
    arguments: args,
    optional: false,
  };
}

function exprStmt(expression: AstNode): AstNode {
  return { type: "ExpressionStatement", start: 0, end: 0, expression };
}

function shortSnippet(node: AstNode, source: string): string {
  const start = typeof node.start === "number" ? node.start : 0;
  const end = typeof node.end === "number" ? node.end : start;
  const raw = source.slice(start, end).replace(/\s+/g, " ").trim();
  return raw.length > 72 ? `${raw.slice(0, 69)}...` : raw;
}

/**
 * Validates AST for unsupported syntax and security-blocked identifiers BEFORE
 * instrumenting, so we always report clear errors rather than misleading states.
 */
function validateAst(root: AstNode): InstrumentationError | null {
  let foundError: InstrumentationError | null = null;

  function visit(node: unknown, parent?: AstNode, parentKey?: string) {
    if (foundError || !node || typeof node !== "object") return;
    const n = node as AstNode;

    if (
      n.type === "ImportDeclaration" ||
      n.type === "ExportNamedDeclaration" ||
      n.type === "ExportDefaultDeclaration" ||
      n.type === "ExportAllDeclaration" ||
      n.type === "ImportExpression"
    ) {
      foundError = {
        ok: false,
        errorType: "security",
        error: "Module import/export statements are disabled inside the Code Visualizer sandbox.",
      };
      return;
    }

    if (n.type === "WithStatement") {
      foundError = {
        ok: false,
        errorType: "unsupported",
        error: "The 'with' statement is not supported by the visualizer.",
      };
      return;
    }

    if (n.type === "AwaitExpression" || (n.async === true && (n.type === "FunctionDeclaration" || n.type === "FunctionExpression" || n.type === "ArrowFunctionExpression"))) {
      foundError = {
        ok: false,
        errorType: "unsupported",
        error: "async/await functions are not supported yet. Use synchronous JavaScript for step-by-step tracing.",
      };
      return;
    }

    if (n.type === "YieldExpression" || n.generator === true) {
      foundError = {
        ok: false,
        errorType: "unsupported",
        error: "Generator functions (function* / yield) are not supported by the step tracer yet.",
      };
      return;
    }

    if (n.type === "PrivateIdentifier") {
      foundError = {
        ok: false,
        errorType: "unsupported",
        error: "Private class fields (#field) are not supported yet. Use regular properties (this.field).",
      };
      return;
    }

    if (n.type === "StaticBlock") {
      foundError = {
        ok: false,
        errorType: "unsupported",
        error: "Class static initialization blocks (static { ... }) are not supported yet.",
      };
      return;
    }

    // Block prototype pollution attempts such as obj.__proto__ = ... or obj["__proto__"]
    if (n.type === "MemberExpression") {
      const prop = n.property as AstNode | undefined;
      if (
        (!n.computed && prop?.type === "Identifier" && (prop.name === "__proto__" || prop.name === "prototype")) ||
        (n.computed && prop?.type === "Literal" && (prop.value === "__proto__" || prop.value === "prototype"))
      ) {
        foundError = {
          ok: false,
          errorType: "security",
          error: "Direct prototype / __proto__ access is disabled inside the visualizer sandbox.",
        };
        return;
      }
    }

    if (n.type === "Identifier" && typeof n.name === "string") {
      // Allow object literal property keys like { fetch: 1 } and non-computed member access like obj.process
      const isPropertyKey =
        parent?.type === "Property" && parentKey === "key" && !parent.computed;
      const isMemberProp =
        parent?.type === "MemberExpression" &&
        parentKey === "property" &&
        !parent.computed;

      if (!isPropertyKey && !isMemberProp && BLOCKED_IDENTIFIERS.has(n.name)) {
        foundError = {
          ok: false,
          errorType: "security",
          error: `Blocked identifier "${n.name}" is disabled inside the isolated visualizer sandbox.`,
        };
        return;
      }
    }

    // Rewrite nothing here; recurse child AST nodes
    for (const key of Object.keys(n)) {
      if (key === "loc" || key === "start" || key === "end") continue;
      const val = n[key];
      if (Array.isArray(val)) {
        for (const item of val) visit(item, n, key);
      } else if (val && typeof val === "object" && "type" in (val as Record<string, unknown>)) {
        visit(val, n, key);
      }
    }
  }

  visit(root);
  return foundError;
}

/**
 * Finds the entry-point function name in a user program.
 */
function detectEntryFunction(program: AstNode, preferred?: string): string | null {
  const body = (program.body as AstNode[]) || [];
  const candidates: string[] = [];

  for (const stmt of body) {
    if (stmt.type === "FunctionDeclaration" && (stmt.id as AstNode | null)?.name) {
      candidates.push(String((stmt.id as AstNode).name));
    } else if (stmt.type === "VariableDeclaration") {
      for (const decl of (stmt.declarations as AstNode[]) || []) {
        const init = decl.init as AstNode | null;
        if (
          decl.id &&
          (decl.id as AstNode).type === "Identifier" &&
          init &&
          (init.type === "FunctionExpression" || init.type === "ArrowFunctionExpression")
        ) {
          candidates.push(String((decl.id as AstNode).name));
        }
      }
    }
  }

  if (preferred && candidates.includes(preferred)) return preferred;
  return candidates[0] ?? null;
}

const INTERCEPTED_METHODS = new Set([
  "add",
  "has",
  "delete",
  "set",
  "get",
  "push",
  "pop",
  "shift",
  "unshift",
]);

function arrayExpr(elements: AstNode[]): AstNode {
  return {
    type: "ArrayExpression",
    start: 0,
    end: 0,
    elements,
  };
}

/**
 * Rewrites `console.log(...)` to `__df.log(...)` so user output is captured safely.
 */
function rewriteConsoleLogs(node: unknown) {
  if (!node || typeof node !== "object") return;
  const n = node as AstNode;
  if (
    n.type === "CallExpression" &&
    (n.callee as AstNode | undefined)?.type === "MemberExpression"
  ) {
    const callee = n.callee as AstNode;
    const obj = callee.object as AstNode | undefined;
    const prop = callee.property as AstNode | undefined;
    if (obj?.type === "Identifier" && obj.name === "console" && prop?.type === "Identifier" && prop.name === "log") {
      n.callee = {
        type: "MemberExpression",
        start: 0,
        end: 0,
        object: id("__df"),
        property: id("log"),
        computed: false,
        optional: false,
      };
    }
  }
  for (const key of Object.keys(n)) {
    if (key === "loc" || key === "start" || key === "end") continue;
    const val = n[key];
    if (Array.isArray(val)) {
      for (const item of val) rewriteConsoleLogs(item);
    } else if (val && typeof val === "object" && "type" in (val as Record<string, unknown>)) {
      rewriteConsoleLogs(val);
    }
  }
}

function memberLabel(node: AstNode, source: string): string {
  const start = typeof node.start === "number" ? node.start : 0;
  const end = typeof node.end === "number" ? node.end : start;
  const raw = source.slice(start, end).replace(/\s+/g, "").trim();
  if (!raw) return "obj";
  return raw.length > 32 ? raw.slice(0, 29) + "..." : raw;
}

function isDfCall(node: AstNode | undefined, method: string): boolean {
  if (!node || node.type !== "CallExpression") return false;
  const callee = node.callee as AstNode | undefined;
  if (!callee || callee.type !== "MemberExpression") return false;
  const obj = callee.object as AstNode | undefined;
  const prop = callee.property as AstNode | undefined;
  return obj?.type === "Identifier" && obj.name === "__df" && prop?.type === "Identifier" && prop.name === method;
}

export function instrumentJavaScript(
  source: string,
  preferredEntry?: string,
  maxCodeLength: number = 30000
): InstrumentationResult | InstrumentationError {
  if (source.length > maxCodeLength) {
    return {
      ok: false,
      errorType: "unsupported",
      error: `Code exceeds maximum allowed length of ${maxCodeLength} characters.`,
    };
  }

  if (!source.trim()) {
    return {
      ok: false,
      errorType: "syntax",
      error: "Please enter a JavaScript function to visualize.",
    };
  }

  let ast: AstNode;
  try {
    ast = acorn.parse(source, {
      ecmaVersion: 2022,
      sourceType: "script",
      locations: true,
    }) as unknown as AstNode;
  } catch (err) {
    // Check if the code used ES module import/export syntax so we report a clear security error
    try {
      const moduleAst = acorn.parse(source, {
        ecmaVersion: 2022,
        sourceType: "module",
        locations: true,
      }) as unknown as AstNode;
      const modErr = validateAst(moduleAst);
      if (modErr) return modErr;
    } catch {
      // Fall through to normal syntax error
    }
    return {
      ok: false,
      errorType: "syntax",
      error: err instanceof Error ? err.message : "Invalid JavaScript syntax.",
    };
  }

  const validationError = validateAst(ast);
  if (validationError) return validationError;

  const entryFunction = detectEntryFunction(ast, preferredEntry);
  if (!entryFunction) {
    return {
      ok: false,
      errorType: "unsupported",
      error:
        "No top-level function found. Define a function such as `function containsDuplicate(nums) { ... }` or `const twoSum = (nums, target) => { ... }`.",
    };
  }

  rewriteConsoleLogs(ast);

  let loopCounterSeq = 0;

  function collectScopeVarsInFunction(fnNode: AstNode, outerVars: string[]): string[] {
    const vars = new Set<string>(outerVars);
    for (const p of (fnNode.params as unknown[]) || []) {
      extractPatternNames(p, vars);
    }
    // Collect declared identifiers inside this function (excluding nested functions)
    function walk(node: unknown) {
      if (!node || typeof node !== "object") return;
      const n = node as AstNode;
      if (
        n !== fnNode &&
        (n.type === "FunctionDeclaration" ||
          n.type === "FunctionExpression" ||
          n.type === "ArrowFunctionExpression")
      ) {
        if (n.type === "FunctionDeclaration" && (n.id as AstNode | null)?.name) {
          // Skip adding functions to var snapshot to keep state focused
        }
        return;
      }
      if (n.type === "VariableDeclaration") {
        for (const decl of (n.declarations as AstNode[]) || []) {
          extractPatternNames(decl.id, vars);
        }
      }
      for (const key of Object.keys(n)) {
        if (key === "loc" || key === "start" || key === "end") continue;
        const val = n[key];
        if (Array.isArray(val)) val.forEach(walk);
        else if (val && typeof val === "object" && "type" in (val as Record<string, unknown>)) {
          walk(val);
        }
      }
    }
    walk(fnNode.body);
    return Array.from(vars);
  }

  function instrumentFunctionBody(
    fnNode: AstNode,
    fnName: string,
    outerVars: string[],
    options?: { includeThis?: boolean; hasSuperClass?: boolean; isConstructor?: boolean }
  ) {
    const scopeVars = collectScopeVarsInFunction(fnNode, outerVars);
    if (options?.includeThis && !scopeVars.includes("this")) {
      scopeVars.push("this");
    }
    const scopeFn = () => makeScopeFnNode(scopeVars);
    const fnLine = getLine(fnNode);

    const bodyNode = fnNode.body as AstNode;
    let statements: AstNode[];
    if (bodyNode.type === "BlockStatement") {
      statements = (bodyNode.body as AstNode[]) || [];
    } else {
      // Concise arrow expression: () => expr -> () => { return expr; }
      statements = [
        {
          type: "ReturnStatement",
          start: bodyNode.start,
          end: bodyNode.end,
          loc: bodyNode.loc,
          argument: bodyNode,
        },
      ];
    }

    const transformed = transformStatements(statements, fnName, scopeVars, null);

    // For derived class constructors, avoid touching `this` / enter before `super()` runs.
    const skipPreEnter = Boolean(options?.isConstructor && options?.hasSuperClass);

    fnNode.body = {
      type: "BlockStatement",
      start: 0,
      end: 0,
      body: skipPreEnter
        ? [
            exprStmt(callDf("guard", [lit(fnLine)])),
            ...transformed,
          ]
        : options?.isConstructor
          ? [
              exprStmt(callDf("guard", [lit(fnLine)])),
              exprStmt(callDf("enter", [lit(fnName), lit(fnLine), scopeFn()])),
              {
                type: "TryStatement",
                start: 0,
                end: 0,
                block: { type: "BlockStatement", start: 0, end: 0, body: transformed },
                handler: null,
                finalizer: {
                  type: "BlockStatement",
                  start: 0,
                  end: 0,
                  body: [exprStmt(callDf("popCall", []))],
                },
              },
            ]
          : [
              exprStmt(callDf("guard", [lit(fnLine)])),
              exprStmt(callDf("enter", [lit(fnName), lit(fnLine), scopeFn()])),
              ...transformed,
              exprStmt(callDf("exit", [lit(fnName), lit(fnLine), id("undefined"), scopeFn()])),
            ],
    };
  }

  function instrumentClass(classNode: AstNode, fallbackName: string, outerVars: string[]) {
    const className = (classNode.id as AstNode | null)?.name
      ? String((classNode.id as AstNode).name)
      : fallbackName;
    const hasSuperClass = Boolean(classNode.superClass);
    const classBody = classNode.body as AstNode | undefined;
    if (!classBody || !Array.isArray(classBody.body)) return;

    for (const member of classBody.body as AstNode[]) {
      if (member.type === "MethodDefinition" && member.value && typeof member.value === "object") {
        const keyNode = member.key as AstNode | undefined;
        const methodName =
          keyNode?.type === "Identifier"
            ? String(keyNode.name)
            : keyNode?.type === "Literal"
              ? String(keyNode.value)
              : "method";
        const isConstructor = member.kind === "constructor";
        instrumentFunctionBody(
          member.value as AstNode,
          `${className}.${methodName}`,
          outerVars,
          { includeThis: true, hasSuperClass, isConstructor }
        );
      } else if (member.type === "PropertyDefinition" && member.value) {
        transformNestedFunctions(member.value, outerVars);
      }
    }
  }

  function transformBlock(
    stmt: AstNode,
    fnName: string,
    scopeVars: string[],
    activeLoopVar: string | null
  ): AstNode {
    if (stmt.type === "BlockStatement") {
      const body = transformStatements(
        (stmt.body as AstNode[]) || [],
        fnName,
        scopeVars,
        activeLoopVar
      );
      return { ...stmt, body };
    }
    const single = transformStatement(stmt, fnName, scopeVars, activeLoopVar);
    return { type: "BlockStatement", start: 0, end: 0, body: single };
  }

  function transformStatements(
    stmts: AstNode[],
    fnName: string,
    scopeVars: string[],
    activeLoopVar: string | null
  ): AstNode[] {
    const out: AstNode[] = [];
    for (const st of stmts) {
      out.push(...transformStatement(st, fnName, scopeVars, activeLoopVar));
    }
    return out;
  }

  function transformNestedFunctions(node: unknown, outerVars: string[]) {
    if (!node || typeof node !== "object") return;
    const n = node as AstNode;
    if (n.type === "FunctionExpression" || n.type === "ArrowFunctionExpression") {
      const name = (n.id as AstNode | null)?.name ? String((n.id as AstNode).name) : "callback";
      instrumentFunctionBody(n, name, outerVars);
      return;
    }
    if (n.type === "ClassExpression") {
      instrumentClass(n, "Class", outerVars);
      return;
    }
    for (const key of Object.keys(n)) {
      if (key === "loc" || key === "start" || key === "end") continue;
      const val = n[key];
      if (Array.isArray(val)) {
        for (const item of val) transformNestedFunctions(item, outerVars);
      } else if (val && typeof val === "object" && "type" in (val as Record<string, unknown>)) {
        transformNestedFunctions(val, outerVars);
      }
    }
  }

  /**
   * Rewrites real collection calls (`seen.has(x)`, `seen.add(x)`, `map.set(k, v)`, `stack.push(x)`, ...)
   * into `__df.op(...)` and computed array/string reads (`nums[i]`) into `__df.get(...)`
   * so every step captures genuine before/after collection states and accessed indices.
   */
  function instrumentExpressions(
    node: unknown,
    scopeVars: string[],
    activeLoopVar: string | null,
    parent?: AstNode,
    parentKey?: string
  ): unknown {
    if (!node || typeof node !== "object") return node;
    const n = node as AstNode;

    // Do not cross into nested function or class bodies here; they are instrumented with their own scope.
    if (
      n.type === "FunctionExpression" ||
      n.type === "ArrowFunctionExpression" ||
      n.type === "ClassExpression"
    ) {
      return n;
    }

    // Intercept object/array property writes: `curr.next = prev`, `this.val = val`, `arr[i] = val`
    if (
      n.type === "AssignmentExpression" &&
      n.operator === "=" &&
      (n.left as AstNode | undefined)?.type === "MemberExpression"
    ) {
      const left = n.left as AstNode;
      const leftObj = left.object as AstNode;
      const leftProp = left.property as AstNode;
      // Only rewrite when object is not a super expression
      if (leftObj && leftObj.type !== "Super") {
        const line = getLine(n);
        const loopExpr = activeLoopVar ? id(activeLoopVar) : lit(null);
        const targetLabel = memberLabel(leftObj, source);
        const instrumentedObj = instrumentExpressions(leftObj, scopeVars, activeLoopVar, left, "object") as AstNode;
        const propExpr = left.computed
          ? (instrumentExpressions(leftProp, scopeVars, activeLoopVar, left, "property") as AstNode)
          : leftProp.type === "Identifier"
            ? lit(String(leftProp.name))
            : (instrumentExpressions(leftProp, scopeVars, activeLoopVar, left, "property") as AstNode);
        const instrumentedRight = instrumentExpressions(n.right, scopeVars, activeLoopVar, n, "right") as AstNode;
        return callDf("setProp", [
          instrumentedObj,
          lit(targetLabel),
          propExpr,
          instrumentedRight,
          lit(line),
          loopExpr,
          makeScopeFnNode(scopeVars),
        ]);
      }
    }

    // Track object identity when instantiating classes or constructors: `new ListNode(val, next)`
    if (n.type === "NewExpression") {
      const callee = n.callee as AstNode | undefined;
      if (callee && callee.type === "Identifier" && typeof callee.name === "string" && !callee.name.startsWith("__df")) {
        const line = getLine(n);
        const loopExpr = activeLoopVar ? id(activeLoopVar) : lit(null);
        n.arguments = ((n.arguments as unknown[]) || []).map(
          (arg) => instrumentExpressions(arg, scopeVars, activeLoopVar, n, "arguments") as AstNode
        );
        return callDf("construct", [
          lit(callee.name),
          n,
          lit(line),
          loopExpr,
          makeScopeFnNode(scopeVars),
        ]);
      }
    }

    // Intercept collection method calls: `seen.add(x)`, `stack.push(x)`, `this.items.push(x)`
    if (
      n.type === "CallExpression" &&
      (n.callee as AstNode | undefined)?.type === "MemberExpression"
    ) {
      const callee = n.callee as AstNode;
      const obj = callee.object as AstNode | undefined;
      const prop = callee.property as AstNode | undefined;
      const isComputed = Boolean(callee.computed);

      const isIdentTarget =
        obj?.type === "Identifier" &&
        typeof obj.name === "string" &&
        !obj.name.startsWith("__df");

      const isThisPropTarget =
        obj?.type === "MemberExpression" &&
        !obj.computed &&
        (obj.object as AstNode | undefined)?.type === "ThisExpression" &&
        (obj.property as AstNode | undefined)?.type === "Identifier";

      if (
        !isComputed &&
        (isIdentTarget || isThisPropTarget) &&
        prop?.type === "Identifier" &&
        typeof prop.name === "string" &&
        INTERCEPTED_METHODS.has(prop.name)
      ) {
        const line = getLine(n);
        const loopExpr = activeLoopVar ? id(activeLoopVar) : lit(null);
        const rawArgs = ((n.arguments as unknown[]) || []).map(
          (arg) => instrumentExpressions(arg, scopeVars, activeLoopVar, n, "arguments") as AstNode
        );
        const targetNode = isIdentTarget ? id(String(obj!.name)) : obj!;
        const targetName = isIdentTarget
          ? String(obj!.name)
          : `this.${String((obj!.property as AstNode).name)}`;
        return callDf("op", [
          targetNode,
          lit(targetName),
          lit(prop.name),
          arrayExpr(rawArgs),
          lit(line),
          loopExpr,
          makeScopeFnNode(scopeVars),
        ]);
      }
    }

    // Intercept computed reads like `nums[i]` when NOT being mutated or called as a method
    if (n.type === "MemberExpression" && n.computed === true) {
      const isWriteTarget =
        (parent?.type === "AssignmentExpression" && parentKey === "left") ||
        (parent?.type === "UpdateExpression" && parentKey === "argument") ||
        (parent?.type === "UnaryExpression" && parent.operator === "delete") ||
        (parent?.type === "CallExpression" && parentKey === "callee") ||
        (parent?.type === "ForInStatement" && parentKey === "left") ||
        (parent?.type === "ForOfStatement" && parentKey === "left");

      const obj = n.object as AstNode | undefined;
      if (
        !isWriteTarget &&
        obj?.type === "Identifier" &&
        typeof obj.name === "string" &&
        !obj.name.startsWith("__df")
      ) {
        const propNode = instrumentExpressions(
          n.property,
          scopeVars,
          activeLoopVar,
          n,
          "property"
        ) as AstNode;
        return callDf("get", [id(obj.name), lit(obj.name), propNode]);
      }
    }

    for (const key of Object.keys(n)) {
      if (key === "loc" || key === "start" || key === "end") continue;
      // Skip identifier binding targets on VariableDeclarator
      if (n.type === "VariableDeclarator" && key === "id") continue;
      // Skip non-computed member property names
      if (n.type === "MemberExpression" && key === "property" && !n.computed) continue;
      // Skip object literal property keys
      if (n.type === "Property" && key === "key" && !n.computed) continue;

      const val = n[key];
      if (Array.isArray(val)) {
        n[key] = val.map((item) =>
          item && typeof item === "object" && "type" in (item as Record<string, unknown>)
            ? instrumentExpressions(item, scopeVars, activeLoopVar, n, key)
            : item
        );
      } else if (val && typeof val === "object" && "type" in (val as Record<string, unknown>)) {
        n[key] = instrumentExpressions(val, scopeVars, activeLoopVar, n, key);
      }
    }
    return n;
  }

  function transformStatement(
    stmt: AstNode,
    fnName: string,
    scopeVars: string[],
    activeLoopVar: string | null
  ): AstNode[] {
    const line = getLine(stmt);
    const loopExpr = activeLoopVar ? id(activeLoopVar) : lit(null);
    const scopeFn = () => makeScopeFnNode(scopeVars);

    if (stmt.type === "FunctionDeclaration") {
      const name = (stmt.id as AstNode | null)?.name ? String((stmt.id as AstNode).name) : "helper";
      instrumentFunctionBody(stmt, name, scopeVars);
      return [stmt];
    }

    if (stmt.type === "ClassDeclaration") {
      instrumentClass(stmt, "Class", scopeVars);
      return [stmt];
    }

    if (stmt.type === "BlockStatement") {
      return [transformBlock(stmt, fnName, scopeVars, activeLoopVar)];
    }

    if (stmt.type === "ReturnStatement") {
      const tmpName = `__dfRet_${++loopCounterSeq}`;
      const rawArg = (stmt.argument as AstNode | null) ?? id("undefined");
      const arg = instrumentExpressions(rawArg, scopeVars, activeLoopVar) as AstNode;
      return [
        {
          type: "VariableDeclaration",
          start: 0,
          end: 0,
          kind: "var",
          declarations: [
            {
              type: "VariableDeclarator",
              start: 0,
              end: 0,
              id: id(tmpName),
              init: arg,
            },
          ],
        },
        exprStmt(callDf("exit", [lit(fnName), lit(line), id(tmpName), scopeFn()])),
        {
          type: "ReturnStatement",
          start: 0,
          end: 0,
          argument: id(tmpName),
        },
      ];
    }

    if (stmt.type === "VariableDeclaration") {
      // Instrument any arrow/function expressions assigned inside this declaration
      for (const decl of (stmt.declarations as AstNode[]) || []) {
        const init = decl.init as AstNode | null;
        if (init && (init.type === "FunctionExpression" || init.type === "ArrowFunctionExpression")) {
          const varName = (decl.id as AstNode)?.type === "Identifier" ? String((decl.id as AstNode).name) : "fn";
          instrumentFunctionBody(init, varName, scopeVars);
        } else if (init) {
          transformNestedFunctions(init, scopeVars);
          decl.init = instrumentExpressions(init, scopeVars, activeLoopVar) as AstNode;
        }
      }
      return [
        stmt,
        exprStmt(
          callDf("step", [
            lit(line),
            lit("line"),
            lit(shortSnippet(stmt, source)),
            loopExpr,
            scopeFn(),
          ])
        ),
      ];
    }

    if (stmt.type === "IfStatement") {
      const test = instrumentExpressions(stmt.test as AstNode, scopeVars, activeLoopVar) as AstNode;
      const condLabel = shortSnippet(stmt.test as AstNode, source);
      const wrappedTest = callDf("cond", [test, lit(line), lit(condLabel), loopExpr, scopeFn()]);
      const consequent = transformBlock(stmt.consequent as AstNode, fnName, scopeVars, activeLoopVar);
      const alternate = stmt.alternate
        ? (stmt.alternate as AstNode).type === "IfStatement"
          ? {
              type: "BlockStatement",
              start: 0,
              end: 0,
              body: transformStatement(stmt.alternate as AstNode, fnName, scopeVars, activeLoopVar),
            }
          : transformBlock(stmt.alternate as AstNode, fnName, scopeVars, activeLoopVar)
        : null;
      return [{ ...stmt, test: wrappedTest, consequent, alternate }];
    }

    if (
      stmt.type === "ForStatement" ||
      stmt.type === "ForOfStatement" ||
      stmt.type === "ForInStatement" ||
      stmt.type === "WhileStatement" ||
      stmt.type === "DoWhileStatement"
    ) {
      const iterVar = `__dfLoop_${++loopCounterSeq}`;
      const bodyNode = transformBlock(stmt.body as AstNode, fnName, scopeVars, iterVar);
      const bodyStmts = (bodyNode.body as AstNode[]) || [];

      const instrumentedBody: AstNode = {
        type: "BlockStatement",
        start: 0,
        end: 0,
        body: [
          exprStmt(callDf("guard", [lit(line)])),
          exprStmt({
            type: "UpdateExpression",
            start: 0,
            end: 0,
            operator: "++",
            prefix: false,
            argument: id(iterVar),
          }),
          exprStmt(
            callDf("step", [
              lit(line),
              lit("loop"),
              lit(`Loop iteration`),
              id(iterVar),
              scopeFn(),
            ])
          ),
          ...bodyStmts,
        ],
      };

      const initIterDecl: AstNode = {
        type: "VariableDeclaration",
        start: 0,
        end: 0,
        kind: "var",
        declarations: [
          { type: "VariableDeclarator", start: 0, end: 0, id: id(iterVar), init: lit(0) },
        ],
      };

      return [initIterDecl, { ...stmt, body: instrumentedBody }];
    }

    if (stmt.type === "ExpressionStatement") {
      transformNestedFunctions(stmt.expression, scopeVars);
      const originalSnippet = shortSnippet(stmt, source);
      stmt.expression = instrumentExpressions(
        stmt.expression,
        scopeVars,
        activeLoopVar
      ) as AstNode;
      // If the expression became a tracked __df.setProp / __df.op call, it already emitted an exact operation step
      const exprNode = stmt.expression as AstNode | undefined;
      if (isDfCall(exprNode, "setProp") || isDfCall(exprNode, "op")) {
        return [stmt];
      }
      return [
        stmt,
        exprStmt(
          callDf("step", [
            lit(line),
            lit("line"),
            lit(originalSnippet),
            loopExpr,
            scopeFn(),
          ])
        ),
      ];
    }

    if (stmt.type === "TryStatement") {
      const block = transformBlock(stmt.block as AstNode, fnName, scopeVars, activeLoopVar);
      const handler = stmt.handler
        ? {
            ...(stmt.handler as AstNode),
            body: transformBlock((stmt.handler as AstNode).body as AstNode, fnName, scopeVars, activeLoopVar),
          }
        : null;
      const finalizer = stmt.finalizer
        ? transformBlock(stmt.finalizer as AstNode, fnName, scopeVars, activeLoopVar)
        : null;
      return [{ ...stmt, block, handler, finalizer }];
    }

    return [stmt];
  }

  // Transform all top-level functions and classes
  const topBody = (ast.body as AstNode[]) || [];
  for (const stmt of topBody) {
    if (stmt.type === "FunctionDeclaration") {
      const name = (stmt.id as AstNode | null)?.name ? String((stmt.id as AstNode).name) : "solution";
      instrumentFunctionBody(stmt, name, []);
    } else if (stmt.type === "ClassDeclaration") {
      instrumentClass(stmt, "Class", []);
    } else if (stmt.type === "VariableDeclaration") {
      for (const decl of (stmt.declarations as AstNode[]) || []) {
        const init = decl.init as AstNode | null;
        if (init && (init.type === "FunctionExpression" || init.type === "ArrowFunctionExpression")) {
          const name = (decl.id as AstNode)?.type === "Identifier" ? String((decl.id as AstNode).name) : "solution";
          instrumentFunctionBody(init, name, []);
        } else if (init && init.type === "ClassExpression") {
          const name = (decl.id as AstNode)?.type === "Identifier" ? String((decl.id as AstNode).name) : "Class";
          instrumentClass(init, name, []);
        }
      }
    }
  }

  const generated = generate(ast);
  return {
    ok: true,
    code: generated,
    entryFunction,
    lineCount: source.split(/\r?\n/).length,
  };
}
