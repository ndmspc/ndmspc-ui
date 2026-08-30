import { Canvas, useThree } from "@react-three/fiber";
import { View } from "@react-three/drei";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Scene, type SceneProps, xrStore } from "./Scene";
import { useCanvasStore } from "../../store/useCanvasStore";
import { isLegacyWebXRRuntime } from "../../lib/webxrCompatibility";

interface CanvasManagerProps {
  sceneProps: SceneProps;
}

function ImmersiveCanvasMode({ active }: { active: boolean }) {
  const { gl, scene } = useThree();

  useEffect(() => {
    const previousBackground = scene.background;
    gl.setClearColor(0x000000, 0);
    if (active) gl.setClearColor(0xdbe7f3, 1);

    return () => {
      scene.background = previousBackground;
      gl.setClearColor(0x000000, 0);
    };
  }, [active, gl, scene]);

  return null;
}

export default function CanvasManager({ sceneProps }: CanvasManagerProps) {
  const container = useCanvasStore((s) => s.container);
  const sceneInitialized = useCanvasStore((s) => s.sceneInitialized);
  const sceneVisible = useCanvasStore((s) => s.sceneVisible);
  const xrImmersiveMode = useCanvasStore((s) => s.xrImmersiveMode);
  const setXrImmersiveMode = useCanvasStore((s) => s.setXrImmersiveMode);
  const xrSession = useSyncExternalStore(
    xrStore.subscribe,
    () => xrStore.getState().session
  );
  const [parkingTarget, setParkingTarget] = useState<HTMLElement | null>(null);
  const [immersiveTarget, setImmersiveTarget] = useState<HTMLElement | null>(null);
  const isXRActive = Boolean(xrSession);
  const hasLegacyXRRuntime = isLegacyWebXRRuntime();
  const renderImmersiveScene = !hasLegacyXRRuntime && (xrImmersiveMode || isXRActive);
  const isFullscreenTracked = Boolean(container?.closest("#fullscreen-div"));
  const isDesktopSceneVisible = sceneVisible && Boolean(container);
  const activeTarget = renderImmersiveScene
    ? immersiveTarget
    : isDesktopSceneVisible
      ? container
      : parkingTarget;
  const viewVisible = renderImmersiveScene || isDesktopSceneVisible;
  // Drei reconnects its event layer when this ref object changes. Keeping Scene as
  // the same child of View preserves its React and Three runtime state.
  const trackRef = useMemo(
    () => ({ current: activeTarget }),
    [activeTarget],
  );
  const rootEventSource = useMemo(() => {
    if (typeof document === "undefined") return undefined;
    return document.getElementById("root") ?? undefined;
  }, []);

  useEffect(() => {
    if (!xrSession) return;
    const handleEnd = () => setXrImmersiveMode(false);
    xrSession.addEventListener("end", handleEnd);
    return () => xrSession.removeEventListener("end", handleEnd);
  }, [setXrImmersiveMode, xrSession]);

  useEffect(() => {
    if (!hasLegacyXRRuntime) return;
    setXrImmersiveMode(false);
    xrSession?.end().catch(() => {});
  }, [hasLegacyXRRuntime, setXrImmersiveMode, xrSession]);



  return (
    <>
      <Canvas
        frameloop="always"
        gl={{ antialias: true, alpha: true }}
        camera={{ position: [5, 2, 5], fov: 45 }}
        eventSource={rootEventSource}
        eventPrefix="client"
        onCreated={({ gl }) => { gl.setClearColor(0x000000, 0); }}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: renderImmersiveScene || (isDesktopSceneVisible && isFullscreenTracked) ? 10000 : 10,
          pointerEvents: "none",
          background: "transparent",
        }}
      >
        <ImmersiveCanvasMode active={renderImmersiveScene} />

        {sceneInitialized && parkingTarget && immersiveTarget && (
          <View
            track={trackRef as React.RefObject<HTMLElement>}
            visible={viewVisible}
          >
            <Scene {...sceneProps} />
          </View>
        )}

      </Canvas>
      <div
        ref={setParkingTarget}
        aria-hidden="true"
        style={{ position: "fixed", width: 1, height: 1, left: -1, top: -1, pointerEvents: "none" }}
      />
      <div
        ref={setImmersiveTarget}
        aria-hidden="true"
        style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: -1 }}
      />
      <div id="fullscreen-div"></div>
    </>
  );
}
