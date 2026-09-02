import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface ApiServer {
  id: string;
  name: string;
  url: string;
  isActive: boolean;
}

const FALLBACK_SERVER: ApiServer = {
  id: 'default',
  name: 'Local Server',
  url: 'http://localhost:8080/api',
  isActive: true,
};

// Parses VITE_NDMSPC_API_SERVERS="<name>|<url>,<name2>|<url2>" into the servers
// list used to seed the store the first time a user has none configured yet.
function parseDefaultServers(): ApiServer[] {
  const raw = import.meta.env.VITE_NDMSPC_API_SERVERS as string | undefined;
  if (!raw) return [FALLBACK_SERVER];

  const servers = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry, index) => {
      const [name, url] = entry.split('|').map((part) => part.trim());
      return {
        id: index === 0 ? 'default' : `server-${index}`,
        name: name || `Server ${index + 1}`,
        url,
        isActive: index === 0,
      };
    })
    .filter((server) => Boolean(server.url));

  return servers.length > 0 ? servers : [FALLBACK_SERVER];
}

const DEFAULT_SERVERS = parseDefaultServers();

interface ApiState {
  servers: ApiServer[];
  activeServerId: string;
  skipServerSelectorPrompt: boolean;
  addServer: (name: string, url: string) => void;
  removeServer: (id: string) => void;
  clearServers: () => void;
  loadDefaultServers: () => void;
  setActiveServer: (id: string) => void;
  updateServer: (id: string, updates: Partial<Omit<ApiServer, 'id'>>) => void;
  setSkipServerSelectorPrompt: (skip: boolean) => void;
  getActiveServer: () => ApiServer | undefined;
}

export const useApiStore = create<ApiState>()(
  persist(
    (set, get) => ({
      servers: DEFAULT_SERVERS,
      activeServerId: DEFAULT_SERVERS[0].id,
      skipServerSelectorPrompt: false,

      addServer: (name, url) => set((state) => {
        // Auto-activate when added to an emptied list, since nothing else can be active
        const isFirst = state.servers.length === 0;
        const newServer: ApiServer = {
          id: `server-${Date.now()}`,
          name,
          url,
          isActive: isFirst,
        };
        return {
          servers: [...state.servers, newServer],
          ...(isFirst ? { activeServerId: newServer.id } : {}),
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

      clearServers: () => set(() => ({
        servers: [],
        activeServerId: '',
      })),

      loadDefaultServers: () => set(() => ({
        servers: DEFAULT_SERVERS,
        activeServerId: DEFAULT_SERVERS[0].id,
      })),

      updateServer: (id, updates) => set((state) => ({
        servers: state.servers.map((server) =>
          server.id === id ? { ...server, ...updates } : server
        ),
      })),

      setSkipServerSelectorPrompt: (skip) => set(() => ({
        skipServerSelectorPrompt: skip,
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
