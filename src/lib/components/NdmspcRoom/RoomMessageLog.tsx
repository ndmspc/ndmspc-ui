/**
 * NDMSPC UI — room websocket message log.
 *
 * A centered dialog listing the websocket traffic (sent and received frames,
 * connection notes). Selecting a message shows its payload — as a JSON tree
 * when it parses as JSON, raw otherwise. The dialog primitive provides the
 * backdrop, the close button and ESC handling.
 */
import { useState } from "react";

import type { NdmspcLogEntry } from "../../room";
import { cn } from "../../utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { clock } from "./format";
import JsonTree from "./JsonTree";

export interface RoomMessageLogProps {
  /** Capped, newest-last message log. */
  messages: NdmspcLogEntry[];
  onClose: () => void;
}

/** Longest slice of a message shown in the list, before the payload pane. */
const PREVIEW_CHARS = 240;

export default function RoomMessageLog({ messages, onClose }: RoomMessageLogProps) {
  const [selected, setSelected] = useState<NdmspcLogEntry | null>(null);
  // Bumped on each selection so the tree remounts with the new payload expanded.
  const [selectionId, setSelectionId] = useState(0);

  const select = (entry: NdmspcLogEntry) => {
    setSelected(entry);
    setSelectionId((id) => id + 1);
  };

  const parsed = selected === null ? null : parseJson(selected.text);

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="flex h-[80vh] w-[80vw] max-w-[calc(100vw-2rem)] flex-col gap-0 p-0 sm:max-w-none">
        <DialogHeader className="border-b border-border px-4 py-3">
          <DialogTitle className="text-sm font-bold uppercase">WebSocket Messages</DialogTitle>
        </DialogHeader>

        <div className="flex min-h-0 flex-1">
          <div className="min-h-0 w-2/5 shrink-0 overflow-auto border-r border-border p-2 font-mono text-[11px]">
            {messages.length === 0 ? (
              <p className="px-1 py-2 font-sans text-xs text-muted-foreground">Nothing yet.</p>
            ) : (
              // Newest first, so the latest traffic is at the top.
              [...messages].reverse().map((entry, index) => (
                <button
                  key={`${entry.at}-${index}`}
                  type="button"
                  onClick={() => select(entry)}
                  className={cn(
                    "flex w-full gap-2 rounded px-1 py-0.5 text-left",
                    entry === selected ? "bg-primary/10" : "hover:bg-muted/50",
                  )}
                >
                  <span className="shrink-0 text-muted-foreground">{clock(entry.at)}</span>
                  <span
                    className={cn(
                      "shrink-0",
                      entry.kind === "error"
                        ? "text-destructive"
                        : entry.kind === "out"
                          ? "text-primary"
                          : "text-muted-foreground",
                    )}
                  >
                    {entry.event}
                  </span>
                  <span className="min-w-0 truncate text-foreground">{preview(entry.text)}</span>
                </button>
              ))
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-auto p-4">
            {selected === null ? (
              <p className="font-sans text-xs text-muted-foreground">
                Select a message to inspect its payload.
              </p>
            ) : parsed !== null && parsed.ok ? (
              <JsonTree key={selectionId} value={parsed.value} />
            ) : (
              <div className="font-mono text-[11px]">
                <p className="mb-2 font-sans text-xs text-destructive">
                  Not valid JSON — showing the message as text (it may have been truncated).
                </p>
                <pre className="break-all whitespace-pre-wrap text-foreground">{selected.text}</pre>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function preview(text: string): string {
  return text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text;
}

/** Parses a message's text, reporting whether it was JSON at all. */
function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}
