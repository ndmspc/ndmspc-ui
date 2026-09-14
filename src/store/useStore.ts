import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_SCHEMAS } from '../data/schemas';
import { generateDefaults, isDeepEqual } from '../lib/schemaDefaults';
import type { WorkspaceFormConfig } from '../types/forms';

export { generateDefaults };

const getSelectedForm = (workspace: any) => {
  const formConfig = workspace?.form as WorkspaceFormConfig | undefined;

  return formConfig?.availableForms.find(
    (form) => form.q_type === formConfig.selectedFormId
  );
};

interface AppState {
  workspaces: any[];
  liveConfigs: Record<string, any>;
  addWorkspace: (schema: any) => void;
  deleteWorkspace: (id: string) => void;
  updateConfig: (id: string, data: any) => void;
  updateFormConfig: (id: string, form: any) => void;
  updateWorkspaceTitle: (id: string, title: string) => void;
  updateWorkspace: (id: string, workspace: any) => void;
  clearAllWorkspaces: () => void;
  resetToDefaults: () => void;
  updateViewportLayout: (id: string, gridRows: number, gridCols: number) => void;
  updateViewportPadTab: (id: string, padId: string, tabId: string) => void;
  exportWorkspace: (id: string) => string | null;
  importWorkspace: (jsonData: string) => void;
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      workspaces: DEFAULT_SCHEMAS,
      liveConfigs: DEFAULT_SCHEMAS.reduce((acc, ws) => {
        acc[ws.id] = generateDefaults(ws.inspector?.properties);
        return acc;
      }, {} as Record<string, any>),

      addWorkspace: (schema) => set((state) => {
        const workspaceWithMetadata = {
          ...schema,
          metadata: {
            ...schema.metadata,
            viewport: {
              layout: schema.metadata?.viewport?.layout || { gridRows: 1, gridCols: 1 },
              padTabs: schema.metadata?.viewport?.padTabs || {}
            }
          }
        };
        const newWorkspaces = [workspaceWithMetadata, ...state.workspaces];
        const newLiveConfigs = { ...state.liveConfigs, [schema.id]: generateDefaults(schema.inspector?.properties) };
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
        // Helper: clean nested arrays like 'levels'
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

        // Merge applied form data into the workspace inspector properties by updating
        // the `default` values (do not add runtime `value` keys).
        const newWorkspaces = state.workspaces.map((ws) => {
          if (ws.id !== id) return ws;
          const props = ws.inspector?.properties || {};
          // Shallow clone properties to avoid mutating state
          const mergedProps: any = { ...props };

          Object.entries(data || {}).forEach(([topKey, topVal]: [string, any]) => {
            const prop = mergedProps[topKey];
            if (!prop) return; // nothing to merge into

            // If the property is an object with nested properties, merge into those
            if (prop.type === 'object' && typeof topVal === 'object' && topVal !== null) {
              const subProps = prop.properties || {};
              const mergedSubProps: any = { ...subProps };
              Object.entries(topVal).forEach(([subKey, subVal]: [string, any]) => {
                if (!mergedSubProps[subKey]) return;
                // General cleaning for nested-array properties (e.g. array of arrays)
                const targetPropSchema = mergedSubProps[subKey];
                if (targetPropSchema?.type === 'array' && targetPropSchema.items?.type === 'array') {
                  mergedSubProps[subKey] = { ...targetPropSchema, default: cleanLevels(subVal) };
                } else {
                  mergedSubProps[subKey] = { ...targetPropSchema, default: subVal };
                }
              });
              mergedProps[topKey] = { ...prop, properties: mergedSubProps };
            } else {
              // Primitive or array at top-level: set default directly
              mergedProps[topKey] = { ...prop, default: topVal };
            }
          });

          return {
            ...ws,
            inspector: {
              ...ws.inspector,
              properties: mergedProps
            }
          };
        });

        // The inspector renders the inspector values (liveConfigs) while the
        // registry renders the schema, so derive the former from the latter the
        // schema just became the source of truth. Anything the form submitted has
        // already been merged into the schema above, so nothing is lost.
        const updatedWorkspace = newWorkspaces.find((ws) => ws.id === id);
        const previousLive = state.liveConfigs[id];
        const nextLive = {
          ...generateDefaults(updatedWorkspace?.inspector?.properties),
          ...(previousLive?.form ? { form: previousLive.form } : {}),
        };

        return {
          workspaces: newWorkspaces,
          liveConfigs: {
            ...state.liveConfigs,
            [id]: previousLive && isDeepEqual(previousLive, nextLive) ? previousLive : nextLive,
          }
        };
      }),

      updateFormConfig: (id, form) => set((state) => ({
        liveConfigs: {
          ...state.liveConfigs,
          [id]: {
            ...(state.liveConfigs[id] || {}),
            form,
          },
        },
      })),

