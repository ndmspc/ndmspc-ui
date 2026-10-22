/**
 * NDMSPC UI — room router core barrel.
 *
 * Framework-agnostic: usable without React via `getState()` / `subscribe()`.
 */
export { NdmspcRoomClient, NdmspcRoomError } from "./NdmspcRoomClient";
export { NdmspcRoomService } from "./NdmspcRoomService";
export { roomBaseUrl, roomMcpEndpoint, roomPageUrl, roomServingUrl, roomServingWsUrl } from "./url";
export type {
  NdmspcRoomAccess,
  NdmspcRoomAccessLevel,
  NdmspcRoomBackup,
  NdmspcRoomBackupEntry,
  NdmspcRoomClientOptions,
  NdmspcRoomClose,
  NdmspcRoomCode,
  NdmspcRoomEntry,
  NdmspcRoomInfo,
  NdmspcRoomList,
  NdmspcRoomOpen,
  NdmspcRoomPhase,
  NdmspcRoomResources,
  NdmspcRoomRestoreEntry,
  NdmspcRoomRestoreResult,
  NdmspcRoomServiceOptions,
  NdmspcRoomState,
  NdmspcRoomStateSnapshot,
  NdmspcRoomStatus,
  NdmspcStatsPoint,
  NdmspcStatsRange,
  NdmspcStatsSummary,
  NdmspcStatsUser,
  NdmspcStatsWindow,
} from "./types";
export { NdmspcPresence } from "./NdmspcPresence";
export type { NdmspcPresenceOptions } from "./NdmspcPresence";
