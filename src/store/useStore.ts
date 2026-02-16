import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_SCHEMAS } from '../data/schemas';

const generateDefaults = (properties: any) => {
  if (!properties || typeof properties !== "object") return {};
  const defaults: any = {};
  Object.entries(properties).forEach(([key, prop]: [string, any]) => {
    if (prop.type === "object") {
      defaults[key] = generateDefaults(prop.properties || {});
    } else if (prop.type === "array") {
      if (prop.default !== undefined) {
        defaults[key] = prop.default;
      } else if (prop.items?.type === "array") {
        // Array of arrays: initialize as empty array or with nested defaults if specified
        defaults[key] = [];
      } else {
        defaults[key] = [];
      }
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
  updateViewportLayout: (id: string, gridRows: number, gridCols: number) => void;
  exportWorkspace: (id: string) => string | null;
  importWorkspace: (jsonData: string) => void;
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
        const workspaceWithMetadata = {
          ...schema,
          metadata: {
            ...schema.metadata,
            viewportLayout: schema.metadata?.viewportLayout || { gridRows: 1, gridCols: 1 }
          }
        };
        const newWorkspaces = [workspaceWithMetadata, ...state.workspaces];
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

      updateConfig: (id, data) => set((state) => {
        // Update liveConfigs as before
        const newLiveConfigs = { ...state.liveConfigs, [id]: data };
        // Also update levels in the workspace schema if present
        const cleanLevels = (levels: any) =>
          Array.isArray(levels)
            ? levels
                .map((arr) =>
                  Array.isArray(arr)
                    ? arr.filter((v) => v !== undefined && v !== null && v !== "")
                    : arr
                )
                .filter((arr) => Array.isArray(arr) ? arr.length > 0 : !!arr)
            : levels;

        const newWorkspaces = state.workspaces.map((ws) => {
          if (ws.id !== id) return ws;
          if (
            ws.properties &&
            ws.properties.reshape &&
            ws.properties.reshape.properties &&
            ws.properties.reshape.properties.levels
          ) {
            const cleanedLevels = cleanLevels(data?.reshape?.levels) || ws.properties.reshape.properties.levels.default;
            return {
              ...ws,
              properties: {
                ...ws.properties,
                reshape: {
                  ...ws.properties.reshape,
                  properties: {
                    ...ws.properties.reshape.properties,
                    levels: {
                      ...ws.properties.reshape.properties.levels,
                      default: cleanedLevels,
                      value: cleanedLevels // Add or update the actual value as well
                    }
                  }
                }
              }
            };
          }
          return ws;
        });
        return {
          workspaces: newWorkspaces,
          liveConfigs: newLiveConfigs
        };
      }),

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

      clearAllWorkspaces: () => set(() => {
        return {
          workspaces: [],
          liveConfigs: {}
        };
      }),

      resetToDefaults: () => set(() => {
        return {
          workspaces: DEFAULT_SCHEMAS.map(schema => ({
            ...schema,
            metadata: {
              ...schema.metadata,
              viewportLayout: { gridRows: 1, gridCols: 1 }
            }
          })),
          liveConfigs: DEFAULT_SCHEMAS.reduce((acc, ws) => {
            acc[ws.id] = generateDefaults(ws.properties);
            return acc;
          }, {} as Record<string, any>)
        };
      }),

      updateViewportLayout: (id, gridRows, gridCols) => set((state) => ({
        workspaces: state.workspaces.map((ws) =>
          ws.id === id
            ? {
                ...ws,
                metadata: {
                  ...ws.metadata,
                  viewportLayout: { gridRows, gridCols }
                }
              }
            : ws
        )
      })),

      exportWorkspace: (id: string): string | null => {
        // Get the workspace from store
        const state: AppState = useStore.getState();
        const workspace = state.workspaces.find((ws: any) => ws.id === id);
        if (!workspace) return null;
        
        // Return workspace as JSON string with metadata included
        return JSON.stringify({
          ...workspace,
          exportedAt: new Date().toISOString(),
          metadata: {
            ...workspace.metadata,
            viewportLayout: workspace.metadata?.viewportLayout || { gridRows: 1, gridCols: 1 }
          }
        }, null, 2);
      },

      importWorkspace: (jsonData: string) => set((state) => {
        try {
          const importedWorkspace = JSON.parse(jsonData);
          
          // Find matching schema definition to get blueprint
          const schemaBlueprint = DEFAULT_SCHEMAS.find(ws => ws.id === importedWorkspace.id);
          
          // Merge imported workspace with schema blueprint, preserving both metadata and properties
          const mergedWorkspace = {
            ...schemaBlueprint,
            ...importedWorkspace,
            id: importedWorkspace.id,
            title: importedWorkspace.title || schemaBlueprint?.title || 'Imported Workspace',
            type: importedWorkspace.type || 'object',
            properties: {
              ...(schemaBlueprint?.properties || {}),
              ...(importedWorkspace.properties || {})
            },
            metadata: {
              ...schemaBlueprint?.metadata,
              ...importedWorkspace.metadata,
              viewportLayout: importedWorkspace.metadata?.viewportLayout || schemaBlueprint?.metadata?.viewportLayout || { gridRows: 1, gridCols: 1 }
            }
          };

          // Check if workspace already exists, update or add
          const existingIndex = state.workspaces.findIndex(ws => ws.id === mergedWorkspace.id);
          let newWorkspaces: any[];
          
          if (existingIndex >= 0) {
            newWorkspaces = state.workspaces.map((ws, idx) => 
              idx === existingIndex ? mergedWorkspace : ws
            );
          } else {
            newWorkspaces = [mergedWorkspace, ...state.workspaces];
          }

          // Update live configs
          const newLiveConfigs = {
            ...state.liveConfigs,
            [mergedWorkspace.id]: generateDefaults(mergedWorkspace.properties)
          };

          return {
            workspaces: newWorkspaces,
            liveConfigs: newLiveConfigs
          };
        } catch (error) {
          console.error('Failed to import workspace:', error);
          return state;
        }
      }),


    }),
    {
      name: 'ndmspc-workspaces-storage',
      partialize: (state) => ({ workspaces: state.workspaces, liveConfigs: state.liveConfigs }),
    }
  )
);

