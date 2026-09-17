import { create } from "zustand";

interface CanvasState {
  container: HTMLElement | null;
  targets: Map<string, HTMLElement>;
  sceneInitialized: boolean;
  sceneVisible: boolean;
  sceneInputActive: boolean;
  activeTargetId: string | null;
  xrImmersiveMode: boolean;

  registerSceneTarget: (id: string, element: HTMLElement) => void;
  unregisterSceneTarget: (id: string, element: HTMLElement) => void;
  activateSceneTarget: (id: string) => void;
  hideSceneTarget: (id: string) => void;
  setSceneInputActive: (active: boolean) => void;
  setXrImmersiveMode: (v: boolean) => void;
}

export const useCanvasStore = create<CanvasState>((set) => ({
  container: null,
  targets: new Map(),
  sceneInitialized: false,
  sceneVisible: false,
  sceneInputActive: false,
  activeTargetId: null,
  xrImmersiveMode: false,

  registerSceneTarget: (id, element) =>
    set((state) => {
      const targets = new Map(state.targets);
      targets.set(id, element);

      if (state.activeTargetId !== id) {
        return { targets };
      }

      return {
        targets,
        container: element,
        sceneInitialized: true,
        sceneVisible: true,
      };
    }),
  unregisterSceneTarget: (id, element) =>
    set((state) => {
      const targets = new Map(state.targets);
      if (targets.get(id) !== element) return {};

      targets.delete(id);
      if (state.activeTargetId !== id) {
        return { targets };
      }

      return {
        targets,
        container: null,
        sceneVisible: false,
        sceneInputActive: false,
      };
    }),
  activateSceneTarget: (id) =>
    set((state) => {
      const targets = state.targets;
      return {
        activeTargetId: id,
        container: targets?.get(id) ?? null,
        sceneInitialized: true,
        sceneVisible: true,
        sceneInputActive: state.activeTargetId === id ? state.sceneInputActive : false,
      };
    }),
  hideSceneTarget: (id) =>
    set((state) =>
      state.activeTargetId === id
        ? { sceneVisible: false, sceneInputActive: false }
        : {},
    ),
  setSceneInputActive: (active) => set({ sceneInputActive: active }),
  setXrImmersiveMode: (v) => set({ xrImmersiveMode: v }),
}));
