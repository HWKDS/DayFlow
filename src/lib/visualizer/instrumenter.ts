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

    if (n.type === "ClassDeclaration" || n.type === "ClassExpression") {
      foundError = {
        ok: false,
        errorType: "unsupported",
        error: "ES6 class declarations are not currently traced line-by-line. Use functions, arrays, Sets, Maps, and plain objects.",
      };
      return;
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
    outerVars: string[]
  ) {
    const scopeVars = collectScopeVarsInFunction(fnNode, outerVars);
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

    fnNode.body = {
      type: "BlockStatement",
      start: 0,
      end: 0,
      body: [
        exprStmt(callDf("guard", [lit(fnLine)])),
        exprStmt(callDf("enter", [lit(fnName), lit(fnLine), scopeFn()])),
        ...transformed,
        exprStmt(callDf("exit", [lit(fnName), lit(fnLine), id("undefined"), scopeFn()])),
      ],
    };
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

    // Do not cross into nested function bodies here; they are instrumented with their own scope.
    if (n.type === "FunctionExpression" || n.type === "ArrowFunctionExpression") {
      return n;
    }

    // Intercept collection method calls: target.method(...args)
    if (
      n.type === "CallExpression" &&
      (n.callee as AstNode | undefined)?.type === "MemberExpression"
    ) {
      const callee = n.callee as AstNode;
      const obj = callee.object as AstNode | undefined;
      const prop = callee.property as AstNode | undefined;
      const isComputed = Boolean(callee.computed);

      if (
        !isComputed &&
        obj?.type === "Identifier" &&
        typeof obj.name === "string" &&
        !obj.name.startsWith("__df") &&
        prop?.type === "Identifier" &&
        typeof prop.name === "string" &&
        INTERCEPTED_METHODS.has(prop.name)
      ) {
        const line = getLine(n);
        const loopExpr = activeLoopVar ? id(activeLoopVar) : lit(null);
        const rawArgs = ((n.arguments as unknown[]) || []).map(
          (arg) => instrumentExpressions(arg, scopeVars, activeLoopVar, n, "arguments") as AstNode
        );
        return callDf("op", [
          id(obj.name),
          lit(obj.name),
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
      stmt.expression = instrumentExpressions(
        stmt.expression,
        scopeVars,
        activeLoopVar
      ) as AstNode;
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

  // Transform all top-level functions
  const topBody = (ast.body as AstNode[]) || [];
  for (const stmt of topBody) {
    if (stmt.type === "FunctionDeclaration") {
      const name = (stmt.id as AstNode | null)?.name ? String((stmt.id as AstNode).name) : "solution";
      instrumentFunctionBody(stmt, name, []);
    } else if (stmt.type === "VariableDeclaration") {
      for (const decl of (stmt.declarations as AstNode[]) || []) {
        const init = decl.init as AstNode | null;
        if (init && (init.type === "FunctionExpression" || init.type === "ArrowFunctionExpression")) {
          const name = (decl.id as AstNode)?.type === "Identifier" ? String((decl.id as AstNode).name) : "solution";
          instrumentFunctionBody(init, name, []);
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
