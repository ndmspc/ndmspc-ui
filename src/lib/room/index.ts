/**
 * NDMSPC UI — single-room core barrel.
 *
 * The websocket client, its message-handler registry and the URL helpers for one
 * NDMSPC room session. Framework-agnostic: usable without React via
 * `getState()` / `subscribe()`.
 */
export { NdmspcWsClient, NdmspcWsRequestError } from "./NdmspcWsClient";
export { NdmspcRoomSession } from "./NdmspcRoomSession";
export type {
  NdmspcRoomFile,
  NdmspcRoomFiles,
  NdmspcRoomSessionOptions,
  NdmspcRoomSnapshot,
} from "./NdmspcRoomSession";
export { failureOf } from "./reply";
export { defaultHandlers } from "./handlers";
export { roomApiBase, roomIdOf, roomMcpUrl, roomRouterBaseOf, roomWsUrl } from "./url";
export type { NdmspcRoomUrlOptions } from "./url";
export type {
  NdmspcClientSample,
  NdmspcCombinationNode,
  NdmspcCombinations,
  NdmspcHandlerContext,
  NdmspcLogEntry,
  NdmspcMessageHandler,
  NdmspcServerStats,
  NdmspcWorkspace,
  NdmspcWsClientInfo,
  NdmspcWsClientOptions,
  NdmspcWsError,
  NdmspcWsFrame,
  NdmspcWsPhase,
  NdmspcWsReply,
  NdmspcWsRequestOptions,
  NdmspcWsState,
} from "./types";
