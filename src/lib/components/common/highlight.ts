/**
 * NDMSPC UI — highlighting the code a room hands over.
 *
 * A combination is written out as a C++ macro, and a room's message can carry a fenced block: both are
 * *code*, and both are coloured by this one tokenizer rather than by a highlighting library. The library
 * is published and lazily loads what it must (marked, KaTeX, mermaid, jsroot); what a `pre` needs is a
 * handful of classes, not a grammar.
 *
 * It is deliberately shallow — comments, literals, numbers, preprocessor lines, keywords — and it never
 * rewrites the text: the tokens concatenate back to exactly what came in, so highlighting can only ever
 * colour code, never change it. A language it does not know is not highlighted at all.
 */

/** What one piece of code is, for the classes that colour it. */
export type NdmspcCodeTokenKind =
  | "plain"
  | "comment"
  | "string"
  | "number"
  | "keyword"
  | "preprocessor";

/** One piece of source, and what it is. */
export interface NdmspcCodeToken {
  kind: NdmspcCodeTokenKind;
  value: string;
}

/**
 * The class each kind of code is shown with.
 *
 * The palette is the one the app already colours data with (see `JsonTree`): literals emerald, numbers
 * sky, language words amber, and everything else the foreground.
 */
export const CODE_CLASSES: Record<NdmspcCodeTokenKind, string> = {
  plain: "text-foreground",
  comment: "text-muted-foreground",
  string: "text-emerald-600",
  number: "text-sky-600",
  keyword: "text-amber-600",
  preprocessor: "text-amber-600",
};

/** The C++ words worth colouring (a language's own, not every name a macro happens to use). */
const KEYWORDS = new Set([
  "alignas",
  "alignof",
  "auto",
  "bool",
  "break",
  "case",
  "catch",
  "char",
  "class",
  "const",
  "constexpr",
  "const_cast",
  "continue",
  "decltype",
  "default",
  "delete",
  "do",
  "double",
  "dynamic_cast",
  "else",
  "enum",
  "explicit",
  "extern",
  "false",
  "float",
  "for",
  "friend",
  "goto",
  "if",
  "inline",
  "int",
  "long",
  "mutable",
  "namespace",
  "new",
  "noexcept",
  "nullptr",
  "operator",
  "override",
  "private",
  "protected",
  "public",
  "register",
  "reinterpret_cast",
  "return",
  "short",
  "signed",
  "sizeof",
  "static",
  "static_assert",
  "static_cast",
  "struct",
  "switch",
  "template",
  "this",
  "throw",
  "true",
  "try",
  "typedef",
  "typeid",
  "typename",
  "union",
  "unsigned",
  "using",
  "virtual",
  "void",
  "volatile",
  "while",
]);

const IDENT_START = /[A-Za-z_]/;
const IDENT_PART = /[A-Za-z0-9_]/;
const DIGIT = /[0-9]/;

/** Whether a code fence's language is C++ (the languages this tokenizer knows). */
export function isCpp(language: string): boolean {
  const name = language.trim().toLowerCase();
  return (
    name === "cpp" ||
    name === "c++" ||
    name === "cxx" ||
    name === "cc" ||
    name === "h" ||
    name === "hpp"
  );
}

/**
 * Split C++ source into the pieces worth colouring.
 *
 * Anything it does not recognise is plain text, and an unterminated comment or literal simply runs to the
 * end — a macro being read is not a file being compiled, so nothing here throws or gives up.
 */
