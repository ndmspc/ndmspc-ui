import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface ApiServer {
  id: string;
  name: string;
  url: string;
  isActive: boolean;
}

const DEFAULT_API_SERVER: ApiServer = {
  id: 'default',
  name: 'Local Server',
  url: 'http://localhost:8080/api',
  isActive: true,
};

interface ApiState {
  servers: ApiServer[];
  activeServerId: string;
  addServer: (name: string, url: string) => void;
  removeServer: (id: string) => void;
  setActiveServer: (id: string) => void;
  updateServer: (id: string, updates: Partial<Omit<ApiServer, 'id'>>) => void;
  getActiveServer: () => ApiServer | undefined;
}

export const useApiStore = create<ApiState>()(
  persist(
    (set, get) => ({
      servers: [DEFAULT_API_SERVER],
      activeServerId: 'default',

      addServer: (name, url) => set((state) => {
        const newServer: ApiServer = {
          id: `server-${Date.now()}`,
          name,
          url,
          isActive: false,
        };
        return {
          servers: [...state.servers, newServer],
        };
      }),

      removeServer: (id) => set((state) => {
        // Prevent removing the last server
        if (state.servers.length <= 1) {
          return state;
        }

        // If removing active server, switch to first remaining server
        const newServers = state.servers.filter((s) => s.id !== id);
        const newActiveId = state.activeServerId === id ? newServers[0].id : state.activeServerId;

        return {
          servers: newServers,
          activeServerId: newActiveId,
        };
      }),

      setActiveServer: (id) => set(() => ({
        activeServerId: id,
      })),

      updateServer: (id, updates) => set((state) => ({
        servers: state.servers.map((server) =>
          server.id === id ? { ...server, ...updates } : server
        ),
      })),

      getActiveServer: () => {
        const state = get();
        return state.servers.find((s) => s.id === state.activeServerId);
      },
    }),
    {
      name: 'ndmspc-api-servers-storage',
    }
  )
);
