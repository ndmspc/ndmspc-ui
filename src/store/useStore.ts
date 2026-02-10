import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_SCHEMAS } from '../data/schemas';

const generateDefaults = (properties: any) => {
  if (!properties || typeof properties !== "object") return {};
  const defaults: any = {};
  Object.entries(properties).forEach(([key, prop]: [string, any]) => {
    if (prop.type === "object") {
      defaults[key] = generateDefaults(prop.properties || {});
    } else {
      if (prop.default !== undefined) defaults[key] = prop.default;
      else if (prop.type === "boolean") defaults[key] = false;
      else if (prop.enum?.length > 0) defaults[key] = prop.enum[0];
      else defaults[key] = prop.type === "number" || prop.type === "integer" ? 0 : "";
    }
  });
  return defaults;
};

interface AppState {
  workspaces: any[];
  liveConfigs: Record<string, any>;
  addWorkspace: (schema: any) => void;
  deleteWorkspace: (id: string) => void;
  updateConfig: (id: string, data: any) => void;
  updateWorkspaceTitle: (id: string, title: string) => void;
  updateWorkspace: (id: string, workspace: any) => void;
  clearAllWorkspaces: () => void;
  resetToDefaults: () => void;
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      workspaces: DEFAULT_SCHEMAS,
      liveConfigs: DEFAULT_SCHEMAS.reduce((acc, ws) => {
        acc[ws.id] = generateDefaults(ws.properties);
        return acc;
      }, {} as Record<string, any>),

      addWorkspace: (schema) => set((state) => {
        const newWorkspaces = [schema, ...state.workspaces];
        const newLiveConfigs = { ...state.liveConfigs, [schema.id]: generateDefaults(schema.properties) };
        return {
          workspaces: newWorkspaces,
          liveConfigs: newLiveConfigs
        };
      }),

      deleteWorkspace: (id) => set((state) => {
        const newLiveConfigs = { ...state.liveConfigs };
        delete newLiveConfigs[id];
        return {
          workspaces: state.workspaces.filter((ws) => ws.id !== id),
          liveConfigs: newLiveConfigs
        };
      }),

      updateConfig: (id, data) => set((state) => ({
        liveConfigs: { ...state.liveConfigs, [id]: data }
      })),

      updateWorkspaceTitle: (id, title) => set((state) => ({
        workspaces: state.workspaces.map((ws) =>
          ws.id === id ? { ...ws, title } : ws
        ),
      })),

      updateWorkspace: (id, workspace) => set((state) => ({
        workspaces: state.workspaces.map((ws) =>
          ws.id === id ? workspace : ws
        ),
        liveConfigs: { ...state.liveConfigs, [id]: generateDefaults(workspace.properties) }
      })),

      clearAllWorkspaces: () => set(() => ({
        workspaces: [],
        liveConfigs: {}
      })),

      resetToDefaults: () => set(() => ({
        workspaces: DEFAULT_SCHEMAS,
        liveConfigs: DEFAULT_SCHEMAS.reduce((acc, ws) => {
          acc[ws.id] = generateDefaults(ws.properties);
          return acc;
        }, {} as Record<string, any>)
      })),
    }),
    {
      name: 'ndmspc-workspaces-storage',
      partialize: (state) => ({ workspaces: state.workspaces, liveConfigs: state.liveConfigs }),
    }
  )
);

