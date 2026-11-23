/**
 * NDMSPC UI — the `logstring` renderer (registered in `./index`).
 *
 * Draws an `Ndmspc::NLogString` — the object a tool hands a message in rather than a picture. Its
 * `fType` says how `fString` is written: `md` (or `markdown`) is drawn as markdown, `mermaid` as a
 * diagram, `json` as the same tree everything else uses, and anything else — `txt` included — as plain
 * text with its line breaks kept. The object is claimed by its **shape** rather than its `kind`,
 * because a room names every drawn object `jsroot`; see `findRenderer`.
 */
import JsonRenderer from "./JsonRenderer";
import MarkdownRenderer from "./MarkdownRenderer";
import MermaidRenderer from "./MermaidRenderer";
import { logStringOf } from "./logString";
import TextActions from "./TextActions";
import type { NdmspcRendererProps } from "./index";

export default function LogStringRenderer({ object }: NdmspcRendererProps) {
  const log = logStringOf(object.value);
  const text = log?.text ?? "";
  const type = log?.type ?? "txt";

  if (type === "md" || type === "markdown" || type === "mdx") {
    return <MarkdownRenderer object={{ ...object, value: text }} />;
  }
  if (type === "mermaid" || type === "mmd") {
    return <MermaidRenderer object={{ ...object, value: text }} />;
  }
  if (type === "json") {
    return <JsonRenderer object={{ ...object, value: text }} />;
  }

  // `txt`, and anything the room names that is not one of the above: the message as it was written. A
  // format that is not rendered as its own is shown as text rather than not at all. The text itself is
  // worth taking away — a tool's log, a report — so it offers copy and download like the markdown pane.
  const name = object.label !== undefined && object.label !== "" ? object.label : "message";
  return (
    <div className="relative h-full w-full overflow-auto">
      <TextActions text={text} filename={`${name}.txt`} title={name} />
      <pre className="h-full w-full overflow-auto p-2 font-mono text-[11px] whitespace-pre-wrap break-words text-foreground">
        {text}
      </pre>
    </div>
  );
}
