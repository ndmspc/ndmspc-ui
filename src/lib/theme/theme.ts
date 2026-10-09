/**
 * NDMSPC UI — the theme store.
 *
 * Light / dark / system, applied by toggling the `dark` class on `<html>` (the CSS is already there:
 * the `.dark` token overrides in `index.css`). The choice is remembered in localStorage; `"system"`
 * follows the OS preference and keeps following it while it is selected.
 *
 * A tiny module-level store like `boot/`, `activity/` and `tour/`: the app calls `initTheme()` once
 * (the app bar does) and reads it through `useNdmspcTheme()`; nothing else has to know.
 */

/** What the user picked. */
export type NdmspcTheme = "light" | "dark" | "system";

/** What is actually applied. */
export type NdmspcResolvedTheme = "light" | "dark";

export interface NdmspcThemeState {
  /** What the user picked. */
  theme: NdmspcTheme;
  /** What is on screen — `system` resolved to `light`/`dark`. */
  resolved: NdmspcResolvedTheme;
}

const STORAGE_KEY = "ndmspc:theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

type Listener = () => void;

let state: NdmspcThemeState = Object.freeze({ theme: "system", resolved: "light" });
const listeners = new Set<Listener>();
let initialized = false;

/** The theme `preference` resolves to, given whether the OS currently prefers dark. */
export function resolveTheme(
  preference: NdmspcTheme,
  systemPrefersDark: boolean,
): NdmspcResolvedTheme {
  if (preference === "system") return systemPrefersDark ? "dark" : "light";
  return preference;
}

function isTheme(value: string | null): value is NdmspcTheme {
  return value === "light" || value === "dark" || value === "system";
}

function readStored(): NdmspcTheme {
  let raw: string | null = null;
  try {
    raw = globalThis.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage unavailable (private mode): the app's own default applies, below.
    raw = null;
  }
  // Light unless somebody has chosen otherwise: the app opens on its own surface, and following the OS
  // is the "System" choice in the menu rather than what a first visit gets.
  return isTheme(raw) ? raw : "light";
}

function writeStored(value: NdmspcTheme): void {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Storage unavailable: the choice stays in memory.
  }
}

function systemPrefersDark(): boolean {
  return typeof globalThis.matchMedia === "function"
    ? globalThis.matchMedia(DARK_QUERY).matches
    : false;
}

function apply(): void {
  const root = globalThis.document?.documentElement;
  if (root === undefined) return;
  root.classList.toggle("dark", state.resolved === "dark");
}

function commit(next: NdmspcThemeState): void {
  state = Object.freeze(next);
  apply();
  for (const listener of listeners) listener();
}

/** The current theme state; the reference only changes when it does. */
export function getThemeState(): NdmspcThemeState {
  return state;
}

/** Subscribes to changes; returns an unsubscribe function. */
export function subscribeTheme(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** What the user picked. */
export function getTheme(): NdmspcTheme {
  return state.theme;
}

/** Sets and remembers the choice, applying it right away. */
export function setTheme(theme: NdmspcTheme): void {
  if (theme === state.theme) return;
  writeStored(theme);
  commit({ theme, resolved: resolveTheme(theme, systemPrefersDark()) });
}

function onSystemChange(): void {
  if (state.theme !== "system") return;
  commit({ theme: "system", resolved: resolveTheme("system", systemPrefersDark()) });
}

/**
 * Applies the remembered (or system) theme once, and starts following the OS while on `"system"`.
 * Idempotent — safe to call from every mount that wants the theme applied.
 */
export function initTheme(): void {
  if (initialized) return;
  initialized = true;
  const theme = readStored();
  commit({ theme, resolved: resolveTheme(theme, systemPrefersDark()) });
  if (typeof globalThis.matchMedia === "function") {
    globalThis.matchMedia(DARK_QUERY).addEventListener("change", onSystemChange);
  }
}
