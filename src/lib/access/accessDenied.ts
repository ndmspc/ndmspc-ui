/**
 * NDMSPC UI — global "access denied" state.
 *
 * A small store holding the message the server used to refuse this user, so one app-wide screen can
 * cover every view while it stands. The server refuses a user who authenticated but is not on its
 * allowed-user list (see `NDMSPC_ALLOWED_USERS`); the refusal carries the deployment's own message,
 * and this is where it is kept until the user signs in again.
 *
 * Framework-agnostic, like `boot/bootSplash.ts`: the store knows nothing about React, and any part of
 * an app can drive it.
 */
import { isRecord } from "../auth/utils";

/** The code the server uses to refuse an authenticated user who may not enter. */
export const USER_NOT_ALLOWED_CODE = "user_not_allowed";

/** What the screen shows. */
export interface NdmspcAccessDeniedState {
  /** The server's own words: what a refused user is told, e.g. how to request access. */
  message: string;
}

type Listener = () => void;
const listeners = new Set<Listener>();

let state: NdmspcAccessDeniedState | null = null;

function setState(next: NdmspcAccessDeniedState | null): void {
  if (next === null && state === null) return;
  if (next !== null && state !== null && state.message === next.message) return;
  state = next === null ? null : Object.freeze(next);
  for (const listener of listeners) listener();
}

/** Blocks the app with `message` until {@link clearAccessDenied}. */
export function showAccessDenied(message: string): void {
  setState({ message: message === "" ? "You are not allowed to enter this service." : message });
}

/** Removes the block — a successful connection again. */
export function clearAccessDenied(): void {
  setState(null);
}

/** Current state; the reference only changes when the state does. */
export function getAccessDenied(): NdmspcAccessDeniedState | null {
  return state;
}

/** Subscribes to changes; returns an unsubscribe function. */
export function subscribeAccessDenied(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The message to block with when `payload` is the server's "user not allowed" refusal, else null.
 *
 * Accepts the shape the server answers with: the `/api` envelope `{result:"failure", code, error}`
 * and a websocket `authentication_error` payload `{code, message}`. Any other payload is not this
 * refusal, and returns null.
 */
export function accessDeniedOf(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  if (payload["code"] !== USER_NOT_ALLOWED_CODE) return null;
  const message = payload["error"] ?? payload["message"];
  return typeof message === "string" && message !== "" ? message : null;
}
