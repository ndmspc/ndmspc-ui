/**
 * NDMSPC UI — inline markdown for the brand (the parser).
 *
 * A short, single-line string (`NdmspcLogo`'s text): **links**, **bold**, *italic* and `code`. It is
 * not a document renderer — a room's markdown goes through `viewport/renderers/MarkdownRenderer`.
 * `InlineMarkdown` turns these tokens into React nodes, so nothing is ever injected as raw HTML.
 *
 * A link's target is checked: only `http`/`https`/`mailto` and site-relative (`/`, `#`) targets are
 * links; anything else (a `javascript:` URL) is shown as plain text.
 */

/** One piece of a parsed inline-markdown string. */
export type InlineToken =
  | { kind: "text"; value: string }
  | { kind: "link"; label: string; href: string }
  | { kind: "strong"; value: string }
  | { kind: "em"; value: string }
  | { kind: "code"; value: string };

const LINK = /^\[([^\]]+)\]\(\s*([^)\s]+)\s*\)/;
const STRONG = /^\*\*([\s\S]+?)\*\*/;
const CODE = /^`([^`]+)`/;
const EM = /^\*([^*\n]+)\*/;

/** Whether a link target is safe to render as a link (never `javascript:` and the like). */
export function safeHref(href: string): boolean {
  const value = href.trim().toLowerCase();
  return (
    value.startsWith("http://") ||
    value.startsWith("https://") ||
    value.startsWith("mailto:") ||
    value.startsWith("/") ||
    value.startsWith("#")
  );
}

/** Splits a string into inline-markdown tokens; adjacent plain characters are coalesced. */
export function parseInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pushText = (value: string): void => {
    const last = tokens[tokens.length - 1];
    if (last !== undefined && last.kind === "text") last.value += value;
    else tokens.push({ kind: "text", value });
  };

  let rest = text;
  while (rest !== "") {
    const link = LINK.exec(rest);
    if (link !== null && safeHref(link[2])) {
      tokens.push({ kind: "link", label: link[1], href: link[2] });
      rest = rest.slice(link[0].length);
      continue;
    }
    const strong = STRONG.exec(rest);
    if (strong !== null) {
      tokens.push({ kind: "strong", value: strong[1] });
      rest = rest.slice(strong[0].length);
      continue;
    }
    const code = CODE.exec(rest);
    if (code !== null) {
      tokens.push({ kind: "code", value: code[1] });
      rest = rest.slice(code[0].length);
      continue;
    }
    const em = EM.exec(rest);
    if (em !== null) {
      tokens.push({ kind: "em", value: em[1] });
      rest = rest.slice(em[0].length);
      continue;
    }
    pushText(rest[0]);
    rest = rest.slice(1);
  }
  return tokens;
}
