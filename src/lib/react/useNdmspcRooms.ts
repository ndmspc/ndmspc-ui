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
  NdmspcRoomBackup,
  NdmspcRoomRestoreResult,
  NdmspcRoomServiceOptions,
  NdmspcRoomStateSnapshot,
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
  /** Reads the cluster's capacity (what the rooms cost, and what is left) into the snapshot. */
  refreshCapacity: () => Promise<void>;
  /** Reads one room's session - what a backup would store for it - into the snapshot. */
  readSession: (room: string) => Promise<void>;
  status: (room: string) => Promise<void>;
  close: (room: string) => Promise<void>;
  backup: () => Promise<NdmspcRoomBackup | null>;
  /** Ensures and replays the rooms of a backup document; `replace` deletes the existing ones first. */
  restore: (
    document: NdmspcRoomBackup,
    options?: { replace?: boolean },
  ) => Promise<NdmspcRoomRestoreResult | null>;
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
    refreshCapacity: service.refreshCapacity,
    readSession: service.readSession,
    status: service.status,
    close: service.close,
    backup: service.backup,
    restore: service.restore,
  };
}
