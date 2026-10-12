/**
 * NDMSPC UI — `InlineMarkdown`.
 *
 * Renders the inline markdown the brand carries (`**bold**`, `*italic*`, `` `code` ``,
 * `[label](url)`) to React nodes — nothing is injected as raw HTML. The parsing lives in `markdown.ts`
 * so it can be unit-tested on its own.
 */
import type { ReactNode } from "react";

import { parseInline } from "./markdown";

export interface InlineMarkdownProps {
  /** The inline-markdown text to render. */
  text: string;
  /**
   * The class an inline link gets. Override it to restyle links — e.g. the brand, whose link is not
   * underlined.
   */
  linkClassName?: string;
}

export default function InlineMarkdown({
  text,
  linkClassName = "underline underline-offset-2 hover:text-primary",
}: InlineMarkdownProps): ReactNode {
  return (
    <>
      {parseInline(text).map((token, index) => {
        switch (token.kind) {
          case "link":
            return (
              <a
                key={index}
                href={token.href}
                target="_blank"
                rel="noreferrer noopener"
                className={linkClassName}
              >
                {token.label}
              </a>
            );
          case "strong":
            return <strong key={index}>{token.value}</strong>;
          case "em":
            return <em key={index}>{token.value}</em>;
          case "code":
            return (
              <code key={index} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">
                {token.value}
              </code>
            );
          default:
            return token.value;
        }
      })}
    </>
  );
}
