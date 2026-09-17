import { create } from "zustand";
import type { WsAuthError } from "../lib/wsAuthManager";

interface WsConnectionState {
  wsConnected: boolean;
  /** True while the socket is open but the server auth handshake is pending. */
  wsConnecting: boolean;
  /** True when the server demands sign-in and no valid session is available. */
  wsAuthRequired: boolean;
  /** Last authentication error, when any. */
  wsAuthError: WsAuthError | null;
  /** WebSocket url the connection state refers to. */
  activeWsUrl: string | null;

  setWsConnected: (wsConnected: boolean, wsUrl?: string) => void;
  /** Sets the whole connection snapshot at once (used by wsAuthManager). */
  setWsConnection: (snapshot: {
    wsConnected: boolean;
    wsConnecting: boolean;
    wsAuthRequired: boolean;
    wsAuthError: WsAuthError | null;
  }) => void;
  setActiveWsUrl: (wsUrl: string | null) => void;
}

export const useConnectionStore = create<WsConnectionState>((set) => ({
  wsConnected: false,
  wsConnecting: false,
  wsAuthRequired: false,
  wsAuthError: null,
  activeWsUrl: null,

  setWsConnected: (wsConnected, wsUrl) =>
    set(() => ({
      wsConnected,
      ...(wsUrl !== undefined ? { activeWsUrl: wsUrl } : {}),
      // A direct "connected" report also clears transient flags.
      ...(wsConnected
        ? { wsConnecting: false, wsAuthRequired: false, wsAuthError: null }
        : {}),
    })),

  setWsConnection: (snapshot) =>
    set(() => ({
      ...snapshot,
    })),

  setActiveWsUrl: (wsUrl) => set({ activeWsUrl: wsUrl }),
}));
