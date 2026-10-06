/**
 * NDMSPC UI — combination Explorer.
 *
 * `NdmspcExplorer` is the combination manager: the picked branch as a stack of elements with the pads
 * beside it. `NdmspcInspector` — the detail pane the Explorer used before the stack replaced it — is
 * still exported for anyone holding it, but the Explorer no longer renders it.
 */
export { default } from "./NdmspcExplorer";
export { default as NdmspcExplorer } from "./NdmspcExplorer";
export type { NdmspcExplorerProps } from "./NdmspcExplorer";
export { default as NdmspcInspector } from "./NdmspcInspector";
export type { NdmspcInspectorProps } from "./NdmspcInspector";
export { default as NdmspcRunDialog } from "./NdmspcRunDialog";
export type { NdmspcRunDialogProps } from "./NdmspcRunDialog";
