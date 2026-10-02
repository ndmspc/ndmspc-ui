/**
 * NDMSPC UI — the `tree` renderer (registered in `./index`).
 *
 * Draws a nested structure a tool builds (a ROOT file's directory/object tree, say) with the generic
 * `NdmspcTree`. `value` is `{ root, nodes }` — or a bare node array — and each node may carry an
 * `action`: a click on a row reports it (the host sends the request), and expanding a childless node
 * reports its `loadAction` so the tool can send the children. The renderer makes no request itself,
 * exactly as the jsroot renderer does not.
 */
import { useState } from "react";

import NdmspcTree from "../../components/NdmspcTree/NdmspcTree";
import { readTree } from "../../tree/model";
import type { NdmspcRendererProps } from "./index";

export default function TreeRenderer({ object, onAction }: NdmspcRendererProps) {
  // The last node clicked is highlighted; the renderer keeps its own selection (the tree value is
  // replaced on every re-send, so the state has to live here rather than in the value).
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const tree = readTree(object.value);
  if (tree === undefined || tree.nodes.length === 0) {
    return <p className="p-3 text-[11px] text-muted-foreground">No tree to show.</p>;
  }

  return (
    <div className="h-full w-full overflow-auto p-2">
      {tree.root === undefined ? null : (
        <div className="mb-1 px-1 text-[10px] tracking-wide text-muted-foreground uppercase">
          {tree.root}
        </div>
      )}
      <NdmspcTree
        nodes={tree.nodes}
        selectedId={selected}
        onNodeClick={(node) => {
          setSelected(node.id);
          if (node.action !== undefined) onAction?.(node.action);
        }}
        onToggle={(node, open) => {
          if (open && node.children === undefined && node.loadAction !== undefined) {
            setSelected(node.id);
            onAction?.(node.loadAction);
          }
        }}
      />
    </div>
  );
}
