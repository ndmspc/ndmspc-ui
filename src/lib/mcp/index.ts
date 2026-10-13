/**
 * NDMSPC UI — MCP client barrel.
 *
 * A minimal client for a room's in-process MCP endpoint: list the tools, call
 * one. Framework-agnostic.
 */
export { NdmspcMcpClient, NdmspcMcpError } from "./NdmspcMcpClient";
export type {
  NdmspcMcpClientOptions,
  NdmspcMcpTool,
  NdmspcMcpToolResult,
  NdmspcTutorial,
  NdmspcTutorialStep,
} from "./types";
