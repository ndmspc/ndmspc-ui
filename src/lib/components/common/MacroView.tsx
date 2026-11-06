/**
 * NDMSPC UI — `MacroView`.
 *
 * A macro as it is meant to be handed over: coloured (see `CodeBlock`), copyable, and — when the caller
 * has a name for it — downloadable. The **frame** is the caller's: the run dialog fills its pane with it,
 * a tool's dialog shows it in a modal of its own. What is shared is the code and what one does with it.
 */
import { useEffect, useState } from "react";

import { cn } from "../../utils";
import { Button } from "../ui/button";
import CodeBlock from "./CodeBlock";

/** How long "Copied" reads on the button before it reads "Copy" again. */
const COPIED_NOTICE_MS = 1500;

export interface MacroViewProps {
  /** The macro itself; empty means there is none to show yet (see `note`). */
  code: string;
  /** What stands in for the code while there is none: a wait, a refusal, an older room's answer. */
  note?: string;
  /** Saves the macro; without one, the button is offered disabled (see `downloadHint`). */
  onDownload?: () => void;
  /** What the download button reads; `Download` when absent. */
  downloadLabel?: string;
  /**
   * Why it cannot be downloaded, shown as the button's hint — a room whose image predates the export, say.
   * Given, the button is offered even when there is nothing to save, so the reason can be read.
   */
  downloadHint?: string;
  /** How the code area is sized by the caller's frame (height, padding). */
  className?: string;
  /** Wrap long lines rather than scrolling sideways, for narrow frames (a dialog, a phone pane). */
  wrap?: boolean;
}

export default function MacroView({
  code,
  note,
  onDownload,
  downloadLabel,
  downloadHint,
  className,
  wrap = false,
}: MacroViewProps) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPIED_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = () => {
    void navigator.clipboard?.writeText(code).then(
      () => setCopied(true),
      // A link that may not use the clipboard leaves the text on screen to copy by hand.
      () => undefined,
    );
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div className={cn("min-h-0 min-w-0 flex-1 overflow-auto", className)}>
        {code === "" ? (
          <p className="text-[11px] text-muted-foreground">{note ?? ""}</p>
        ) : (
          <CodeBlock code={code} wrap={wrap} />
        )}
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-6 px-2 text-[10px]"
          disabled={code === ""}
          onClick={copy}
          data-tour="macro-copy"
        >
          {copied ? "Copied" : "Copy"}
        </Button>
        {onDownload === undefined && downloadHint === undefined ? null : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-6 px-2 text-[10px]"
            disabled={code === "" || onDownload === undefined}
            onClick={onDownload}
            title={downloadHint}
            data-tour="macro-download"
          >
            {downloadLabel ?? "Download"}
          </Button>
        )}
      </div>
    </div>
  );
}