      updateWorkspaceTitle: (id, title) => set((state) => ({
        workspaces: state.workspaces.map((ws) =>
          ws.id === id ? { ...ws, title } : ws
        ),
      })),

      updateWorkspace: (id, workspace) => set((state) => {
        const previousWorkspace = state.workspaces.find((ws) => ws.id === id);
        const selectedForm = getSelectedForm(workspace);
        const formConfigChanged =
          previousWorkspace?.form?.selectedFormId !== workspace.form?.selectedFormId ||
          previousWorkspace?.form?.location !== workspace.form?.location;
        const existingForm = state.liveConfigs[id]?.form;
        const schemaDefaults = generateDefaults(workspace.inspector?.properties);
        const nextFormConfig = selectedForm?.properties
          ? {
              form: formConfigChanged || !existingForm
                ? generateDefaults(selectedForm.properties)
                : existingForm,
            }
          : {};
        // Take the incoming (server) defaults verbatim: the schema is the single
        // source of truth, so the inspector can never disagree with the registry
        // and a stale value can never shadow a server default. Value identity is
        // preserved when nothing changed, to avoid spurious form resets.
        const previousLive = state.liveConfigs[id];
        const nextLive = { ...schemaDefaults, ...nextFormConfig };

        return {
          workspaces: state.workspaces.map((ws) =>
            ws.id === id ? workspace : ws
          ),
          liveConfigs: {
            ...state.liveConfigs,
            [id]: previousLive && isDeepEqual(previousLive, nextLive) ? previousLive : nextLive,
          }
        };
      }),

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
              viewport: {
                layout: { gridRows: 1, gridCols: 1 },
                padTabs: {}
              }
            }
          })),
          liveConfigs: DEFAULT_SCHEMAS.reduce((acc, ws) => {
            acc[ws.id] = generateDefaults(ws.inspector?.properties);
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
                  viewport: {
                    layout: { gridRows, gridCols },
                    padTabs: ws.metadata?.viewport?.padTabs || {}
                  }
                }
              }
            : ws
        )
      })),

      updateViewportPadTab: (id, padId, tabId) => set((state) => ({
        workspaces: state.workspaces.map((ws) => {
          if (ws.id !== id) return ws;
          // Update padTabs only
          const updatedPadTabs = {
            ...(ws.metadata?.viewport?.padTabs || {}),
            [padId]: tabId
          };
          return {
            ...ws,
            metadata: {
              ...ws.metadata,
              viewport: {
                layout: ws.metadata?.viewport?.layout || { gridRows: 1, gridCols: 1 },
                padTabs: updatedPadTabs
              }
            }
          };
        })
      })),

      exportWorkspace: (id: string): string | null => {
        // Get the workspace from store
        const state: AppState = useStore.getState();
        const workspace = state.workspaces.find((ws: any) => ws.id === id);
        if (!workspace) return null;

        // Remove legacy viewportLayout from metadata
        const { viewportLayout, ...cleanedMetadata } = workspace.metadata || {};

        return JSON.stringify({
          ...workspace,
          exportedAt: new Date().toISOString(),
          metadata: cleanedMetadata
        }, null, 2);
      },

      importWorkspace: (jsonData: string) => set((state) => {
        try {
          const importedWorkspace = JSON.parse(jsonData);

          // Remove legacy viewportLayout from imported metadata
          const { viewportLayout, ...cleanedMetadata } = importedWorkspace.metadata || {};
          const importedInspectorProperties = importedWorkspace.inspector?.properties || importedWorkspace.properties || {};

          // Merge imported workspace with schema blueprint, preserving both metadata and properties
          // Ensure padTabs from imported JSON are preserved
          const mergedWorkspace = {
            ...importedWorkspace,
            id: importedWorkspace.id,
            title: importedWorkspace.title || 'Imported Workspace',
            type: importedWorkspace.type || 'object',
            inspector: {
              ...(importedWorkspace.inspector || {}),
              properties: { ...importedInspectorProperties }
            },
            metadata: {
              ...cleanedMetadata,
              viewport: {
                layout: cleanedMetadata?.viewport?.layout || { gridRows: 1, gridCols: 1 },
                padTabs: importedWorkspace.metadata?.viewport?.padTabs || {}
              }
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
          const selectedForm = getSelectedForm(importedWorkspace);
          const formDefaults = selectedForm?.properties
            ? { form: generateDefaults(selectedForm.properties) }
            : {};
          const newLiveConfigs = {
            ...state.liveConfigs,
            [mergedWorkspace.id]: {
              ...generateDefaults(mergedWorkspace.inspector?.properties),
              ...formDefaults
            }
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
