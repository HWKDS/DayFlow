export type CTokenKind =
  | "kw"
  | "id"
  | "num"
  | "str"
  | "char"
  | "op"
  | "punct"
  | "eof";

export interface CToken {
  kind: CTokenKind;
  value: string;
  line: number;
}

const C_KEYWORDS = new Set([
  "void",
  "int",
  "long",
  "short",
  "char",
  "float",
  "double",
  "signed",
  "unsigned",
  "bool",
  "_Bool",
  "size_t",
  "const",
  "static",
  "extern",
  "volatile",
  "register",
  "struct",
  "typedef",
  "enum",
  "union",
  "if",
  "else",
  "while",
  "for",
  "do",
  "switch",
  "case",
  "default",
  "break",
  "continue",
  "return",
  "sizeof",
  "goto",
  "NULL",
  "true",
  "false",
]);

const MULTI_OPS = [
  "<<=",
  ">>=",
  "->",
  "++",
  "--",
  "==",
  "!=",
  "<=",
  ">=",
  "&&",
  "||",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "&=",
  "|=",
  "^=",
  "<<",
  ">>",
];

export function tokenizeC(
  source: string
): { ok: true; tokens: CToken[] } | { ok: false; error: string; errorType: "compile" | "unsupported" } {
  const tokens: CToken[] = [];
  let i = 0;
  let line = 1;
  const n = source.length;

  while (i < n) {
    const ch = source[i];

    // Newline
    if (ch === "\n") {
      line++;
      i++;
      continue;
    }

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\r") {
      i++;
      continue;
    }

    // Single-line comment
    if (ch === "/" && source[i + 1] === "/") {
      while (i < n && source[i] !== "\n") i++;
      continue;
    }

    // Block comment
    if (ch === "/" && source[i + 1] === "*") {
      i += 2;
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") line++;
        i++;
      }
      if (i >= n) {
        return { ok: false, errorType: "compile", error: `Line ${line}: Unterminated block comment.` };
      }
      i += 2;
      continue;
    }

    // Preprocessor lines (#include, etc.) — allow standard includes, ignore safely
    if (ch === "#") {
      const start = i;
      while (i < n && source[i] !== "\n") {
        if (source[i] === "\\" && source[i + 1] === "\n") {
          i += 2;
          line++;
          continue;
        }
        i++;
      }
      const directive = source.slice(start, i).trim();
      if (/^#\s*define\b/.test(directive)) {
        // Simple numeric #define support is handled as skipped only for empty/header guards; warn on complex macros later if needed
      }
      continue;
    }

    // String literal
    if (ch === '"') {
      const startLine = line;
      let val = "";
      i++;
      while (i < n && source[i] !== '"') {
        if (source[i] === "\\") {
          i++;
          const esc = source[i++];
          if (esc === "n") val += "\n";
          else if (esc === "t") val += "\t";
          else if (esc === "r") val += "\r";
          else if (esc === "0") val += "\0";
          else val += esc;
        } else {
          if (source[i] === "\n") {
            return { ok: false, errorType: "compile", error: `Line ${startLine}: Unterminated string literal.` };
          }
          val += source[i++];
        }
      }
      if (i >= n) {
        return { ok: false, errorType: "compile", error: `Line ${startLine}: Unterminated string literal.` };
      }
      i++;
      tokens.push({ kind: "str", value: val, line: startLine });
      continue;
    }

    // Char literal
    if (ch === "'") {
      const startLine = line;
      i++;
      let val = "";
      if (source[i] === "\\") {
        i++;
        const esc = source[i++];
        if (esc === "n") val = "\n";
        else if (esc === "t") val = "\t";
        else if (esc === "r") val = "\r";
        else if (esc === "0") val = "\0";
        else val = esc;
      } else {
        val = source[i++] || "";
      }
      if (source[i] !== "'") {
        return { ok: false, errorType: "compile", error: `Line ${startLine}: Invalid character literal.` };
      }
      i++;
      tokens.push({ kind: "char", value: val, line: startLine });
      continue;
    }

    // Number literal (decimal, hex, float)
    if (ch >= "0" && ch <= "9") {
      const start = i;
      if (ch === "0" && (source[i + 1] === "x" || source[i + 1] === "X")) {
        i += 2;
        while (i < n && /[0-9a-fA-F]/.test(source[i])) i++;
      } else {
        while (i < n && /[0-9]/.test(source[i])) i++;
        if (source[i] === "." && source[i + 1] >= "0" && source[i + 1] <= "9") {
          i++;
          while (i < n && /[0-9]/.test(source[i])) i++;
        }
      }
      // Consume integer/float suffixes (u, l, ll, f)
      while (i < n && /[uUlLfF]/.test(source[i])) i++;
      tokens.push({ kind: "num", value: source.slice(start, i), line });
      continue;
    }

    // Identifier / keyword
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < n && /[a-zA-Z0-9_]/.test(source[i])) i++;
      const word = source.slice(start, i);
      tokens.push({
        kind: C_KEYWORDS.has(word) ? "kw" : "id",
        value: word,
        line,
      });
      continue;
    }

    // Multi-char operators
    let matchedOp: string | null = null;
    for (const op of MULTI_OPS) {
      if (source.startsWith(op, i)) {
        matchedOp = op;
        break;
      }
    }
    if (matchedOp) {
      tokens.push({ kind: "op", value: matchedOp, line });
      i += matchedOp.length;
      continue;
    }

    // Single-char ops & punct
    if ("+-*/%=<>!&|^~?:".includes(ch)) {
      tokens.push({ kind: "op", value: ch, line });
      i++;
      continue;
    }
    if ("(){}[];,.".includes(ch)) {
      tokens.push({ kind: "punct", value: ch, line });
      i++;
      continue;
    }

    return { ok: false, errorType: "compile", error: `Line ${line}: Unexpected character '${ch}'.` };
  }

  tokens.push({ kind: "eof", value: "", line });
  return { ok: true, tokens };
}
