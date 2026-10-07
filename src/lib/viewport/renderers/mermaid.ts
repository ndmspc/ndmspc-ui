/**
 * NDMSPC UI — drawing a Mermaid diagram.
 *
 * `mermaid` is by far the largest dependency, so it is loaded lazily and shared by everything that
 * draws a diagram: the `mermaid` renderer, and a markdown message that carries a ```mermaid fence. The
 * loader lives here rather than in a component because the library's React Compiler rejects a dynamic
 * `import()` in a component body, and because a module that exports both a component and a function
 * would break React's fast refresh.
 *
 * Mermaid runs with `securityLevel: "strict"`, so labels are sanitized by mermaid itself and no
 * click/script handlers are emitted; the SVG it produces is what is placed in the container.
 */
import { messageOf } from "../../tools";

/** The slice of `mermaid` this uses. */
export interface MermaidLike {
  initialize: (config: Record<string, unknown>) => void;
  render: (id: string, code: string) => Promise<{ svg: string }>;
}

/** `mermaid`, loaded once on first use and configured as it arrives. */
let mermaidModule: Promise<MermaidLike> | undefined;
export function loadMermaid(): Promise<MermaidLike> {
  mermaidModule ??= import("mermaid").then((module) => {
    const mermaid = (module as { default: MermaidLike }).default;
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
    return mermaid;
  });
  return mermaidModule;
}

/** Every diagram needs its own element id, so mermaid does not confuse two of them. */
let diagramCounter = 0;
export function nextDiagramId(): string {
  diagramCounter += 1;
  return `ndmspc-mermaid-${diagramCounter}`;
}

/**
 * Draw `code` as a diagram in `element`. A diagram mermaid cannot draw shows the reason in its place,
 * so a broken fence is visible rather than an empty box. `isCurrent` is checked after the drawing is
 * ready — mermaid draws asynchronously, and a second draw may have started and finished meanwhile — so
 * a stale diagram never overwrites a newer one.
 */
export async function drawDiagram(
  element: HTMLElement,
  code: string,
  isCurrent?: () => boolean,
): Promise<void> {
  const stale = (): boolean => isCurrent !== undefined && !isCurrent();
  try {
    const mermaid = await loadMermaid();
    const { svg } = await mermaid.render(nextDiagramId(), code);
    if (stale()) return;
    element.innerHTML = svg;
  } catch (reason: unknown) {
    if (stale()) return;
    element.textContent = messageOf(reason);
  }
}
