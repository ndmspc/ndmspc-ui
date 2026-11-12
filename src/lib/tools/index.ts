/**
 * NDMSPC UI — tool core barrel.
 *
 * What the tool panels (`NdmspcMcpTools`, `NdmspcGroupTools`) are built on:
 * the shared types, the group/action name rule and the HTTP MCP tools store.
 * Framework-agnostic.
 */
export { UNGROUPED_LABEL, groupTools, splitToolName } from "./grouping";
export { controlToolName } from "./control";
export type { NdmspcControlRole } from "./control";
export { hasMacroTool, macroOf, withGuards } from "./macro";
export type { NdmspcMacroReply } from "./macro";
export { NdmspcMcpToolsStore } from "./NdmspcMcpToolsStore";
export type { NdmspcMcpToolsSnapshot, NdmspcMcpToolsStoreOptions } from "./NdmspcMcpToolsStore";
export { defaultArguments, formatToolResult, liveDefaultsOf, messageOf } from "./schema";
export { toolTree } from "./tree";
export type {
  NdmspcToolEntry,
  NdmspcToolGroup,
  NdmspcToolNode,
  NdmspcToolsMode,
  NdmspcToolsSource,
  NdmspcToolsStatus,
  NdmspcToolsView,
} from "./types";
