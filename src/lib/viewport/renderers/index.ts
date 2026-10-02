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
 * A renderer may also implement `canRender` to claim objects by their shape rather than their `kind`
 * (a fallback), and reports what an object produced through `onAction` — it never performs a request
 * itself.
 */
import type { ComponentType } from "react";

import type { NdmspcActionReporter, NdmspcRenderable } from "../types";
import JsonRenderer from "./JsonRenderer";
import JsrootRenderer from "./JsrootRenderer";
import LogRenderer from "./LogRenderer";
import MarkdownRenderer from "./MarkdownRenderer";
import MermaidRenderer from "./MermaidRenderer";
import RenderersRenderer from "./RenderersRenderer";
import TreeRenderer from "./TreeRenderer";
import {
  JSON_SAMPLE,
  JSROOT_SAMPLE,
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

/** The renderer for an object: by its `kind`, else the first that claims it by shape. */
export function findRenderer(object: NdmspcRenderable): NdmspcRenderer | undefined {
  const byKind = registry.get(object.kind);
  if (byKind !== undefined) return byKind;
  for (const renderer of registry.values()) {
    if (renderer.canRender?.(object) === true) return renderer;
  }
  return undefined;
}

// The built-ins: one line each, next to their peers. A new renderer is added here the same way.
registerRenderer({ id: "json", label: "JSON", Component: JsonRenderer, sample: JSON_SAMPLE });
registerRenderer({ id: "log", label: "Log", Component: LogRenderer, sample: LOG_SAMPLE });
registerRenderer({
  id: "jsroot",
  label: "jsroot",
  Component: JsrootRenderer,
  sample: JSROOT_SAMPLE,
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
