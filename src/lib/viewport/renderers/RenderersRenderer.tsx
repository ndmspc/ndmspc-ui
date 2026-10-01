/**
 * NDMSPC UI — the `renderers` renderer (registered in `./index`).
 *
 * Draws the renderer catalogue itself, so a pad can show how the viewport renders its objects: a tab
 * holding `{ kind: "renderers" }` is live documentation. Its `value` is unused.
 */
import NdmspcRenderers from "../../components/NdmspcViewport/NdmspcRenderers";

export default function RenderersRenderer() {
  return <NdmspcRenderers />;
}
