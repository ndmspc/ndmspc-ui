import { useState, useSyncExternalStore } from "react";

import { NdmspcPadSource, NdmspcPadView, NdmspcViewport } from "@/lib";
import type { NdmspcPadLayout } from "@/lib";
import { Button } from "@/lib/components/ui/button";
// The built-in renderers' samples, so the pad demo draws exactly what the catalogue draws.
import {
  JSROOT_SAMPLE,
  JSON_SAMPLE,
  LOG_SAMPLE,
  MARKDOWN_SAMPLE,
  MERMAID_SAMPLE,
  TREE_SAMPLE,
} from "@/lib/viewport/renderers/samples";

/**
 * The pad view — the library's `NdmspcPadView` on its own: one pad (`pad1`) with a tab per renderer
 * kind, so each renderer is seen over a self-contained object and no room is needed. An object's
 * click lands in the view's own action log — the same action a view wired to a room would send on —
 * and the view's own **Load defaults** puts the samples back.
 */
export default function PadView() {
  const [playground, setPlayground] = useState(false);

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <span className="text-[11px] tracking-wide text-muted-foreground uppercase">Pad</span>
        <span className="ml-auto font-mono text-[10px] text-muted-foreground">
          jsroot · log · json · markdown · mermaid · tree · renderers
        </span>
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-pressed={playground}
          title="Paste a payload and see the pads it asks for"
          onClick={() => setPlayground((on) => !on)}
        >
          {playground ? "Samples" : "Playground"}
        </Button>
      </div>
      {playground ? (
        <PadPlayground />
      ) : (
        <NdmspcPadView
          layout={demoLayout()}
          showActions
          // The demo's grid is remembered too, so a reload keeps the shape you were looking at.
          storageKey="ndmspc.pads.demo"
          empty="No pads."
        />
      )}
    </div>
  );
}

/**
 * A payload to start from: two pads, two renderers, and a label each — the envelope contract in one
 * screen. A tool author edits this to see what their own payload would draw.
 */
const PLAYGROUND_FIXTURE = `{
  "pad": [
    { "pad": "pad1", "kind": "markdown", "label": "Notes",
      "value": "# Hello\\n\\nA rendered object is a **{ kind, value }** pair." },
    { "pad": "pad2", "kind": "log", "label": "Log",
      "value": ["first line", "second line"] }
  ]
}`;

/**
 * The payload playground: paste a payload, see the pads it asks for.
 *
 * It uses the same envelope a server writes, through the same source a room feeds — so a tool can be
 * shaped here without a session, a room, or any change to the UI, which is the whole point of the
 * contract.
 */
function PadPlayground() {
  const [source] = useState(() => {
    const created = new NdmspcPadSource();
    try {
      created.handle(JSON.parse(PLAYGROUND_FIXTURE));
    } catch {
      // The fixture is ours; if it ever stops parsing, the empty state says so plainly.
    }
    return created;
  });
  const [text, setText] = useState(PLAYGROUND_FIXTURE);
  const [error, setError] = useState("");
  const snapshot = useSyncExternalStore(source.subscribe, source.getState, source.getState);

  const render = () => {
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return;
    }
    // A fresh look each time, so a paste does not pile up on the last one.
    source.clear();
    source.handle(payload);
    setError("");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-1 border-b border-border p-2">
        <textarea
          value={text}
          spellCheck={false}
          aria-label="Payload"
          onChange={(event) => setText(event.target.value)}
          className="h-32 w-full resize-y rounded-lg border border-border bg-muted/20 p-2 font-mono text-[11px] outline-none focus-visible:border-ring"
        />
        <div className="flex items-center gap-2">
          <Button type="button" size="xs" onClick={render}>
            Render
          </Button>
          {error === "" ? (
            <span className="truncate text-[11px] text-muted-foreground">
              a payload with a `pad` envelope — one, or a list of them
            </span>
          ) : (
            <span className="truncate text-[11px] text-destructive" title={error}>
              {error}
            </span>
          )}
        </div>
      </div>
      <NdmspcViewport
        layout={snapshot.layout}
        empty="Nothing to show — paste a payload and press Render."
      />
    </div>
  );
}

/** The demo layout: one pad, a tab per renderer kind (the objects the catalogue also draws). */
function demoLayout(): NdmspcPadLayout {
  return {
    pads: [
      {
        id: "pad1",
        title: "pad1",
        tabs: [
          { id: "jsroot", label: "jsroot", objects: [JSROOT_SAMPLE] },
          { id: "log", label: "Log", objects: [LOG_SAMPLE] },
          { id: "json", label: "JSON", objects: [JSON_SAMPLE] },
          { id: "markdown", label: "Markdown", objects: [MARKDOWN_SAMPLE] },
          { id: "mermaid", label: "Mermaid", objects: [MERMAID_SAMPLE] },
          { id: "tree", label: "Tree", objects: [TREE_SAMPLE] },
          { id: "renderers", label: "Renderers", objects: [{ kind: "renderers", value: null }] },
        ],
      },
    ],
  };
}
