import { create } from "zustand";
import { persist } from "zustand/middleware";

export const DEFAULT_WS_REQUEST_TIMEOUT_MS = 5 * 60 * 1_000;

interface GeneralSettingsState {
  wsRequestTimeoutMs: number;
  setWsRequestTimeoutMs: (timeoutMs: number) => void;
}

export const useGeneralSettingsStore = create<GeneralSettingsState>()(
  persist(
    (set) => ({
      wsRequestTimeoutMs: DEFAULT_WS_REQUEST_TIMEOUT_MS,
      setWsRequestTimeoutMs: (timeoutMs) => set({ wsRequestTimeoutMs: timeoutMs }),
    }),
    {
      name: "ndmspc-general-settings-storage",
    }
  )
);
