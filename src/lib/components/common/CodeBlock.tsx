/**
 * NDMSPC UI — `CodeBlock`.
 *
 * Code as it is meant to be read: monospaced, unwrapped, and coloured where the app knows what a piece of
 * it is (see `highlight`). It is what a combination's macro is shown in — the code a room hands over,
 * beside the button that takes it away.
 */
import type { ReactNode } from "react";

import { cn } from "../../utils";
import { CODE_CLASSES, tokenizeCpp } from "./highlight";

export interface CodeBlockProps {
  /** The code to show. */
  code: string;
  className?: string;
  /** Wrap long lines instead of scrolling sideways — for narrow frames such as a dialog. */
  wrap?: boolean;
}

export default function CodeBlock({ code, className, wrap = false }: CodeBlockProps): ReactNode {
  return (
    <pre
      className={cn(
        "font-mono text-[11px] leading-relaxed",
        wrap && "whitespace-pre-wrap break-words",
        className,
      )}
    >
      <code>
        {tokenizeCpp(code).map((token, index) => (
          <span key={index} className={CODE_CLASSES[token.kind]}>
            {token.value}
          </span>
        ))}
      </code>
    </pre>
  );
}
