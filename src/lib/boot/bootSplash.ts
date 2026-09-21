/**
 * NDMSPC UI — global boot-splash state.
 *
 * A small store any part of an app can drive to cover the whole viewport while
 * something is starting up. It knows nothing about authentication: the auth
 * service uses it for the sign-in/sign-out redirect round-trip, and other boot
 * work (loading a workspace, waiting for a backend, …) can use the same API.
 *
 * `showBootSplash(label, { persist: true })` also keeps the label for the next
 * page load, which is what makes the overlay survive a redirect reload. That
 * label is consumed when this module is evaluated, so it shows exactly once.
 */
const STORAGE_KEY = "ndmspc-boot:label";
const DEFAULT_LABEL = "Loading…";

/** What the overlay shows. */
export interface NdmspcBootSplashState {
  visible: boolean;
  label: string;
}

/** Options for {@link showBootSplash}. */
export interface NdmspcBootSplashOptions {
  /**
   * Keep the label for the next page load, for waits that survive a reload (a
   * provider redirect is the motivating case).
   */
  persist?: boolean;
}

type Listener = () => void;
const listeners = new Set<Listener>();

function readPersistedLabel(): string | null {
  try {
    const label = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    return label;
  } catch {
    return null;
  }
}

function persistLabel(label: string): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, label);
  } catch {
    // Storage unavailable: the label simply does not survive the reload.
  }
}

// Read at load time — module evaluation runs before the first render — so a label
// stored before a redirect is visible from the first paint instead of only once
// an effect has run.
const persistedLabel = readPersistedLabel();
let state: NdmspcBootSplashState = Object.freeze(
  persistedLabel === null
    ? { visible: false, label: DEFAULT_LABEL }
    : { visible: true, label: persistedLabel },
);

function setState(next: NdmspcBootSplashState): void {
  state = Object.freeze(next);
  for (const listener of listeners) listener();
}

/** Covers the viewport with a spinner and `label` until {@link hideBootSplash}. */
export function showBootSplash(
  label: string = DEFAULT_LABEL,
  options: NdmspcBootSplashOptions = {},
): void {
  if (options.persist === true) persistLabel(label);
  setState({ visible: true, label });
}

/** Removes the overlay, including any label persisted for this page load. */
export function hideBootSplash(): void {
  // A label persisted for a redirect that never happened must not reappear on the
  // next load, so hiding also drops it.
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to do.
  }
  setState({ visible: false, label: DEFAULT_LABEL });
}

/** Current state; the reference only changes when the state does. */
export function getBootSplashState(): NdmspcBootSplashState {
  return state;
}

/** Subscribes to changes; returns an unsubscribe function. */
export function subscribeBootSplash(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
