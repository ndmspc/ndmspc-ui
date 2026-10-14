/**
 * NDMSPC UI — `useNdmspcRooms` hook.
 *
 * Creates and owns a {@link NdmspcRoomService} for the mounted component, starts
 * its polling and exposes the snapshot plus bound room actions. The service is
 * rebuilt only when the endpoint or refresh interval changes; the auth header and
 * error callbacks are pushed into it, so a re-render never tears the polling (or
 * an in-flight action) down.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";

import { NdmspcRoomService } from "../rooms/NdmspcRoomService";
import type {
  NdmspcRoomApplyReport,
  NdmspcRoomChange,
  NdmspcRoomDeleteReport,
} from "../rooms/NdmspcRoomService";
import type {
  NdmspcRoomBackup,
  NdmspcRoomConfig,
  NdmspcRoomImportResult,
  NdmspcRoomRestoreResult,
  NdmspcRoomServiceOptions,
  NdmspcRoomStateSnapshot,
  NdmspcRoomVersion,
} from "../rooms/types";

/** Room state plus the actions exposed to components. */
export interface NdmspcRoomsApi extends NdmspcRoomStateSnapshot {
  /** The underlying service, for advanced use. */
  service: NdmspcRoomService;
  /** The MCP endpoint in use. */
  endpoint: string;
  /** Automatic refresh interval in seconds (`0` = manual only). */
  refreshIntervalSeconds: number;
  refresh: () => Promise<void>;
  /** Remembers that somebody has just gone into a room, so its row reads active while the router catches up. */
  markUsed: (room: string) => void;
  /**
   * Ensures a room, optionally at one of the deployment's pod profiles.
   *
   * Answers the id the room is known by (the router names a room after whoever creates it), which is
   * what a view selects the row by once the list holds it.
   */
  open: (room: string, profile?: string) => Promise<string>;
  /**
   * Rolls a room onto a chosen image tag (`target.tag`) or a full image reference it has run before
   * (`target.image`, one of {@link versions}; wins over the tag), and answers whether it was accepted -
   * a room somebody is in is refused with `code: "in_use"` unless `force` is set, which is what a
   * view's confirm-then-force flow reads.
   */
  upgrade: (
    room: string,
    target?: { tag?: string; image?: string },
    options?: { force?: boolean; wait?: boolean; autoUpdate?: boolean },
  ) => Promise<{ ok: boolean; code: string; error: string }>;
  /**
   * The images a room has actually run (its Knative revisions), newest first - the rollback list. Read
   * on demand (a `room_status` call), so it costs nothing until the update dialog is opened.
   */
  versions: (room: string) => Promise<NdmspcRoomVersion[]>;
  /** Reads the cluster's capacity (what the rooms cost, and what is left) into the snapshot. */
  refreshCapacity: () => Promise<void>;
  /** Reads one room's session - what a backup would store for it - into the snapshot. */
  readSession: (room: string) => Promise<void>;
  /** Forgets one room's stored session, so the next time it is entered it starts empty. */
  clearSession: (room: string) => Promise<void>;
  /**
   * Says which room the view is showing, so the router pushes that room's session (topic `room/<id>`).
   * An empty room watches the list alone.
   */
  watchRoom: (room: string) => void;
  status: (room: string) => Promise<void>;
  close: (room: string) => Promise<void>;
  /** Deletes several rooms one at a time; what went and what would not comes back in the report. */
  closeMany: (rooms: readonly string[]) => Promise<NdmspcRoomDeleteReport>;
  /**
   * Changes several rooms at once - their size, their image, or both - one at a time, and answers what
   * became of each: `applied`, `skipped` for a room somebody is in (refused as `in_use` unless `force`),
   * or `failed` with the router's reason.
   */
  applyMany: (
    rooms: readonly string[],
    change: NdmspcRoomChange,
    options?: { force?: boolean },
  ) => Promise<NdmspcRoomApplyReport>;
  backup: () => Promise<NdmspcRoomBackup | null>;
  /** Ensures and replays the rooms of a backup document; `replace` deletes the existing ones first. */
  restore: (
    document: NdmspcRoomBackup,
    options?: { replace?: boolean },
  ) => Promise<NdmspcRoomRestoreResult | null>;
  /**
   * Exports one room's configuration - the file, the steps, the size, the view - or `null` on failure.
   * It holds nothing about the room, so it is what somebody hands to somebody else.
   */
  exportRoom: (room: string) => Promise<NdmspcRoomConfig | null>;
  /**
   * Puts a configuration into a room: the room is deleted if the router tracks it, and created again
   * carrying the configuration. A room that is not there is simply created.
   */
  importRoom: (
    room: string,
    config: NdmspcRoomConfig | NdmspcRoomBackup | Record<string, unknown>,
    profile?: string,
  ) => Promise<NdmspcRoomImportResult | null>;
}

/**
 * Subscribes React to the room router. Must be given a stable `baseUrl`.
 */
export function useNdmspcRooms(options: NdmspcRoomServiceOptions): NdmspcRoomsApi {
  const { baseUrl, refreshSeconds, fetchImpl, timeoutMs, credentials } = options;

  const service = useMemo(
    () => new NdmspcRoomService({ baseUrl, refreshSeconds, fetchImpl, timeoutMs, credentials }),
    [baseUrl, refreshSeconds, fetchImpl, timeoutMs, credentials],
  );

  // The callbacks are pushed into the service (which reads them at call time), so
  // a re-render never rebuilds the service or tears down polling / in-flight work.
  useEffect(() => {
    service.setAuthHeadersProvider(options.getAuthHeaders);
  }, [service, options.getAuthHeaders]);
  useEffect(() => {
    service.setAuthErrorHandler(options.onAuthError);
  }, [service, options.onAuthError]);
  useEffect(() => {
    // Pushed in rather than passed to the constructor, so a viewer that arrives late does not rebuild
    // the service and tear down polling.
    service.setViewer(options.viewer);
  }, [service, options.viewer]);

  useEffect(() => {
    service.start();
    return () => service.dispose();
  }, [service]);

  const state = useSyncExternalStore(service.subscribe, service.getState, service.getState);

  return {
    ...state,
    service,
    endpoint: service.url,
    refreshIntervalSeconds: service.refreshIntervalSeconds,
    refresh: service.refresh,
    markUsed: service.markUsed,
    open: service.open,
    upgrade: service.upgrade,
    versions: service.versions,
    refreshCapacity: service.refreshCapacity,
    readSession: service.readSession,
    clearSession: service.clearSession,
    watchRoom: service.watchRoom,
    status: service.status,
    close: service.close,
    closeMany: service.closeMany,
    applyMany: service.applyMany,
    backup: service.backup,
    restore: service.restore,
    exportRoom: service.exportRoom,
    importRoom: service.importRoom,
  };
}
