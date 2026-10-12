/**
 * NDMSPC UI — `NdmspcLogo`.
 *
 * The app's brand: the mark, and the text beside it. The text is inline markdown — a `[label](url)`
 * link, `**bold**`, `*italic*`, `` `code` `` — so a deployment can point it at its own docs. A
 * deployment sets it (the page's `VITE_NDMSPC_BRAND`); the default is the NDMSPC documentation link.
 * Rendered to React nodes, so nothing is injected as raw HTML.
 *
 * The mark stays when the text is hidden on a narrow screen, so the brand is never a blank corner.
 */
import { Boxes } from "lucide-react";

import { cn } from "../../utils";
import { NDMSPC_LOGO_DEFAULT } from "./default";
import InlineMarkdown from "../common/InlineMarkdown";

export interface NdmspcLogoProps {
  /** The brand text, inline markdown (`[label](url)`, `**bold**`, `*italic*`, `` `code` ``). */
  text?: string;
  className?: string;
}

export default function NdmspcLogo({ text = NDMSPC_LOGO_DEFAULT, className }: NdmspcLogoProps) {
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 text-sm font-semibold uppercase text-foreground",
        className,
      )}
    >
      <Boxes className="h-4 w-4 text-primary" />
      <span className="hidden sm:inline">
        <InlineMarkdown text={text} linkClassName="no-underline hover:text-primary" />
      </span>
    </span>
  );
}
