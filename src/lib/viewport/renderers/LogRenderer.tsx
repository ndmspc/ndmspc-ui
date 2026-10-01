/**
 * NDMSPC UI — the `log` renderer (registered in `./index`).
 *
 * A monospace list of lines. `value` is a string, an array of strings, or entries carrying
 * `{ level, text }` — the level colours the line (`error`, `warn`, `debug`), everything else stays
 * in the foreground colour.
 */
import { cn } from "../../utils";
import type { NdmspcRendererProps } from "./index";

interface LogLine {
  level: string;
  text: string;
}

export default function LogRenderer({ object }: NdmspcRendererProps) {
  const entries = lines(object.value);
  if (entries.length === 0) {
    return <p className="text-[11px] text-muted-foreground">Empty.</p>;
  }
  return (
    <div className="h-full overflow-auto rounded bg-muted px-2 py-1.5 font-mono text-[11px] leading-5">
      {entries.map((entry, index) => (
        <div
          // A log is append-only, so the index is the line's identity.
          key={index}
          className={cn("break-words whitespace-pre-wrap", levelClass(entry.level))}
        >
          {entry.text === "" ? "\u00a0" : entry.text}
        </div>
      ))}
    </div>
  );
}

/** The lines of a log value, read defensively. */
function lines(value: unknown): LogLine[] {
  if (typeof value === "string") return split(value);
  if (Array.isArray(value)) {
    return value.flatMap((entry) => {
      if (typeof entry === "string") return split(entry);
      if (isRecord(entry)) {
        const level = typeof entry["level"] === "string" ? entry["level"].toLowerCase() : "";
        const text =
          typeof entry["text"] === "string" ? entry["text"] : JSON.stringify(entry, null, 2);
        return [{ level, text }];
      }
      return [{ level: "", text: String(entry) }];
    });
  }
  if (value === null || value === undefined) return [];
  return [{ level: "", text: JSON.stringify(value, null, 2) }];
}

function split(text: string): LogLine[] {
  return text.split("\n").map((line) => ({ level: "", text: line }));
}

/** The line's colour, by its level. */
function levelClass(level: string): string {
  switch (level) {
    case "error":
    case "err":
    case "fatal":
      return "text-destructive";
    case "warn":
    case "warning":
      return "text-amber-600";
    case "debug":
    case "trace":
      return "text-muted-foreground";
    default:
      return "";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
