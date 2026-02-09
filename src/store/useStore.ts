import { create } from 'zustand';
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
  updateConfig: (id: string, data: any) => void;
}

export const useStore = create<AppState>((set) => ({
  workspaces: DEFAULT_SCHEMAS,
  liveConfigs: DEFAULT_SCHEMAS.reduce((acc, ws) => {
    acc[ws.id] = generateDefaults(ws.properties);
    return acc;
  }, {} as Record<string, any>),

  addWorkspace: (schema) => set((state) => ({
    workspaces: [schema, ...state.workspaces],
    liveConfigs: { ...state.liveConfigs, [schema.id]: generateDefaults(schema.properties) }
  })),

  updateConfig: (id, data) => set((state) => ({
    liveConfigs: { ...state.liveConfigs, [id]: data }
  })),
}));