export function tokenizeCpp(source: string): NdmspcCodeToken[] {
  const tokens: NdmspcCodeToken[] = [];
  const push = (kind: NdmspcCodeTokenKind, value: string): void => {
    if (value === "") return;
    const last = tokens[tokens.length - 1];
    if (last !== undefined && last.kind === kind) last.value += value;
    else tokens.push({ kind, value });
  };

  let index = 0;
  let lineStart = true; // whether only whitespace has been seen on this line (for a `#` directive)
  while (index < source.length) {
    const rest = source.slice(index);

    // A preprocessor line: `#` first on its line, to the end of that line.
    if (lineStart && rest[0] === "#") {
      const end = source.indexOf("\n", index);
      const line = end === -1 ? rest : source.slice(index, end);
      push("preprocessor", line);
      index += line.length;
      continue;
    }

    // Comments.
    if (rest.startsWith("//")) {
      const end = source.indexOf("\n", index);
      const comment = end === -1 ? rest : source.slice(index, end);
      push("comment", comment);
      index += comment.length;
      continue;
    }
    if (rest.startsWith("/*")) {
      const end = source.indexOf("*/", index + 2);
      const comment = end === -1 ? rest : source.slice(index, end + 2);
      push("comment", comment);
      index += comment.length;
      continue;
    }

    const character = rest[0]!;

    // A string or character literal, with escapes; `R"(…)"` raw strings included.
    if (character === '"' || character === "'") {
      const literal = readLiteral(source, index, character);
      push("string", literal);
      lineStart = false;
      index += literal.length;
      continue;
    }
    if (character === "R" && rest[1] === '"') {
      const literal = readRawString(source, index);
      if (literal !== "") {
        push("string", literal);
        lineStart = false;
        index += literal.length;
        continue;
      }
    }

    // A number: digits, and the letters/exponents a C++ literal may carry.
    if (DIGIT.test(character)) {
      let end = index;
      while (end < source.length) {
        const next = source[end]!;
        if (DIGIT.test(next) || IDENT_PART.test(next) || next === "." || next === "'") {
          end++;
          continue;
        }
        // A sign belongs to the number only as part of an exponent: 1e-9.
        if ((next === "+" || next === "-") && /[eEpP]/.test(source[end - 1] ?? "")) {
          end++;
          continue;
        }
        break;
      }
      push("number", source.slice(index, end));
      lineStart = false;
      index = end;
      continue;
    }

    // An identifier — a keyword when the language says so.
    if (IDENT_START.test(character)) {
      let end = index;
      while (end < source.length && IDENT_PART.test(source[end]!)) end++;
      const word = source.slice(index, end);
      push(KEYWORDS.has(word) ? "keyword" : "plain", word);
      lineStart = false;
      index = end;
      continue;
    }

    // Everything else: one character of plain text (coalesced by `push`). Only whitespace keeps a line
    // "empty", which is what a `#` directive needs to be recognised after it.
    push("plain", character);
    if (character === "\n") lineStart = true;
    else if (character !== " " && character !== "\t" && character !== "\r") lineStart = false;
    index++;
  }

  return tokens;
}

/** A quoted literal from its opening quote to its matching one, honouring `\` escapes. */
function readLiteral(source: string, start: number, quote: string): string {
  let index = start + 1;
  while (index < source.length) {
    const character = source[index]!;
    if (character === "\\") {
      index += 2;
      continue;
    }
    index++;
    if (character === quote) break;
  }
  return source.slice(start, Math.min(index, source.length));
}

/** A raw string literal (`R"delim( … )delim"`), or "" when this is not one. */
function readRawString(source: string, start: number): string {
  const open = source.indexOf("(", start + 2);
  if (open === -1) return "";
  const delimiter = source.slice(start + 2, open);
  const close = source.indexOf(`)${delimiter}"`, open + 1);
  return close === -1 ? source.slice(start) : source.slice(start, close + delimiter.length + 2);
}

/** Escape the five characters that would otherwise be read as markup. */
export function escapeCodeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * C++ source as highlighted HTML — for the one place a rendered object sets HTML (the markdown
 * renderer, whose fences are shown through it). Every span carries one class from {@link CODE_CLASSES}
 * and nothing else, so what is emitted is markup this app produced, never the code's own text.
 *
 * @param source The code.
 * @param alreadyEscaped Whether `source` is already entity-escaped (marked hands a fence over escaped
 *        when it came from inline HTML): it is then left as it is rather than escaped twice.
 */
export function highlightToHtml(source: string, alreadyEscaped = false): string {
  return tokenizeCpp(source)
    .map((token) => {
      const text = alreadyEscaped ? token.value : escapeCodeHtml(token.value);
      return `<span class="${CODE_CLASSES[token.kind]}">${text}</span>`;
    })
    .join("");
}
