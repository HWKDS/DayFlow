import { tokenizeC, type CToken } from "@/lib/visualizer/c/lexer";

export interface CType {
  base: string; // "int", "char", "double", "void", "bool", "long", "ListNode", "TreeNode", etc.
  pointerDepth: number;
  isStruct?: boolean;
}

export interface CFieldDecl {
  name: string;
  type: CType;
}

export interface CStructDef {
  name: string;
  fields: CFieldDecl[];
  line: number;
}

export interface CParam {
  name: string;
  type: CType;
  isArray?: boolean;
}

export interface CFunctionDef {
  name: string;
  returnType: CType;
  params: CParam[];
  body: CBlockStmt;
  line: number;
}

export type CStmt =
  | CBlockStmt
  | CVarDeclStmt
  | CExprStmt
  | CIfStmt
  | CWhileStmt
  | CForStmt
  | CDoWhileStmt
  | CReturnStmt
  | CBreakStmt
  | CContinueStmt;

export interface CBlockStmt { kind: "block"; body: CStmt[]; line: number }
export interface CVarDeclStmt {
  kind: "var";
  decls: Array<{ name: string; type: CType; arraySize: CExpr | null; init: CExpr | null; initList?: CExpr[] }>;
  line: number;
}
export interface CExprStmt { kind: "expr"; expr: CExpr | null; line: number }
export interface CIfStmt { kind: "if"; test: CExpr; consequent: CStmt; alternate: CStmt | null; line: number }
export interface CWhileStmt { kind: "while"; test: CExpr; body: CStmt; line: number }
export interface CForStmt { kind: "for"; init: CVarDeclStmt | CExpr | null; test: CExpr | null; update: CExpr | null; body: CStmt; line: number }
export interface CDoWhileStmt { kind: "dowhile"; body: CStmt; test: CExpr; line: number }
export interface CReturnStmt { kind: "return"; value: CExpr | null; line: number }
export interface CBreakStmt { kind: "break"; line: number }
export interface CContinueStmt { kind: "continue"; line: number }

export type CExpr =
  | { kind: "num"; value: number; isFloat: boolean; line: number }
  | { kind: "str"; value: string; line: number }
  | { kind: "char"; value: number; charStr: string; line: number }
  | { kind: "null"; line: number }
  | { kind: "bool"; value: boolean; line: number }
  | { kind: "id"; name: string; line: number }
  | { kind: "unary"; op: string; arg: CExpr; line: number }
  | { kind: "postfix"; op: string; arg: CExpr; line: number }
  | { kind: "binary"; op: string; left: CExpr; right: CExpr; line: number }
  | { kind: "assign"; op: string; left: CExpr; right: CExpr; line: number }
  | { kind: "ternary"; test: CExpr; consequent: CExpr; alternate: CExpr; line: number }
  | { kind: "call"; callee: string; args: CExpr[]; line: number }
  | { kind: "index"; object: CExpr; index: CExpr; line: number }
  | { kind: "member"; object: CExpr; property: string; viaPointer: boolean; line: number }
  | { kind: "cast"; type: CType; arg: CExpr; line: number }
  | { kind: "sizeof"; targetType: CType | null; expr: CExpr | null; line: number };

export interface CProgram {
  structs: CStructDef[];
  functions: CFunctionDef[];
  typedefs: Record<string, CType>;
}

const BASE_TYPE_KWS = new Set([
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
]);

const QUALIFIERS = new Set(["const", "static", "extern", "volatile", "register"]);

