/**
 * NDMSPC UI — room router core barrel.
 *
 * Framework-agnostic: usable without React via `getState()` / `subscribe()`.
 */
export { NdmspcRoomClient, NdmspcRoomError } from "./NdmspcRoomClient";
export { NdmspcRoomService } from "./NdmspcRoomService";
export { roomBaseUrl, roomMcpEndpoint, roomPageUrl, roomServingUrl, roomServingWsUrl } from "./url";
export type {
  NdmspcRoomBackup,
  NdmspcRoomBackupEntry,
  NdmspcRoomClientOptions,
  NdmspcRoomClose,
  NdmspcRoomCode,
  NdmspcRoomInfo,
  NdmspcRoomList,
  NdmspcRoomOpen,
  NdmspcRoomPhase,
  NdmspcRoomRestoreEntry,
  NdmspcRoomRestoreResult,
  NdmspcRoomServiceOptions,
  NdmspcRoomState,
  NdmspcRoomStateSnapshot,
  NdmspcRoomStatus,
} from "./types";
