import { useSyncExternalStore } from "react";

import { getThemeState, subscribeTheme } from "./theme";
import type { NdmspcThemeState } from "./theme";

/**
 * The current theme, re-rendering the caller when it changes. Call `initTheme()` once first (the app
 * bar does) so the stored choice is applied and the OS preference is followed.
 */
export function useNdmspcTheme(): NdmspcThemeState {
  return useSyncExternalStore(subscribeTheme, getThemeState, getThemeState);
}
