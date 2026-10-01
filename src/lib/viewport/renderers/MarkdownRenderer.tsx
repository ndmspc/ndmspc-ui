/**
 * NDMSPC UI — the `markdown` renderer (registered in `./index`).
 *
 * Draws markdown as styled HTML. `value` is the markdown text; `options.options` is passed to
 * `marked`. `marked` is imported lazily, like jsroot.
 *
 * The HTML is **sanitized** before it is shown, because the text comes from a server and markdown
 * can carry raw HTML: elements that can execute or load are dropped, anything outside a small
 * allowlist is unwrapped (its text kept), every attribute outside a per-element allowlist is
 * removed, and an `href`/`src` is kept only for `http`/`https`/`mailto` or a relative URL. It is the
 * one place a rendered object sets HTML, and it does not do so unchecked.
 */
import { useEffect, useState } from "react";

import { messageOf } from "../../tools";
import type { NdmspcRendererProps } from "./index";

/** The slice of `marked` this renderer uses. */
interface MarkedLike {
  parse: (text: string, options?: Record<string, unknown>) => string | Promise<string>;
}

/**
 * `marked`, loaded once on first use. The import lives here rather than in the component because the
 * library's React Compiler rejects a dynamic `import()` in a component body.
 */
let markedModule: Promise<MarkedLike> | undefined;
function loadMarked(): Promise<MarkedLike> {
  markedModule ??= import("marked").then((module) => module as unknown as MarkedLike);
  return markedModule;
}

/** Descendant styling for the rendered markdown (the library ships no typography plugin). */
const MARKDOWN_CLASS = [
  "text-[12px] leading-5 text-foreground",
  "[&_h1]:mt-2 [&_h1]:mb-1 [&_h1]:text-sm [&_h1]:font-semibold",
  "[&_h2]:mt-2 [&_h2]:mb-1 [&_h2]:text-[13px] [&_h2]:font-semibold",
  "[&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:text-xs [&_h3]:font-semibold",
  "[&_p]:my-1",
  "[&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-4",
  "[&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-4",
  "[&_li]:my-0.5",
  "[&_a]:text-primary [&_a]:underline",
  "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-[11px]",
  "[&_pre]:my-1 [&_pre]:overflow-auto [&_pre]:rounded [&_pre]:bg-muted [&_pre]:p-2 [&_pre]:font-mono [&_pre]:text-[11px]",
  "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_blockquote]:my-1 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-2 [&_blockquote]:text-muted-foreground",
  "[&_table]:my-1 [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:px-1.5 [&_th]:py-0.5 [&_td]:border [&_td]:border-border [&_td]:px-1.5 [&_td]:py-0.5",
  "[&_hr]:my-2 [&_hr]:border-border",
  "[&_img]:max-w-full",
].join(" ");

export default function MarkdownRenderer({ object }: NdmspcRendererProps) {
  const text =
    typeof object.value === "string" ? object.value : JSON.stringify(object.value ?? "", null, 2);
  const options = object.options?.["options"];
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void loadMarked()
      .then(async (marked) => {
        const rendered = await Promise.resolve(
          marked.parse(text, isRecord(options) ? options : undefined),
        );
        if (!cancelled) setHtml(sanitize(rendered));
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(messageOf(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [text, options]);

  if (error !== "") return <p className="text-[11px] text-destructive">{error}</p>;
  return (
    <div
      className={MARKDOWN_CLASS}
      // `html` has been through `sanitize`, which is what makes this safe to set.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** Elements that can execute or load something: dropped with their contents. */
const DROP = new Set([
  "SCRIPT",
  "STYLE",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "LINK",
  "META",
  "FORM",
  "INPUT",
  "BUTTON",
  "TEXTAREA",
  "SELECT",
  "SVG",
  "MATH",
  "AUDIO",
  "VIDEO",
  "SOURCE",
  "TRACK",
  "CANVAS",
]);

/** Elements kept as they are; anything else is unwrapped (its text survives). */
const KEEP = new Set([
  "A",
  "P",
  "BR",
  "HR",
  "EM",
  "STRONG",
  "DEL",
  "CODE",
  "PRE",
  "BLOCKQUOTE",
  "UL",
  "OL",
  "LI",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "TABLE",
  "THEAD",
  "TBODY",
  "TR",
  "TH",
  "TD",
  "IMG",
  "SPAN",
  "DIV",
]);

/** The attributes each kept element may carry. */
const ATTRIBUTES: Record<string, string[]> = {
  A: ["href", "title"],
  IMG: ["src", "alt", "title"],
  TH: ["colspan", "rowspan"],
  TD: ["colspan", "rowspan"],
  CODE: ["class"],
};

/** Markdown HTML, scrubbed. Without a DOM (a non-browser host) the text is escaped instead. */
function sanitize(html: string): string {
  if (typeof DOMParser === "undefined") return escapeText(html);
  const document = new DOMParser().parseFromString(html, "text/html");
  scrub(document.body);
  return document.body.innerHTML;
}

/** Drop, unwrap and prune, depth first. */
function scrub(parent: Element): void {
  for (const child of Array.from(parent.children)) {
    const tag = child.tagName;
    if (DROP.has(tag)) {
      child.remove();
      continue;
    }
    if (!KEEP.has(tag)) {
      // Its contents are scrubbed first, so nothing dangerous is promoted into the parent.
      scrub(child);
      child.replaceWith(...Array.from(child.childNodes));
      continue;
    }
    for (const attribute of Array.from(child.attributes)) {
      const name = attribute.name.toLowerCase();
      const allowed = ATTRIBUTES[tag] ?? [];
      if (name.startsWith("on") || !allowed.includes(name)) {
        child.removeAttribute(attribute.name);
        continue;
      }
      if ((name === "href" || name === "src") && !safeUrl(attribute.value)) {
        child.removeAttribute(attribute.name);
      }
    }
    scrub(child);
  }
}

/** Whether a URL is safe to keep: a fragment, a relative path, or `http`/`https`/`mailto`. */
function safeUrl(value: string): boolean {
  const url = value.trim();
  if (url === "") return false;
  if (/^[#/?]/.test(url)) return true;
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(url);
  if (scheme === null) return true;
  const name = scheme[1].toLowerCase();
  return name === "http" || name === "https" || name === "mailto";
}

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
