/**
 * NDMSPC UI — the `mermaid` renderer (registered in `./index`).
 *
 * Draws a Mermaid diagram: `value` is the diagram source (`graph TD; A-->B;` …). `./mermaid` holds the
 * lazy loader, shared with a markdown message that carries a ```mermaid fence.
 */
import { useEffect, useRef } from "react";

import { drawDiagram } from "./mermaid";
import type { NdmspcRendererProps } from "./index";

export default function MermaidRenderer({ object }: NdmspcRendererProps) {
  const container = useRef<HTMLDivElement>(null);
  const code = typeof object.value === "string" ? object.value : "";

  useEffect(() => {
    const element = container.current;
    if (element === null) return;

    let current = true;
    void drawDiagram(element, code, () => current);

    return () => {
      current = false;
    };
  }, [code]);

  return (
    <div ref={container} className="flex w-full justify-center overflow-auto [&_svg]:max-w-full" />
  );
}
