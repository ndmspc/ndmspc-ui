/**
 * NDMSPC UI — the `json` renderer (registered in `./index`).
 *
 * Draws any JSON value with the same tree the message log and the Explorer use, so a payload reads
 * the same wherever it appears. `value` is the parsed value, or a JSON string (which is parsed).
 */
import JsonTree from "../../components/NdmspcRoom/JsonTree";
import type { NdmspcRendererProps } from "./index";

export default function JsonRenderer({ object }: NdmspcRendererProps) {
  return <JsonTree value={parsed(object.value)} />;
}

/** A JSON string becomes its value; anything else is handed over as it is. */
function parsed(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}
