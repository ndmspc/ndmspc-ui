/**
 * NDMSPC UI — `NdmspcRenderers`.
 *
 * The catalogue of renderers: what each one answers to, and a **live sample** of it. It is the
 * surface that shows how the viewport draws its objects, and the worked answer to "how do I add
 * one?" — register a renderer with a `sample` and it appears here, drawn by its own component.
 */
import { useSyncExternalStore } from "react";

import { cn } from "../../utils";
import { renderers, subscribeRenderers } from "../../viewport/renderers";
import type { NdmspcRenderer } from "../../viewport/renderers";

export interface NdmspcRenderersProps {
  className?: string;
}

export default function NdmspcRenderers({ className }: NdmspcRenderersProps) {
  const all = useSyncExternalStore(subscribeRenderers, renderers, renderers);

  if (all.length === 0) {
    return <p className="text-[11px] text-muted-foreground">No renderers registered.</p>;
  }

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col gap-2 overflow-auto", className)}>
      {all.map((renderer) => (
        <RendererCard key={renderer.id} renderer={renderer} />
      ))}
    </div>
  );
}

/** One renderer: its name, the `kind` it answers to, and its sample drawn by its own component. */
function RendererCard({ renderer }: { renderer: NdmspcRenderer }) {
  const { Component, sample } = renderer;
  return (
    <div className="shrink-0 rounded-lg border border-border">
      <div className="flex items-center gap-2 border-b border-border px-2 py-1">
        <span className="text-[11px] font-semibold text-foreground">{renderer.label}</span>
        <span className="font-mono text-[10px] text-muted-foreground">kind: {renderer.id}</span>
      </div>
      <div className="h-44 overflow-auto p-2">
        {sample === undefined ? (
          <p className="text-[11px] text-muted-foreground">
            No sample registered for this renderer.
          </p>
        ) : (
          <Component object={sample} />
        )}
      </div>
    </div>
  );
}
