export interface PythonEntryInfo {
  ok: true;
  className: string | null;
  functionName: string;
  paramCount: number;
}

export interface PythonValidationError {
  ok: false;
  errorType: "syntax" | "security" | "unsupported";
  error: string;
}

const BLOCKED_PYTHON_PATTERNS: Array<{ re: RegExp; msg: string }> = [
  { re: /\b(?:import|from)\s+(?:os|sys|subprocess|socket|urllib|http|requests|ctypes|shutil|pathlib|pickle|marshal|importlib|js|pyodide)\b/, msg: "Importing system, network, or host-bridge modules is disabled inside the Python sandbox." },
  { re: /\b__import__\s*\(/, msg: "Dynamic __import__() is disabled inside the Python sandbox." },
  { re: /\beval\s*\(/, msg: "eval() is disabled inside the Python sandbox." },
  { re: /\bexec\s*\(/, msg: "exec() is disabled inside the Python sandbox." },
  { re: /\bopen\s*\(/, msg: "Filesystem access via open() is disabled inside the Python sandbox." },
  { re: /\bcompile\s*\(/, msg: "Dynamic compile() is disabled inside the Python sandbox." },
];

export function validateAndInspectPython(
  source: string,
  preferredEntry?: string,
  maxCodeLength: number = 30000
): PythonEntryInfo | PythonValidationError {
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
      error: "Please enter a Python solution to visualize.",
    };
  }

  // Strip comments and string literals cheaply before security check so docstrings don't false-positive
  const stripped = source
    .replace(/"""[\s\S]*?"""|'''[\s\S]*?'''/g, '""')
    .replace(/#[^\n]*/g, "");

  for (const rule of BLOCKED_PYTHON_PATTERNS) {
    if (rule.re.test(stripped)) {
      return {
        ok: false,
        errorType: "security",
        error: rule.msg,
      };
    }
  }

  if (/\basync\s+def\b/.test(stripped)) {
    return {
      ok: false,
      errorType: "unsupported",
      error: "async def coroutines are not supported yet. Use synchronous Python for step tracing.",
    };
  }

  // Detect LeetCode `class Solution:` methods first
  const solMatch = source.match(/^\s*class\s+Solution\b[^:]*:\s*$/m);
  if (solMatch && solMatch.index !== undefined) {
    const afterSol = source.slice(solMatch.index + solMatch[0].length);
    const methodRe = /^\s{2,8}def\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)/gm;
    const methods: Array<{ name: string; params: string }> = [];
    let m: RegExpExecArray | null;
    while ((m = methodRe.exec(afterSol)) !== null) {
      if (m[1] !== "__init__") {
        methods.push({ name: m[1], params: m[2] });
      }
    }
    if (methods.length > 0) {
      const chosen =
        (preferredEntry && methods.find((x) => x.name === preferredEntry)) ||
        methods[0];
      const rawParams = chosen.params
        .split(",")
        .map((p) => p.trim())
        .filter((p) => p.length > 0 && p !== "self" && !p.startsWith("*"));
      return {
        ok: true,
        className: "Solution",
        functionName: chosen.name,
        paramCount: rawParams.length,
      };
    }
  }

  // Fallback: top-level `def foo(...):`
  const topFnRe = /^def\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)/gm;
  const funcs: Array<{ name: string; params: string }> = [];
  let fm: RegExpExecArray | null;
  while ((fm = topFnRe.exec(source)) !== null) {
    funcs.push({ name: fm[1], params: fm[2] });
  }
  if (funcs.length > 0) {
    const chosen =
      (preferredEntry && funcs.find((x) => x.name === preferredEntry)) ||
      funcs[0];
    const rawParams = chosen.params
      .split(",")
      .map((p) => p.trim())
      .filter((p) => p.length > 0 && !p.startsWith("*"));
    return {
      ok: true,
      className: null,
      functionName: chosen.name,
      paramCount: rawParams.length,
    };
  }

  return {
    ok: false,
    errorType: "unsupported",
    error:
      "No LeetCode `class Solution:` method or top-level `def` function found.",
  };
}
