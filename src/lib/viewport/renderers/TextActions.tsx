/**
 * NDMSPC UI — the copy and download buttons a text-bearing renderer shows.
 *
 * A viewer reading a tool's message often wants the text rather than a picture of it: the parameters a
 * map drew as a table, a log, a note. The bar sits at the top of the pane, out of the way of the text,
 * and says "Copied" for a moment rather than leaving the reader wondering whether it worked.
 */
import { useEffect, useState } from "react";

import { Button } from "../../components/ui/button";
import { copyText, downloadText } from "../../components/NdmspcRooms/format";

/** How long the copy button says "Copied". */
const COPIED_NOTICE_MS = 1500;

export interface TextActionsProps {
  /** The text to hand over — what the pane is showing. */
  text: string;
  /** What a download is called, e.g. `parameters.md`. */
  filename: string;
  /** The download's media type. */
  type?: string;
  /** The pane's own name, used for the buttons' hints. */
  title?: string | undefined;
}

export default function TextActions({ text, filename, type, title }: TextActionsProps) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPIED_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const what = title === undefined || title === "" ? "this text" : title;
  return (
    <div className="absolute right-1 top-1 z-10 flex items-center gap-1 opacity-60 transition-opacity hover:opacity-100 focus-within:opacity-100">
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-5 bg-background/90 px-1.5 text-[10px]"
        disabled={text === ""}
        title={`Copy ${what} to the clipboard`}
        onClick={() => {
          void copyText(text).then((ok) => {
            if (ok) setCopied(true);
          });
        }}
      >
        {copied ? "Copied" : "Copy"}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-5 bg-background/90 px-1.5 text-[10px]"
        disabled={text === ""}
        title={`Download ${what}`}
        onClick={() => downloadText(filename, text, type)}
      >
        Download
      </Button>
    </div>
  );
}
