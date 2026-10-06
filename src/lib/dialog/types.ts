/**
 * NDMSPC UI — dialog envelope.
 *
 * A tool can ask the UI to open a small form over the view without the UI knowing anything about that
 * tool: it writes `payload.dialog` carrying the form's JSON Schema and the action the form's submit
 * makes. The UI renders the schema with the same field renderer it uses for a tool's input, so a tool
 * opens a purpose-built form — a THnSparse's axis picker, say — through the ordinary vocabulary.
 */
import type { NdmspcRenderAction } from "../viewport/types";

/** A dialog a tool opened: the form to show, and what its submit means. */
export interface NdmspcDialog {
  /** Heading shown above the form. */
  title?: string;
  /** The form's JSON Schema (`{"type":"object","properties":{...}}`). */
  schema: Record<string, unknown>;
  /** The request the form's submit makes; the form's values are merged into its payload. */
  action: NdmspcRenderAction;
  /** Extra options, e.g. `{ submit: "Project" }`. */
  options?: Record<string, unknown>;
}
