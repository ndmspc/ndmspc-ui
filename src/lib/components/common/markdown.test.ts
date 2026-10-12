import { describe, expect, it } from "vitest";

import { parseInline, safeHref } from "./markdown";

describe("parseInline", () => {
  it("reads a link, bold, italic and code", () => {
    expect(parseInline("[Ndmspc](https://ndmspc.gitlab.io/docs)")).toEqual([
      { kind: "link", label: "Ndmspc", href: "https://ndmspc.gitlab.io/docs" },
    ]);
    expect(parseInline("**a**b*c*`d`")).toEqual([
      { kind: "strong", value: "a" },
      { kind: "text", value: "b" },
      { kind: "em", value: "c" },
      { kind: "code", value: "d" },
    ]);
  });

  it("coalesces plain text and leaves an unmatched marker alone", () => {
    expect(parseInline("plain text")).toEqual([{ kind: "text", value: "plain text" }]);
    expect(parseInline("a * b")).toEqual([{ kind: "text", value: "a * b" }]);
  });

  it("does not turn an unsafe href into a link", () => {
    expect(parseInline("[x](javascript:alert(1))")).toEqual([
      { kind: "text", value: "[x](javascript:alert(1))" },
    ]);
  });
});

describe("safeHref", () => {
  it("allows http, https, mailto and site-relative targets", () => {
    expect(safeHref("https://x")).toBe(true);
    expect(safeHref("http://x")).toBe(true);
    expect(safeHref("mailto:a@b")).toBe(true);
    expect(safeHref("/docs")).toBe(true);
    expect(safeHref("#top")).toBe(true);
  });

  it("rejects anything else", () => {
    expect(safeHref("javascript:alert(1)")).toBe(false);
    expect(safeHref("data:text/html,x")).toBe(false);
  });
});
