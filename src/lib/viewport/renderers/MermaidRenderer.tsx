/**
 * NDMSPC UI — the `mermaid` renderer (registered in `./index`).
 *
 * Draws a Mermaid diagram: `value` is the diagram source (`graph TD; A-->B;` …). `mermaid` is
 * imported lazily — it is by far the largest dependency, and a room that never shows a diagram
 * should not fetch it.
 *
 * Mermaid runs with `securityLevel: "strict"`, so labels are sanitized by mermaid itself and no
 * click/script handlers are emitted; the SVG it produces is what is placed in the container.
 */
import { useEffect, useRef } from "react";

import { messageOf } from "../../tools";
import type { NdmspcRendererProps } from "./index";

/** The slice of `mermaid` this renderer uses. */
interface MermaidLike {
  initialize: (config: Record<string, unknown>) => void;
  render: (id: string, code: string) => Promise<{ svg: string }>;
}

/**
 * `mermaid`, loaded once on first use and configured as it arrives. The import lives here rather
 * than in the component because the library's React Compiler rejects a dynamic `import()` in a
 * component body.
 */
let mermaidModule: Promise<MermaidLike> | undefined;
function loadMermaid(): Promise<MermaidLike> {
  mermaidModule ??= import("mermaid").then((module) => {
    const mermaid = (module as { default: MermaidLike }).default;
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
    return mermaid;
  });
  return mermaidModule;
}

/** Every diagram needs its own element id, so mermaid does not confuse two of them. */
let diagramCounter = 0;

export default function MermaidRenderer({ object }: NdmspcRendererProps) {
  const container = useRef<HTMLDivElement>(null);
  const code = typeof object.value === "string" ? object.value : "";

  useEffect(() => {
    const element = container.current;
    if (element === null) return;

    let cancelled = false;
    void loadMermaid()
      .then(async (mermaid) => {
        if (cancelled) return;
        diagramCounter += 1;
        try {
          const { svg } = await mermaid.render(`ndmspc-mermaid-${diagramCounter}`, code);
          if (!cancelled) element.innerHTML = svg;
        } catch (reason: unknown) {
          if (!cancelled) element.textContent = messageOf(reason);
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) element.textContent = messageOf(reason);
      });

    return () => {
      cancelled = true;
    };
  }, [code]);

  return (
    <div ref={container} className="flex w-full justify-center overflow-auto [&_svg]:max-w-full" />
  );
}
