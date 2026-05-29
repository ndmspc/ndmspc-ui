import { Canvas, useThree } from "@react-three/fiber";
import { View } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
  const sceneEnabled = useCanvasStore((s) => s.sceneEnabled);
  const xrImmersiveMode = useCanvasStore((s) => s.xrImmersiveMode);
  const setXrImmersiveMode = useCanvasStore((s) => s.setXrImmersiveMode);
  const xrSession = useSyncExternalStore(
    xrStore.subscribe,
    () => xrStore.getState().session
  );
  const trackRef = useRef<HTMLElement | null>(null);
  const [sceneMountId, setSceneMountId] = useState(0);
  const isXRActive = Boolean(xrSession);
  const hasLegacyXRRuntime = isLegacyWebXRRuntime();
  const renderImmersiveScene = !hasLegacyXRRuntime && (xrImmersiveMode || isXRActive);
  const isFullscreenTracked = Boolean(container?.closest("#fullscreen-div"));
  const rootEventSource = useMemo(() => {
    if (typeof document === "undefined") return undefined;
    return document.getElementById("root") ?? undefined;
  }, []);

  useEffect(() => {
    trackRef.current = container;
  }, [container]);

  useEffect(() => {
    if (!xrSession) return;
    const handleEnd = () => setXrImmersiveMode(false);
    xrSession.addEventListener("end", handleEnd);
    return () => xrSession.removeEventListener("end", handleEnd);
  }, [setXrImmersiveMode, xrSession]);

  useEffect(() => {
    setSceneMountId((id) => id + 1);
  }, [renderImmersiveScene, isXRActive]);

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
          zIndex: renderImmersiveScene || (sceneEnabled && isFullscreenTracked) ? 10000 : 10,
          pointerEvents: "none",
          background: "transparent",
        }}
      >
        <ImmersiveCanvasMode active={renderImmersiveScene} />

        {sceneEnabled && renderImmersiveScene && (
          <Scene key={`immersive-${sceneMountId}`} {...sceneProps} />
        )}

        {container && sceneEnabled && !renderImmersiveScene && (
          <View track={trackRef as React.RefObject<HTMLElement>}>
            <Scene key={`tracked-${sceneMountId}`} {...sceneProps} />
          </View>
        )}

      </Canvas>
      <div id="fullscreen-div"></div>
    </>
  );
}
