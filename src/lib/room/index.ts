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
// The room's in-flight actions (what the app-wide overlay shows a viewer that did not start them).
export {
  busyActionsOf,
  clearRoomBusy,
  detailOf,
  getRoomBusy,
  publishRoomBusy,
  remoteActivitiesOf,
  subscribeRoomBusy,
} from "./busy";
export type { NdmspcBusyAction } from "./busy";
export { roomApiBase, roomApiPath, roomIdOf, roomMcpUrl, roomRouterBaseOf, roomWsUrl } from "./url";
export type { NdmspcRoomUrlOptions } from "./url";
export { MAX_RECONNECT_ATTEMPTS } from "./types";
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