export function parseCProgram(
  source: string
): { ok: true; program: CProgram } | { ok: false; error: string; errorType: "compile" | "unsupported" | "security" } {
  const lex = tokenizeC(source);
  if (!lex.ok) return lex;
  const tokens = lex.tokens;
  let pos = 0;
  const typedefs: Record<string, CType> = {};
  const structs: CStructDef[] = [];
  const functions: CFunctionDef[] = [];

  const peek = (offset = 0): CToken => tokens[Math.min(pos + offset, tokens.length - 1)];
  const advance = (): CToken => tokens[Math.min(pos++, tokens.length - 1)];
  const match = (val: string): boolean => {
    if (peek().value === val) {
      advance();
      return true;
    }
    return false;
  };
  const expect = (val: string): CToken => {
    const t = peek();
    if (t.value !== val) {
      throw new Error(`Line ${t.line}: Expected '${val}', got '${t.value || "end of input"}'.`);
    }
    return advance();
  };

  function isTypeStart(offset = 0): boolean {
    const t = peek(offset);
    if (t.kind === "kw" && (BASE_TYPE_KWS.has(t.value) || QUALIFIERS.has(t.value) || t.value === "struct")) {
      return true;
    }
    if (t.kind === "id" && typedefs[t.value]) return true;
    return false;
  }

  function parseType(): CType {
    while (peek().kind === "kw" && QUALIFIERS.has(peek().value)) advance();
    let base = "int";
    let isStruct = false;

    if (peek().value === "struct") {
      advance();
      isStruct = true;
      const nameTok = peek();
      if (nameTok.kind !== "id") {
        throw new Error(`Line ${nameTok.line}: Expected struct name.`);
      }
      base = advance().value;
    } else if (peek().kind === "kw" && BASE_TYPE_KWS.has(peek().value)) {
      const parts: string[] = [];
      while (peek().kind === "kw" && (BASE_TYPE_KWS.has(peek().value) || QUALIFIERS.has(peek().value))) {
        const v = advance().value;
        if (!QUALIFIERS.has(v)) parts.push(v);
      }
      base = parts.includes("double") || parts.includes("float")
        ? "double"
        : parts.includes("char")
          ? "char"
          : parts.includes("bool") || parts.includes("_Bool")
            ? "bool"
            : parts.includes("void")
              ? "void"
              : "int";
    } else if (peek().kind === "id" && typedefs[peek().value]) {
      const td = typedefs[advance().value];
      base = td.base;
      isStruct = td.isStruct ?? false;
    } else {
      throw new Error(`Line ${peek().line}: Expected type name, got '${peek().value}'.`);
    }

    while (peek().kind === "kw" && QUALIFIERS.has(peek().value)) advance();
    let pointerDepth = 0;
    while (match("*")) {
      pointerDepth++;
      while (peek().kind === "kw" && QUALIFIERS.has(peek().value)) advance();
    }
    return { base, pointerDepth, isStruct };
  }

  function parseStructBody(name: string, line: number): CStructDef {
    expect("{");
    const fields: CFieldDecl[] = [];
    while (peek().value !== "}" && peek().kind !== "eof") {
      const baseType = parseType();
      while (true) {
        let pd = baseType.pointerDepth;
        while (match("*")) pd++;
        const fTok = advance();
        if (fTok.kind !== "id") {
          throw new Error(`Line ${fTok.line}: Expected struct field name.`);
        }
        // Ignore optional array bracket on field if any
        if (match("[")) {
          while (peek().value !== "]" && peek().kind !== "eof") advance();
          expect("]");
          pd++;
        }
        fields.push({ name: fTok.value, type: { ...baseType, pointerDepth: pd } });
        if (!match(",")) break;
      }
      expect(";");
    }
    expect("}");
    return { name, fields, line };
  }

  function parseBlock(): CBlockStmt {
    const line = peek().line;
    expect("{");
    const body: CStmt[] = [];
    while (peek().value !== "}" && peek().kind !== "eof") {
      body.push(parseStmt());
    }
    expect("}");
    return { kind: "block", body, line };
  }

  function parseVarDecl(requireSemi = true): CVarDeclStmt {
    const line = peek().line;
    const baseType = parseType();
    const decls: CVarDeclStmt["decls"] = [];

    while (true) {
      let pd = baseType.pointerDepth;
      while (match("*")) pd++;
      const nameTok = advance();
      if (nameTok.kind !== "id") {
        throw new Error(`Line ${nameTok.line}: Expected variable name, got '${nameTok.value}'.`);
      }
      let arraySize: CExpr | null = null;
      if (match("[")) {
        if (peek().value !== "]") {
          arraySize = parseExpr();
        } else {
          arraySize = { kind: "num", value: -1, isFloat: false, line: nameTok.line };
        }
        expect("]");
      }
      let init: CExpr | null = null;
      let initList: CExpr[] | undefined;
      if (match("=")) {
        if (peek().value === "{") {
          advance();
          initList = [];
          while (peek().value !== "}" && peek().kind !== "eof") {
            initList.push(parseAssign());
            if (!match(",")) break;
          }
          expect("}");
        } else {
          init = parseAssign();
        }
      }
      decls.push({
        name: nameTok.value,
        type: { ...baseType, pointerDepth: pd },
        arraySize,
        init,
        initList,
      });
      if (!match(",")) break;
    }

    if (requireSemi) expect(";");
    return { kind: "var", decls, line };
  }

  function parseStmt(): CStmt {
    const t = peek();
    if (t.value === "{") return parseBlock();
    if (t.value === ";") {
      advance();
      return { kind: "expr", expr: null, line: t.line };
    }
    if (t.value === "goto") {
      throw new Error(`UNSUPPORTED: Line ${t.line}: 'goto' is not supported by the C visualizer.`);
    }
    if (t.value === "if") {
      advance();
      expect("(");
      const test = parseExpr();
      expect(")");
      const consequent = parseStmt();
      const alternate = match("else") ? parseStmt() : null;
      return { kind: "if", test, consequent, alternate, line: t.line };
    }
    if (t.value === "while") {
      advance();
      expect("(");
      const test = parseExpr();
      expect(")");
      const body = parseStmt();
      return { kind: "while", test, body, line: t.line };
    }
    if (t.value === "do") {
      advance();
      const body = parseStmt();
      expect("while");
      expect("(");
      const test = parseExpr();
      expect(")");
      expect(";");
      return { kind: "dowhile", body, test, line: t.line };
    }
    if (t.value === "for") {
      advance();
      expect("(");
      let init: CVarDeclStmt | CExpr | null = null;
      if (peek().value !== ";") {
        if (isTypeStart()) {
          init = parseVarDecl(false);
        } else {
          init = parseExpr();
        }
      }
      expect(";");
      const test = peek().value !== ";" ? parseExpr() : null;
      expect(";");
      const update = peek().value !== ")" ? parseExpr() : null;
      expect(")");
      const body = parseStmt();
      return { kind: "for", init, test, update, body, line: t.line };
    }
    if (t.value === "return") {
      advance();
      const value = peek().value !== ";" ? parseExpr() : null;
      expect(";");
      return { kind: "return", value, line: t.line };
    }
    if (t.value === "break") {
      advance();
      expect(";");
      return { kind: "break", line: t.line };
    }
    if (t.value === "continue") {
      advance();
      expect(";");
      return { kind: "continue", line: t.line };
    }
    if (isTypeStart()) {
      return parseVarDecl(true);
    }
    const expr = parseExpr();
    expect(";");
    return { kind: "expr", expr, line: t.line };
  }

  function parseExpr(): CExpr {
    return parseAssign();
  }

  function parseAssign(): CExpr {
    const left = parseTernary();
    const op = peek().value;
    if (["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^="].includes(op)) {
      const line = advance().line;
      const right = parseAssign();
      return { kind: "assign", op, left, right, line };
    }
    return left;
  }

  function parseTernary(): CExpr {
    const test = parseLogicalOr();
    if (match("?")) {
      const consequent = parseExpr();
      expect(":");
      const alternate = parseTernary();
      return { kind: "ternary", test, consequent, alternate, line: test.line };
    }
    return test;
  }

  function parseBinary(ops: string[], next: () => CExpr): CExpr {
    let left = next();
    while (ops.includes(peek().value)) {
      const tok = advance();
      const right = next();
      left = { kind: "binary", op: tok.value, left, right, line: tok.line };
    }
    return left;
  }

  const parseLogicalOr = () => parseBinary(["||"], parseLogicalAnd);
  const parseLogicalAnd = () => parseBinary(["&&"], parseBitOr);
  const parseBitOr = () => parseBinary(["|"], parseBitXor);
  const parseBitXor = () => parseBinary(["^"], parseBitAnd);
  const parseBitAnd = () => parseBinary(["&"], parseEq);
  const parseEq = () => parseBinary(["==", "!="], parseRel);
  const parseRel = () => parseBinary(["<", "<=", ">", ">="], parseShift);
  const parseShift = () => parseBinary(["<<", ">>"], parseAdd);
  const parseAdd = () => parseBinary(["+", "-"], parseMul);
  const parseMul = () => parseBinary(["*", "/", "%"], parseUnary);

  function parseUnary(): CExpr {
    const t = peek();
    if (t.value === "sizeof") {
      advance();
      if (match("(")) {
        if (isTypeStart()) {
          const ty = parseType();
          expect(")");
          return { kind: "sizeof", targetType: ty, expr: null, line: t.line };
        }
        const inner = parseExpr();
        expect(")");
        return { kind: "sizeof", targetType: null, expr: inner, line: t.line };
      }
      const inner = parseUnary();
      return { kind: "sizeof", targetType: null, expr: inner, line: t.line };
    }
    if (t.value === "(" && isTypeStart(1)) {
      const saved = pos;
      try {
        advance();
        const ty = parseType();
        if (match(")")) {
          const arg = parseUnary();
          return { kind: "cast", type: ty, arg, line: t.line };
        }
      } catch {
        // Fall through to primary parenthesized expr
      }
      pos = saved;
    }
    if (["+", "-", "!", "~", "*", "&", "++", "--"].includes(t.value)) {
      const op = advance().value;
      const arg = parseUnary();
      return { kind: "unary", op, arg, line: t.line };
    }
    return parsePostfix();
  }

  function parsePostfix(): CExpr {
    let expr = parsePrimary();
    while (true) {
      if (match("[")) {
        const index = parseExpr();
        expect("]");
        expr = { kind: "index", object: expr, index, line: expr.line };
      } else if (match("->")) {
        const prop = advance();
        if (prop.kind !== "id") {
          throw new Error(`Line ${prop.line}: Expected field name after '->'.`);
        }
        expr = { kind: "member", object: expr, property: prop.value, viaPointer: true, line: prop.line };
      } else if (match(".")) {
        const prop = advance();
        if (prop.kind !== "id") {
          throw new Error(`Line ${prop.line}: Expected field name after '.'.`);
        }
        expr = { kind: "member", object: expr, property: prop.value, viaPointer: false, line: prop.line };
      } else if (peek().value === "++" || peek().value === "--") {
        const op = advance().value;
        expr = { kind: "postfix", op, arg: expr, line: expr.line };
      } else {
        break;
      }
    }
    return expr;
  }

  function parsePrimary(): CExpr {
    const t = peek();
    if (t.kind === "num") {
      advance();
      const cleaned = t.value.replace(/[uUlLfF]+$/, "");
      const isFloat = cleaned.includes(".");
      return {
        kind: "num",
        value: cleaned.startsWith("0x") || cleaned.startsWith("0X")
          ? parseInt(cleaned, 16)
          : Number(cleaned),
        isFloat,
        line: t.line,
      };
    }
    if (t.kind === "str") {
      advance();
      return { kind: "str", value: t.value, line: t.line };
    }
    if (t.kind === "char") {
      advance();
      return { kind: "char", value: t.value.charCodeAt(0) || 0, charStr: t.value, line: t.line };
    }
    if (t.value === "NULL") {
      advance();
      return { kind: "null", line: t.line };
    }
    if (t.value === "true" || t.value === "false") {
      advance();
      return { kind: "bool", value: t.value === "true", line: t.line };
    }
    if (t.kind === "id") {
      advance();
      if (match("(")) {
        const args: CExpr[] = [];
        while (peek().value !== ")" && peek().kind !== "eof") {
          args.push(parseAssign());
          if (!match(",")) break;
        }
        expect(")");
        return { kind: "call", callee: t.value, args, line: t.line };
      }
      return { kind: "id", name: t.value, line: t.line };
    }
    if (match("(")) {
      const inner = parseExpr();
      expect(")");
      return inner;
    }
    throw new Error(`Line ${t.line}: Unexpected token '${t.value || "end of input"}'.`);
  }

  try {
    while (peek().kind !== "eof") {
      const t = peek();

      if (t.value === "union") {
        throw new Error(`UNSUPPORTED: Line ${t.line}: C unions are not supported yet.`);
      }

      if (t.value === "typedef") {
        advance();
        if (peek().value === "struct") {
          const line = advance().line;
          const tag = peek().kind === "id" ? advance().value : `AnonStruct_${structs.length}`;
          if (peek().value === "{") {
            const def = parseStructBody(tag, line);
            structs.push(def);
          }
          const aliasTok = advance();
          if (aliasTok.kind === "id") {
            typedefs[aliasTok.value] = { base: tag, pointerDepth: 0, isStruct: true };
          }
          expect(";");
        } else {
          const target = parseType();
          const aliasTok = advance();
          if (aliasTok.kind === "id") typedefs[aliasTok.value] = target;
          expect(";");
        }
        continue;
      }

      if (t.value === "struct" && peek(2).value === "{") {
        const line = advance().line;
        const name = advance().value;
        structs.push(parseStructBody(name, line));
        expect(";");
        continue;
      }

      const retType = parseType();
      const nameTok = advance();
      if (nameTok.kind !== "id") {
        throw new Error(`Line ${nameTok.line}: Expected function or declaration name, got '${nameTok.value}'.`);
      }

      if (match("(")) {
        const params: CParam[] = [];
        while (peek().value !== ")" && peek().kind !== "eof") {
          if (peek().value === "void" && peek(1).value === ")") {
            advance();
            break;
          }
          const pType = parseType();
          let pd = pType.pointerDepth;
          while (match("*")) pd++;
          const pName = peek().kind === "id" ? advance().value : `arg${params.length}`;
          let isArray = false;
          if (match("[")) {
            isArray = true;
            while (peek().value !== "]" && peek().kind !== "eof") advance();
            expect("]");
            pd++;
          }
          params.push({ name: pName, type: { ...pType, pointerDepth: pd }, isArray });
          if (!match(",")) break;
        }
        expect(")");
        if (match(";")) {
          // Forward prototype — ignore safely
          continue;
        }
        const body = parseBlock();
        functions.push({
          name: nameTok.value,
          returnType: retType,
          params,
          body,
          line: nameTok.line,
        });
      } else {
        // Top-level global variable ignored safely or skip until ';'
        while (peek().value !== ";" && peek().kind !== "eof") advance();
        expect(";");
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.startsWith("UNSUPPORTED:")) {
      return { ok: false, errorType: "unsupported", error: msg.replace("UNSUPPORTED:", "").trim() };
    }
    return { ok: false, errorType: "compile", error: msg };
  }

  return { ok: true, program: { structs, functions, typedefs } };
}
