import { create } from "zustand";

interface CanvasState {
    container: HTMLElement | null;
    sceneEnabled: boolean;
    xrImmersiveMode: boolean;

    setContainer: (el: HTMLElement | null) => void;
    setSceneEnabled: (v: boolean) => void;
    setXrImmersiveMode: (v: boolean) => void;
}

export const useCanvasStore = create<CanvasState>((set) => ({
    container: null,
    sceneEnabled: false,
    xrImmersiveMode: false,

    setContainer: (el) =>
        set((state) => (state.container === el ? state : { container: el })),
    setSceneEnabled: (v) => set({ sceneEnabled: v }),
    setXrImmersiveMode: (v) => set({ xrImmersiveMode: v }),
}));
