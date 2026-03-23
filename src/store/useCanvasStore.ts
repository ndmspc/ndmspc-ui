import { create } from "zustand";

interface CanvasState {
    container: HTMLElement | null;
    sceneEnabled: boolean;

    setContainer: (el: HTMLElement | null) => void;
    setSceneEnabled: (v: boolean) => void;
}

export const useCanvasStore = create<CanvasState>((set) => ({
    container: null,
    sceneEnabled: false,

    setContainer: (el) =>
        set((state) => (state.container === el ? state : { container: el })),
    setSceneEnabled: (v) => set({ sceneEnabled: v }),
}));