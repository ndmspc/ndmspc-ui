/**
 * NDMSPC UI — room logs.
 *
 * The room view's Logs dialog, in two tabs:
 *  - **Messages**: the websocket traffic (sent and received frames, connection notes), with the
 *    selected payload shown as a JSON tree when it parses; and
 *  - **Server**: the room's own recent log lines (`ndmspc/logs`), polled while the tab is open, so a
 *    user can see what the room is doing without reading the pod's stdout.
 *
 * The dialog primitive provides the backdrop, the close button and ESC handling.
 */
import { useEffect, useRef, useState } from "react";

import type { NdmspcLogEntry } from "../../room";
import { cn } from "../../utils";
import JsonTree from "../common/JsonTree";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Label } from "../ui/label";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "../ui/resizable";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { clock } from "./format";
import {
  NDMSPC_SEVERITY_FILTERS,
  type NdmspcSeverityFilter,
  passesSeverity,
  serverLogLine,
  severityClass,
} from "./serverLog";

/** What one poll of the room's server log answers (see `NdmspcRoom.loadServerLogs`). */
export interface NdmspcServerLogSlice {
  /** Lines newer than the cursor (or the tail when `reset`). */
  lines: string[];
  /** The cursor to send with the next poll. */
  last: number;
  /** Whether `lines` replaces the local list rather than appending to it. */
  reset: boolean;
}

export interface RoomMessageLogProps {
  /** Capped, newest-last message log. */
  messages: NdmspcLogEntry[];
  onClose: () => void;
  /** Reads the room's server log lines newer than the given cursor; absent, no Server tab. */
  loadServerLogs?: (after: number) => Promise<NdmspcServerLogSlice>;
  /** Forgets the websocket message log; a Clear button is offered when given. */
  onClearMessages?: () => void;
  /** Forgets the room's server log lines, answering the cursor to continue from. */
  onClearServerLogs?: () => Promise<number>;
  /** How many server log lines are kept in the view. Defaults to 100. */
  maxLines?: number;
}

/** Longest slice of a message shown in the list, before the payload pane. */
const PREVIEW_CHARS = 240;

/** How often the Server tab asks the room for new log lines (an idle poll carries no lines). */
const SERVER_LOG_POLL_MS = 2000;

