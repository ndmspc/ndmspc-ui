/**
 * NDMSPC UI — ROOT TLatex → display text.
 *
 * ROOT writes an axis title in TLatex: `#eta`, `p_{T} (GeV/c^{2})`, `#Delta`. This turns the common
 * parts into what a label can show — `#name` into its Unicode symbol, `_{...}`/`^{...}` into sub- and
 * superscripts, the rest through untouched. It is a display helper, not a full TLatex engine: an
 * unknown `#word` loses its `#` rather than showing it.
 */
import { Fragment } from "react";
import type { ReactNode } from "react";

/** One parsed piece: literal text, or the content of a sub- or superscript. */
export type RootLatexToken = { kind: "text"; text: string } | { kind: "sub" | "sup"; text: string };

/** The TLatex symbols an axis title actually uses; anything else keeps its word without the `#`. */
const SYMBOLS: Record<string, string> = {
  // Greek, lower case.
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  vartheta: "ϑ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  varsigma: "ς",
  tau: "τ",
  upsilon: "υ",
  phi: "φ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  // Greek, upper case.
  Alpha: "Α",
  Beta: "Β",
  Gamma: "Γ",
  Delta: "Δ",
  Epsilon: "Ε",
  Zeta: "Ζ",
  Eta: "Η",
  Theta: "Θ",
  Iota: "Ι",
  Kappa: "Κ",
  Lambda: "Λ",
  Mu: "Μ",
  Nu: "Ν",
  Xi: "Ξ",
  Omicron: "Ο",
  Pi: "Π",
  Rho: "Ρ",
  Sigma: "Σ",
  Tau: "Τ",
  Upsilon: "Υ",
  Phi: "Φ",
  Chi: "Χ",
  Psi: "Ψ",
  Omega: "Ω",
  // Operators and marks.
  pm: "±",
  mp: "∓",
  times: "×",
  div: "÷",
  cdot: "·",
  ge: "≥",
  le: "≤",
  neq: "≠",
  equiv: "≡",
  approx: "≈",
  propto: "∝",
  infty: "∞",
  sqrt: "√",
  sum: "∑",
  prod: "∏",
  int: "∫",
  partial: "∂",
  nabla: "∇",
  rightarrow: "→",
  leftarrow: "←",
  uparrow: "↑",
  downarrow: "↓",
  to: "→",
  leftrightarrow: "↔",
  Rightarrow: "⇒",
  Leftarrow: "⇐",
  deg: "°",
  Angstrom: "Å",
  permil: "‰",
  prime: "′",
  circ: "∘",
  bullet: "•",
  ellipsis: "…",
  hbar: "ħ",
};

/** The symbols in one run of literal text (no sub/superscripts). */
function symbolsOf(text: string): string {
  return text.replace(/#([A-Za-z]+)/g, (_, name: string) => SYMBOLS[name] ?? name);
}

/**
 * Read a TLatex string as a list of pieces: literal text (with `#symbols` resolved) and the content
 * of each `_{...}`/`^{...}` (or the single character after a bare `_`/`^`).
 */
export function rootLatexTokens(text: string): RootLatexToken[] {
  const tokens: RootLatexToken[] = [];
  // A word after `#`, or a `_`/`^` with a braced group or a single character.
  const pattern = /#([A-Za-z]+)|([_^])(?:\{([^}]*)\}|(\S))/g;
  let literal = "";
  let last = 0;
  const flush = () => {
    if (literal !== "") tokens.push({ kind: "text", text: literal });
    literal = "";
  };

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    literal += text.slice(last, match.index);
    if (match[1] !== undefined) {
      literal += SYMBOLS[match[1]] ?? match[1];
    } else {
      flush();
      const inner = symbolsOf(match[3] !== undefined ? match[3] : match[4]);
      tokens.push({ kind: match[2] === "^" ? "sup" : "sub", text: inner });
    }
    last = pattern.lastIndex;
  }
  literal += text.slice(last);
  flush();
  return tokens;
}

/** Render a TLatex string: literal text as it is, `_{...}` as `<sub>`, `^{...}` as `<sup>`. */
export function rootLatex(text: string): ReactNode {
  const tokens = rootLatexTokens(text);
  if (tokens.length === 0) return text;
  if (tokens.length === 1 && tokens[0].kind === "text") return tokens[0].text;
  return tokens.map((token, index) =>
    token.kind === "text" ? (
      <Fragment key={index}>{token.text}</Fragment>
    ) : token.kind === "sup" ? (
      <sup key={index}>{token.text}</sup>
    ) : (
      <sub key={index}>{token.text}</sub>
    ),
  );
}
