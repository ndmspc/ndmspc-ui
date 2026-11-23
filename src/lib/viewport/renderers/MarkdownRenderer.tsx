/**
 * NDMSPC UI — the `markdown` renderer (registered in `./index`).
 *
 * Draws markdown as styled HTML. `value` is the markdown text; `options.options` is passed to
 * `marked`. LaTeX in the text — `$…$` inline, `$$…$$` on its own lines — is rendered with KaTeX, so a
 * message can carry formulas, a ```mermaid fence is drawn as a diagram, and a ```cpp fence is
 * highlighted as the code it is (see `components/common/highlight`). `marked`, KaTeX and mermaid are
 * imported lazily, like jsroot; the highlighter is this library's own and costs no import.
 *
 * The HTML is **sanitized** before it is shown, because the text comes from a server and markdown
 * can carry raw HTML: elements that can execute or load are dropped, anything outside a small
 * allowlist is unwrapped (its text kept), every attribute outside a per-element allowlist is
 * removed, and an `href`/`src` is kept only for `http`/`https`/`mailto` or a relative URL. A `span`
 * keeps its `class` and its `style` because that is what KaTeX's output is made of — KaTeX escapes the
 * formula it is given, so those spans are its own; nothing else may carry a style. It is the one place
 * a rendered object sets HTML, and it does not do so unchecked.
 */
import "katex/dist/katex.min.css";

import { useEffect, useRef, useState } from "react";

import { highlightToHtml, isCpp } from "../../components/common/highlight";
import { messageOf } from "../../tools";
import { drawDiagram } from "./mermaid";
import TextActions from "./TextActions";
import type { NdmspcRendererProps } from "./index";

/** The slice of `marked` this renderer uses. */
interface MarkedLike {
  parse: (text: string, options?: Record<string, unknown>) => string | Promise<string>;
  use: (extension: unknown) => void;
}

/** The slice of `marked-katex-extension` this renderer uses. */
interface KatexExtensionLike {
  default: (options?: Record<string, unknown>) => unknown;
}

/**
 * `marked`, loaded once on first use and taught LaTeX as it arrives. The imports live here rather
 * than in the component because the library's React Compiler rejects a dynamic `import()` in a
 * component body.
 */
let markedModule: Promise<MarkedLike> | undefined;
function loadMarked(): Promise<MarkedLike> {
  markedModule ??= Promise.all([import("marked"), import("marked-katex-extension")]).then(
    ([markedImport, katexImport]) => {
      const marked = markedImport as unknown as MarkedLike;
      const katex = (katexImport as unknown as KatexExtensionLike).default;
      // A formula that does not parse is left as the text it was written as, rather than throwing the
      // whole message away.
      marked.use(katex({ throwOnError: false }));
      marked.use({ renderer: { code: codeFence } });
      return marked;
    },
  );
  return markedModule;
}

/** The class a ```mermaid fence leaves behind; `drawDiagrams` looks for it. */
const MERMAID_FENCE = "ndmspc-mermaid";

/**
 * A fence that is not a diagram: C++ is highlighted (a combination's macro is C++, and a message that
 * carries code should read as code), anything else is left to `marked`. `false` means "not mine".
 */
function codeFence(token: { text: string; lang?: string; escaped?: boolean }): string | false {
  const language = (token.lang ?? "").trim().toLowerCase();
  if (language === "mermaid") {
    // Mermaid can only draw into an element that is already in the document, so the fence is left as a
    // placeholder for `drawDiagrams` to find.
    return `<pre class="${MERMAID_FENCE}">${escapeHtml(token.text)}</pre>`;
  }
  if (!isCpp(language)) return false;
  return `<pre><code>${highlightToHtml(token.text, token.escaped === true)}</code></pre>`;
}

/** Escape for a placeholder's text; the sanitizer would otherwise read the diagram as markup. */
function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Draw every ```mermaid fence in the shown HTML. Each placeholder is replaced by the diagram, or by the
 * reason mermaid could not draw it; a message with no fence never fetches mermaid.
 */
async function drawDiagrams(container: HTMLElement, isCurrent: () => boolean): Promise<void> {
  const placeholders = Array.from(container.querySelectorAll(`pre.${MERMAID_FENCE}`));
  for (const placeholder of placeholders) {
    if (!placeholder.isConnected) continue;
    const wrapper = document.createElement("div");
    wrapper.className = "my-1 flex w-full justify-center overflow-auto [&_svg]:max-w-full";
    placeholder.replaceWith(wrapper);
    await drawDiagram(wrapper, placeholder.textContent ?? "", isCurrent);
  }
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
  const container = useRef<HTMLDivElement>(null);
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

  // The diagrams are drawn into the HTML once it is on screen, and only for the HTML that is current:
  // a newer message may already have replaced it.
  useEffect(() => {
    const element = container.current;
    if (element === null || html === "") return;

    let current = true;
    void drawDiagrams(element, () => current);

    return () => {
      current = false;
    };
  }, [html]);

  if (error !== "") return <p className="text-[11px] text-destructive">{error}</p>;
  return (
    // The actions ride in the corner of the scroll area, so a long table still offers them without the
    // reader scrolling back up; `relative` is what they are positioned against.
    <div className="relative h-full w-full overflow-auto">
      <TextActions text={text} filename={downloadName(object)} type="text/markdown" />
      <div
        ref={container}
        className={MARKDOWN_CLASS}
        // `html` has been through `sanitize`, which is what makes this safe to set.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}

/** What a markdown pane's download is called: the object's own name, else its tab's. */
function downloadName(object: NdmspcRendererProps["object"]): string {
  const name = typeof object.label === "string" && object.label !== "" ? object.label : "message";
  return `${name}.md`;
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
  // A ```mermaid fence is left as a `pre` carrying the class `drawDiagrams` looks for.
  PRE: ["class"],
  // A span keeps its class and its style: that is what KaTeX's rendered formula is made of (the class
  // carries the layout, the style the parts that cannot be expressed in a class). KaTeX escapes the
  // formula it is given, so those spans are KaTeX's own - this is not a licence for hand-written
  // markup to bring a style along.
  SPAN: ["class", "style"],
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