export default function RoomMessageLog({
  messages,
  onClose,
  loadServerLogs,
  onClearMessages,
  onClearServerLogs,
  maxLines = 100,
}: RoomMessageLogProps) {
  const [selected, setSelected] = useState<NdmspcLogEntry | null>(null);
  // Bumped on each selection so the tree remounts with the new payload expanded.
  const [selectionId, setSelectionId] = useState(0);
  const [tab, setTab] = useState<"messages" | "server">("messages");
  const [serverLines, setServerLines] = useState<string[]>([]);
  const [serverError, setServerError] = useState("");
  // Which grades the Server tab shows: "all", or a minimum ("WARN and above"). Kept across polls, so a
  // reader narrowing the log is not undone by the next line that arrives.
  const [severity, setSeverity] = useState<NdmspcSeverityFilter>("all");
  const endRef = useRef<HTMLDivElement>(null);
  /** The sequence number of the last server line this view has, for the next diff request. */
  const cursorRef = useRef(0);

  const select = (entry: NdmspcLogEntry) => {
    setSelected(entry);
    setSelectionId((id) => id + 1);
  };

  useEffect(() => {
    if (tab !== "server" || loadServerLogs === undefined) return;
    let cancelled = false;
    const load = async () => {
      try {
        const slice = await loadServerLogs(cursorRef.current);
        if (cancelled) return;
        cursorRef.current = slice.last;
        if (slice.reset) {
          setServerLines(slice.lines.slice(-maxLines));
        } else if (slice.lines.length > 0) {
          setServerLines((current) => [...current, ...slice.lines].slice(-maxLines));
        }
        setServerError("");
      } catch (reason) {
        if (!cancelled) setServerError(messageOf(reason));
      }
    };
    void load();
    const timer = setInterval(() => void load(), SERVER_LOG_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [tab, loadServerLogs, maxLines]);

  useEffect(() => {
    if (tab === "server") endRef.current?.scrollIntoView({ block: "end" });
  }, [tab, serverLines]);

  const canClear =
    tab === "server" ? onClearServerLogs !== undefined : onClearMessages !== undefined;

  const clear = async (): Promise<void> => {
    if (tab === "server") {
      if (onClearServerLogs === undefined) return;
      try {
        // Continue from where the cleared room is: the old lines are gone, and only what is logged
        // from here on is sent.
        cursorRef.current = await onClearServerLogs();
        setServerLines([]);
        setServerError("");
      } catch (reason) {
        setServerError(messageOf(reason));
      }
      return;
    }
    onClearMessages?.();
    setSelected(null);
  };

  // A frame that is not JSON is still shown in the tree: as `{ text: "…" }`, so every message reads
  // the same way instead of switching to a raw block.
  const parsed = selected === null ? null : asJson(selected.text);

  // What the Server tab draws: the lines the filter keeps. Severity is read per line from the text the
  // room logged, so nothing about polling changes - narrowing the view is a client-side matter.
  const shownLines = serverLines.filter((line) =>
    passesSeverity(serverLogLine(line).severity, severity),
  );
  const hidden = serverLines.length - shownLines.length;

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="flex h-[80vh] w-[80vw] max-w-[calc(100vw-2rem)] flex-col gap-0 p-0 sm:max-w-none">
        <DialogHeader className="flex flex-row flex-wrap items-center gap-x-2 gap-y-1 border-b border-border py-3 pr-12 pl-4">
          <DialogTitle className="text-sm font-bold uppercase">
            {loadServerLogs === undefined ? "WebSocket Messages" : "Room Logs"}
          </DialogTitle>
          {loadServerLogs === undefined ? null : (
            <div className="flex items-center gap-1" role="tablist" aria-label="Log kind">
              <Button
                type="button"
                size="xs"
                role="tab"
                aria-selected={tab === "messages"}
                variant={tab === "messages" ? "default" : "outline"}
                onClick={() => setTab("messages")}
              >
                Messages
              </Button>
              <Button
                type="button"
                size="xs"
                role="tab"
                aria-selected={tab === "server"}
                variant={tab === "server" ? "default" : "outline"}
                onClick={() => setTab("server")}
              >
                Server
              </Button>
            </div>
          )}
          {tab === "server" && loadServerLogs !== undefined ? (
            // A minimum, not a set of ticks: a reader wants "warnings and worse", and one choice says it.
            <div className="flex shrink-0 items-center gap-1.5">
              <Label htmlFor="ndmspc-log-severity" className="text-[11px] text-muted-foreground">
                Min severity
              </Label>
              <Select<NdmspcSeverityFilter>
                value={severity}
                onValueChange={(next) => {
                  if (next !== null) setSeverity(next);
                }}
              >
                <SelectTrigger
                  id="ndmspc-log-severity"
                  className="h-6 w-24 px-2 py-0 text-[11px]"
                  data-tour="log-severity"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NDMSPC_SEVERITY_FILTERS.map((choice) => (
                    <SelectItem key={choice.value} value={choice.value} label={choice.label}>
                      {choice.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {canClear ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              className="ml-auto shrink-0"
              onClick={() => void clear()}
            >
              Clear
            </Button>
          ) : null}
        </DialogHeader>

        {tab === "messages" || loadServerLogs === undefined ? (
          <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
            <ResizablePanel id="log-list" defaultSize="40%" minSize="20%">
              <div className="h-full min-h-0 overflow-auto border-r border-border p-2 font-mono text-[11px]">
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
                      <span className="min-w-0 truncate text-foreground">
                        {preview(entry.text)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel id="log-detail" minSize="20%">
              <div className="h-full min-h-0 overflow-auto p-4">
                {selected === null ? (
                  <p className="font-sans text-xs text-muted-foreground">
                    Select a message to inspect its payload.
                  </p>
                ) : (
                  <JsonTree key={selectionId} value={parsed} />
                )}
              </div>
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto bg-muted/10 p-3 font-mono text-[11px] leading-relaxed">
            {serverError !== "" ? (
              <p className="font-sans text-xs text-destructive">{serverError}</p>
            ) : serverLines.length === 0 ? (
              <p className="font-sans text-xs text-muted-foreground">Nothing logged yet.</p>
            ) : shownLines.length === 0 ? (
              // The room has logged, the filter is just narrower than what it logged: say how much is
              // hidden, so a filter that matches nothing does not read as an empty room.
              <p className="font-sans text-xs text-muted-foreground">
                No line at that severity — {hidden} hidden by the filter.
              </p>
            ) : (
              shownLines.map((line, index) => (
                // The whole line takes its severity's colour, so a block of output reads as one thing
                // with the trouble standing out. A line the logger did not write has no severity and
                // stays in the reading colour.
                <div
                  key={`${index}-${line}`}
                  className={cn(
                    "break-all whitespace-pre-wrap",
                    severityClass(serverLogLine(line).severity),
                  )}
                >
                  {line}
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function preview(text: string): string {
  return text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text;
}

/** A message's text as a JSON value; one that does not parse becomes `{ text: … }`. */
function asJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { text };
  }
}

/** The message of anything thrown, for the Server tab's error line. */
function messageOf(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  return String(reason);
}
