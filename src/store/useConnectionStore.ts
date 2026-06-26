import { create } from "zustand";

interface ConnectionState {
  wsConnected: boolean;
  setWsConnected: (wsConnected: boolean) => void;
}

export const useConnectionStore = create<ConnectionState>((set) => ({
  wsConnected: false,
  setWsConnected: (wsConnected) => set({ wsConnected }),
}));
