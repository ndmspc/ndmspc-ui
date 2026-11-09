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
  /**
   * What the dialog offers, when it offers more than one thing to do — a `THnSparse`'s picker, say:
   * project it, or import it to an NGnTree. Each tab carries its own form and submit; the dialog's own
   * `schema`/`action` are the **first** tab's, so a client that knows nothing of tabs behaves as it did.
   */
  tabs?: NdmspcDialogTab[];
  /** Extra options, e.g. `{ submit: "Project" }`. */
  options?: Record<string, unknown>;
  /** The action that previews this dialog's macro; the tab's own when the active tab names one. */
  macro?: string;
  /**
   * The action that **rebuilds this dialog from the form as it stands** — a field marked `refresh` was
   * changed and the tool derives the rest again (a path's folder and the objects it holds, say). The
   * form's values are sent with it.
   */
  refresh?: NdmspcRenderAction;
  /** What the rebuilt form is: a client remounts on it rather than keeping values it no longer owns. */
  revision?: string;
  /** The tab to open on, by label: a refresh leaves the user on the tab they were working in. */
  active?: string;
  /**
   * The combination the dialog was opened from, as the tool that opened it named it. Its form is submitted
   * into **that** session rather than whichever the room is showing: a redirect into another tool changes
   * which session the room is on, and a form that followed it would be filled in against the wrong one —
   * "no file is open" for a file that is open.
   */
  path?: string[];
}

/** One tab of a dialog: its label, and optionally its own form and submit. */
export interface NdmspcDialogTab {
  /** What the tab reads as. */
  label: string;
  /** The tab's form; a tab without one shows the dialog's own `schema`. */
  schema?: Record<string, unknown>;
  /** What this tab's submit makes; a tab without one uses the dialog's own `action`. */
  action?: NdmspcRenderAction;
  /** The tab's submit button; the dialog's own `options.submit` when absent. */
  submit?: string;
  /**
   * The action that **previews this tab's macro** — the call the room would make with the form as it
   * stands, asked for as the form changes and shown before the run. A tool names it; the dialog asks and
   * renders whatever comes back, knowing nothing about what a macro is.
   */
  macro?: string;
}
