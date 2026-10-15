import { describe, expect, it } from "vitest";

import { CODE_CLASSES, escapeCodeHtml, highlightToHtml, isCpp, tokenizeCpp } from "./highlight";

/** What a piece of source was read as, as `kind:value` — coalesced plain runs and all. */
function pairs(source: string): string[] {
  return tokenizeCpp(source).map((token) => `${token.kind}:${token.value}`);
}

/** The source a token list spells out, whatever it decided each piece was. */
function joined(source: string): string {
  return tokenizeCpp(source)
    .map((token) => token.value)
    .join("");
}

describe("reading C++", () => {
  it("colours the words, literals and numbers a step is made of", () => {
    expect(pairs('  auto * ngnt = Ndmspc::NGnTree::Open("NSingleBinning01Gaus.root");')).toEqual([
      "plain:  ",
      "keyword:auto",
      "plain: * ngnt = Ndmspc::NGnTree::Open(",
      'string:"NSingleBinning01Gaus.root"',
      "plain:);",
    ]);
    // A level list is punctuation and numbers, and a call is keywords around plain code.
    expect(pairs("  nav->Reshape('default', {{0}, {1, 2}});")).toEqual([
      "plain:  nav->Reshape(",
      "string:'default'",
      "plain:, {{",
      "number:0",
      "plain:}, {",
      "number:1",
      "plain:, ",
      "number:2",
      "plain:}});",
    ]);
    expect(pairs("return 0;")[0]).toBe("keyword:return");
    expect(pairs("return 0;")[1]).toBe("plain: ");
    expect(pairs("return 0;")[2]).toBe("number:0");
  });

  it("reads a directive as its own line, and a comment as one piece", () => {
    expect(pairs("#include <ndmspc/core/NGnTree.h>\n")).toEqual([
      "preprocessor:#include <ndmspc/core/NGnTree.h>",
      "plain:\n",
    ]);
    expect(pairs('x = 1; // a "quote"\n')).toEqual([
      "plain:x = ",
      "number:1",
      "plain:; ",
      'comment:// a "quote"',
      "plain:\n",
    ]);
    expect(pairs('x = 1; /* a "quote" */')).toEqual([
      "plain:x = ",
      "number:1",
      "plain:; ",
      'comment:/* a "quote" */',
    ]);
    // A directive after a comment still starts its line: a comment is whitespace to the language, so the
    // whitespace stays plain and the directive begins at its `#`.
    expect(pairs("/* c */ #define X 1")).toEqual([
      "comment:/* c */",
      "plain: ",
      "preprocessor:#define X 1",
    ]);
  });

  it("reads a literal as one piece, escapes and all", () => {
    expect(pairs('x = "a\\"b";')).toEqual(["plain:x = ", 'string:"a\\"b"', "plain:;"]);
    expect(pairs("c = '\\n';")).toEqual(["plain:c = ", "string:'\\n'", "plain:;"]);
    expect(pairs('auto * r = R"x(a "b" c)x";')).toEqual([
      "keyword:auto",
      "plain: * r = ",
      'string:R"x(a "b" c)x"',
      "plain:;",
    ]);
    // A `//` inside a literal is part of the literal, not the start of a comment.
    expect(pairs('s = "http://x";')).toEqual(["plain:s = ", 'string:"http://x"', "plain:;"]);
  });

  it("knows a number from an identifier, and an exponent from a minus", () => {
    expect(pairs("x = 1e-9;")[1]).toBe("number:1e-9");
    expect(pairs("x = 0x1f;")[1]).toBe("number:0x1f");
    expect(pairs("x = 2.5;")[1]).toBe("number:2.5");
    // `x-1` is not one number: the sign belongs to an exponent only.
    expect(pairs("return y-1;")).toEqual(["keyword:return", "plain: y-", "number:1", "plain:;"]);
  });

  it("takes an unterminated comment or literal to the end rather than giving up", () => {
    expect(pairs("x = 1; /* never closed")).toEqual([
      "plain:x = ",
      "number:1",
      "plain:; ",
      "comment:/* never closed",
    ]);
    expect(pairs('s = "never closed')).toEqual(["plain:s = ", 'string:"never closed']);
  });

  it("never changes the code it colours", () => {
    // The property the whole thing rests on: highlighting may only colour, never rewrite — so the
    // tokens have to spell out exactly what came in.
    const sources = [
      "",
      '#include <TFile.h>\n\nvoid probe() { file->Get("ntuple"); }\n',
      'auto * r = R"x(a "b" c)x"; // with a comment\n',
      "/* unterminated",
      "x = 1e-9; y = 0x1f; z = 2.5f;",
      "nav->Draw();\n\n}\n",
    ];
    for (const source of sources) expect(joined(source)).toBe(source);
  });
});

describe("whether a fence is C++", () => {
  it("knows the spellings the language is written under", () => {
    for (const name of ["cpp", "C++", " cxx ", "cc", "h", "hpp"]) expect(isCpp(name)).toBe(true);
    for (const name of ["python", "json", "bash", "", "cmake"]) expect(isCpp(name)).toBe(false);
  });
});

describe("the highlighted HTML", () => {
  it("escapes the code it carries", () => {
    // `<TFile.h>` in a `pre` would otherwise be a tag the browser hides.
    const html = highlightToHtml("#include <TFile.h>");
    expect(html).toContain("&lt;TFile.h&gt;");
    expect(html).not.toContain("<TFile.h>");
    expect(escapeCodeHtml("a & b < c \"d\" 'e'")).toBe(
      "a &amp; b &lt; c &quot;d&quot; &#39;e&#39;",
    );
  });

  it("leaves text that is already escaped alone", () => {
    // marked hands a fence over escaped when it came from inline HTML: escaping it twice would show `&lt;`.
    expect(highlightToHtml("&lt;TFile.h&gt;", true)).toContain("&lt;TFile.h&gt;");
    expect(highlightToHtml("&lt;TFile.h&gt;", true)).not.toContain("&amp;lt;");
  });

  it("wraps the code in spans and nothing else", () => {
    // What is emitted has to survive the markdown sanitizer, which keeps a `span` and its class: strip
    // the spans and what is left is the code, escaped.
    const source = 'auto * x = 1; // "code"';
    const html = highlightToHtml(source);

    expect(html.replace(/<\/?span[^>]*>/g, "")).toBe(escapeCodeHtml(source));
    const classes = [...html.matchAll(/class="([^"]+)"/g)].map((match) => match[1]!);
    expect(classes.length).toBeGreaterThan(0);
    for (const name of classes) expect(Object.values(CODE_CLASSES)).toContain(name);
    expect(html).toBe(
      '<span class="text-amber-600">auto</span>' +
        '<span class="text-foreground"> * x = </span>' +
        '<span class="text-sky-600">1</span>' +
        '<span class="text-foreground">; </span>' +
        '<span class="text-muted-foreground">// &quot;code&quot;</span>',
    );
  });
});
