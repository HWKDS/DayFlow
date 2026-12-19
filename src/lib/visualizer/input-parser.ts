import * as acorn from "acorn";

export function countEntryFunctionParams(
  source: string,
  entryFunction: string
): number {
  try {
    const ast = acorn.parse(source, {
      ecmaVersion: 2022,
      sourceType: "script",
    }) as unknown as {
      body: Array<{
        type: string;
        id?: { name?: string };
        params?: unknown[];
        declarations?: Array<{
          id?: { type: string; name?: string };
          init?: { type: string; params?: unknown[] };
        }>;
      }>;
    };

    for (const stmt of ast.body) {
      if (stmt.type === "FunctionDeclaration" && stmt.id?.name === entryFunction) {
        return stmt.params?.length ?? 0;
      }
      if (stmt.type === "VariableDeclaration" && stmt.declarations) {
        for (const decl of stmt.declarations) {
          if (
            decl.id?.type === "Identifier" &&
            decl.id.name === entryFunction &&
            decl.init &&
            (decl.init.type === "ArrowFunctionExpression" ||
              decl.init.type === "FunctionExpression")
          ) {
            return decl.init.params?.length ?? 0;
          }
        }
      }
    }
  } catch {
    // Syntax error is handled by instrumenter
  }
  return 1;
}

/**
 * Safely parses user-provided JSON input into positional arguments for the entry function.
 *
 * Examples:
 * - For `containsDuplicate(nums)` (1 param): `[1,2,3,1]` -> args `[[1,2,3,1]]`
 * - For `containsDuplicate(nums)` (1 param): `[]` -> args `[[]]`
 * - For `twoSum(nums, target)` (2 params): `[[2,7,11,15], 9]` -> args `[[2,7,11,15], 9]`
 */
export function parseVisualizerInput(
  rawInput: string,
  paramCount: number,
  maxInputLength: number = 64000
): { ok: true; args: unknown[] } | { ok: false; error: string } {
  if (rawInput.length > maxInputLength) {
    return {
      ok: false,
      error: `Input exceeds maximum allowed size of ${maxInputLength} characters.`,
    };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    if (paramCount === 0) return { ok: true, args: [] };
    return {
      ok: false,
      error: "Please provide JSON input (for example: [1, 2, 3, 1]).",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON input: ${err instanceof Error ? err.message : "parse failed"}.`,
    };
  }

  if (paramCount === 0) {
    return { ok: true, args: [] };
  }

  if (paramCount === 1) {
    return { ok: true, args: [parsed] };
  }

  if (Array.isArray(parsed) && parsed.length >= paramCount) {
    return { ok: true, args: parsed.slice(0, paramCount) };
  }

  return {
    ok: false,
    error: `This function expects ${paramCount} arguments. Pass a JSON array with ${paramCount} elements (e.g., [[2, 7, 11, 15], 9]).`,
  };
}
