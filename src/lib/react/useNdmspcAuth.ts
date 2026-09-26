/**
 * NDMSPC UI — `useNdmspcAuth` hook.
 *
 * Subscribes React to the {@link NdmspcAuthService} snapshot store and exposes
 * the current state, the configured sign-in options and bound actions.
 */
import { useSyncExternalStore } from "react";

import type { NdmspcAuthService } from "../auth/NdmspcAuthService";
import type { NdmspcAuthOption, NdmspcAuthState } from "../auth/types";
import { useNdmspcAuthService } from "./ndmspcAuthContext";

/** Authentication state plus the actions exposed to components. */
export interface NdmspcAuthApi extends NdmspcAuthState {
  /** The underlying service, for advanced use. */
  service: NdmspcAuthService;
  /** Sign-in options derived from the configured providers. */
  options: NdmspcAuthOption[];
  /** Starts authentication with the given option (defaults to the first one). */
  login: (optionId?: string) => Promise<void>;
  /** Signs out of the active provider. */
  logout: () => Promise<void>;
  /** Refreshes the access token if it is about to expire. */
  refreshToken: (minValiditySeconds?: number) => Promise<string | null>;
  /** Whether a provider with this id is configured. */
  hasProvider: (providerId: string) => boolean;
  /** `Authorization` header when a token is held; empty for x509. */
  getAuthHeaders: () => Record<string, string>;
  /**
   * The access token itself, or null when there is none.
   *
   * For the places a header cannot go: a websocket presents its token in the first frame the server
   * expects, so a view that watches over a socket needs the token, not the header around it.
   */
  getToken: () => string | null;
}

/**
 * Returns the current authentication state, options and actions.
 *
 * Must be rendered inside `NdmspcAuthProvider`.
 */
export function useNdmspcAuth(): NdmspcAuthApi {
  const service = useNdmspcAuthService();
  const state = useSyncExternalStore(service.subscribe, service.getState, service.getState);

  return {
    ...state,
    service,
    options: service.getOptions(),
    login: service.login,
    logout: service.logout,
    refreshToken: service.ensureFreshToken,
    hasProvider: service.hasProvider,
    getAuthHeaders: service.getAuthHeaders,
    // The token itself, for the places a header cannot go (a websocket's first frame).
    getToken: service.getToken,
  };
}
