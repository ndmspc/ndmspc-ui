import { describe, expect, it } from "vitest";

import { rootLatexTokens } from "./rootLatex";

describe("reading ROOT TLatex", () => {
  it("leaves plain text alone", () => {
    expect(rootLatexTokens("FT0M (%)")).toEqual([{ kind: "text", text: "FT0M (%)" }]);
    expect(rootLatexTokens("Inv. mass (GeV/c)")).toEqual([
      { kind: "text", text: "Inv. mass (GeV/c)" },
    ]);
  });

  it("turns a #symbol into its Unicode character", () => {
    expect(rootLatexTokens("#eta")).toEqual([{ kind: "text", text: "η" }]);
    expect(rootLatexTokens("#Delta")).toEqual([{ kind: "text", text: "Δ" }]);
    // An unknown symbol keeps its word, without the `#`.
    expect(rootLatexTokens("#foo")).toEqual([{ kind: "text", text: "foo" }]);
  });

  it("turns _{...}/^{...} into sub- and superscripts", () => {
    expect(rootLatexTokens("p_{T} (GeV/c)")).toEqual([
      { kind: "text", text: "p" },
      { kind: "sub", text: "T" },
      { kind: "text", text: " (GeV/c)" },
    ]);
    expect(rootLatexTokens("GeV/c^{2}")).toEqual([
      { kind: "text", text: "GeV/c" },
      { kind: "sup", text: "2" },
    ]);
    // A bare `^`/`_` takes the single character after it, and the content may carry a symbol.
    expect(rootLatexTokens("x^2")).toEqual([
      { kind: "text", text: "x" },
      { kind: "sup", text: "2" },
    ]);
    expect(rootLatexTokens("#Delta^{++}")).toEqual([
      { kind: "text", text: "Δ" },
      { kind: "sup", text: "++" },
    ]);
  });
});
