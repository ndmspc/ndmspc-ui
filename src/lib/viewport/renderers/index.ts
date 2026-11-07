/**
 * NDMSPC UI — renderer registry.
 *
 * A **renderer** teaches the viewport how to draw one `kind` of object. Adding one is two steps:
 * write the component, and register it here.
 *
 * ```tsx
 * // src/lib/viewport/renderers/TableRenderer.tsx — the file exports only its component.
 * import type { NdmspcRendererProps } from "./index";
 *
 * export default function TableRenderer({ object }: NdmspcRendererProps) {
 *   return <table>{/* draw object.value *&#47;}</table>;
 * }
 * ```
 *
 * ```ts
 * // then, in this file:
 * import TableRenderer from "./TableRenderer";
 * registerRenderer({ id: "table", label: "Table", Component: TableRenderer, sample: TABLE_SAMPLE });
 * ```
 *
 * That is all: a pad whose object says `kind: "table"` now draws it, and the catalogue
 * (`NdmspcRenderers`) shows it — give it a `sample` and the catalogue draws that live, which is the
 * quickest way to see a renderer working. An object whose `kind` nobody claims renders a line naming
 * the kind and the registered ids, so a missing renderer is visible rather than silent.
 *
 * A renderer may also implement `canRender` to claim an object by its shape — which wins over its
 * `kind`, since a room names every object it draws `jsroot` — and reports what an object produced
 * through `onAction`; it never performs a request itself.
 */
import type { ComponentType } from "react";

import type { NdmspcActionReporter, NdmspcRenderable } from "../types";
import JsonRenderer from "./JsonRenderer";
import JsrootRenderer from "./JsrootRenderer";
import LogRenderer from "./LogRenderer";
import LogStringRenderer from "./LogStringRenderer";
import MarkdownRenderer from "./MarkdownRenderer";
import MermaidRenderer from "./MermaidRenderer";
import NamedRenderer from "./NamedRenderer";
import RenderersRenderer from "./RenderersRenderer";
import TreeRenderer from "./TreeRenderer";
import { logStringOf } from "./logString";
import { namedOf } from "./named";
import {
  JSON_SAMPLE,
  JSROOT_SAMPLE,
  NAMED_SAMPLE,
  LOG_SAMPLE,
  MARKDOWN_SAMPLE,
  MERMAID_SAMPLE,
  TREE_SAMPLE,
} from "./samples";

/** What every renderer component is handed. */
export interface NdmspcRendererProps {
  /** The object to draw. */
  object: NdmspcRenderable;
  /** Report what the object produced (a click, a hover) — with the renderer's own `args`. */
  onAction?: NdmspcActionReporter;
}

/** One entry of the registry. */
export interface NdmspcRenderer {
  /** The `kind` this renderer answers to. */
  id: string;
  /** What the catalogue shows. */
  label: string;
  /** Claim an object the registry could not name by `kind` (optional). */
  canRender?: (object: NdmspcRenderable) => boolean;
  /** The component that draws it. */
  Component: ComponentType<NdmspcRendererProps>;
  /** An object to draw in the catalogue, so the renderer can be seen (optional). */
  sample?: NdmspcRenderable;
}

const registry = new Map<string, NdmspcRenderer>();
const listeners = new Set<() => void>();
/** Cached so `renderers()` is a stable snapshot for `useSyncExternalStore`. */
let snapshot: NdmspcRenderer[] = [];

/** Register (or replace) a renderer. The viewport picks it up immediately. */
export function registerRenderer(renderer: NdmspcRenderer): void {
  registry.set(renderer.id, renderer);
  snapshot = [...registry.values()];
  for (const listener of listeners) listener();
}

/** Every registered renderer, in registration order (a stable reference until one is registered). */
export function renderers(): NdmspcRenderer[] {
  return snapshot;
}

/** Subscribe to registrations, so a catalogue re-renders when one is added. */
export function subscribeRenderers(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The renderer for an object: the first that claims it by shape, else the one its `kind` names.
 *
 * A claim wins over the kind because a room names every object it draws `jsroot` — the shape is what
 * says "this is not one to draw" (an `Ndmspc::NLogString`, a message to read). Nothing built in claims
 * by shape, so an object a `kind` already answers for is unaffected.
 */
export function findRenderer(object: NdmspcRenderable): NdmspcRenderer | undefined {
  for (const renderer of registry.values()) {
    if (renderer.canRender?.(object) === true) return renderer;
  }
  return registry.get(object.kind);
}

// The built-ins: one line each, next to their peers. A new renderer is added here the same way.
registerRenderer({ id: "json", label: "JSON", Component: JsonRenderer, sample: JSON_SAMPLE });
registerRenderer({ id: "log", label: "Log", Component: LogRenderer, sample: LOG_SAMPLE });
// Claimed by shape, not by `kind`: the room sends an `Ndmspc::NLogString` as `jsroot` like everything
// else, and this is what says it is a message to read rather than an object to draw.
registerRenderer({
  id: "logstring",
  label: "Log string",
  Component: LogStringRenderer,
  canRender: (object) => logStringOf(object.value) !== null,
});
registerRenderer({
  id: "jsroot",
  label: "jsroot",
  Component: JsrootRenderer,
  sample: JSROOT_SAMPLE,
});
// A TNamed has a name and a title but nothing to draw, so jsroot refuses it ("cannot be shown with
// draw"): print the two strings instead. Claimed by shape, like the log string above.
registerRenderer({
  id: "named",
  label: "Name and title",
  Component: NamedRenderer,
  canRender: (object) => namedOf(object.value) !== null,
  sample: NAMED_SAMPLE,
});
registerRenderer({
  id: "markdown",
  label: "Markdown",
  Component: MarkdownRenderer,
  sample: MARKDOWN_SAMPLE,
});
registerRenderer({
  id: "mermaid",
  label: "Mermaid",
  Component: MermaidRenderer,
  sample: MERMAID_SAMPLE,
});
registerRenderer({ id: "tree", label: "Tree", Component: TreeRenderer, sample: TREE_SAMPLE });
registerRenderer({ id: "renderers", label: "Renderers", Component: RenderersRenderer });
