/**
 * NDMSPC UI — `useOptionalNdmspcAuth` hook.
 *
 * Like {@link useNdmspcAuth} but safe to call outside `NdmspcAuthProvider`,
 * returning `null` instead of throwing. Used by components that work with or
 * without authentication (an anonymous router still serves rooms) yet want the
 * `Authorization` header when a session exists.
 */
import { useContext, useSyncExternalStore } from "react";

import type { NdmspcAuthState } from "../auth/types";
import { NdmspcAuthContext } from "./ndmspcAuthContext";
import type { NdmspcAuthApi } from "./useNdmspcAuth";

const ANONYMOUS_STATE: NdmspcAuthState = Object.freeze({
  status: "unconfigured",
  kind: null,
  providerId: null,
  profile: null,
  token: null,
  tokenExpiresAt: null,
  sessionExpiresAt: null,
  error: null,
});

const NO_SUBSCRIPTION = () => () => {};
const getAnonymousState = () => ANONYMOUS_STATE;

/**
 * Returns the authentication state and actions when inside an
 * `NdmspcAuthProvider`, or `null` when there is none.
 */
export function useOptionalNdmspcAuth(): NdmspcAuthApi | null {
  const service = useContext(NdmspcAuthContext);
  const state = useSyncExternalStore(
    service === null ? NO_SUBSCRIPTION : service.subscribe,
    service === null ? getAnonymousState : service.getState,
    service === null ? getAnonymousState : service.getState,
  );

  if (service === null) return null;

  return {
    ...state,
    service,
    options: service.getOptions(),
    login: service.login,
    logout: service.logout,
    refreshToken: service.ensureFreshToken,
    hasProvider: service.hasProvider,
    getAuthHeaders: service.getAuthHeaders,
    // The token itself, for the places a header cannot go: a websocket presents it in its first
    // frame (the rooms view's watcher, the room's own socket).
    getToken: service.getToken,
  };
}
