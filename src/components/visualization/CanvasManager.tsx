import { Canvas } from "@react-three/fiber";
import { View } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import { Scene, type SceneProps } from "./Scene";
import { useCanvasStore } from "../../store/useCanvasStore";

interface CanvasManagerProps {
    sceneProps: SceneProps;
}

export default function CanvasManager({ sceneProps }: CanvasManagerProps) {
    const container = useCanvasStore((s) => s.container);
    const sceneEnabled = useCanvasStore((s) => s.sceneEnabled);
    const trackRef = useRef<HTMLElement | null>(null);
    const isFullscreenTracked = Boolean(container?.closest("#fullscreen-div"));
    const rootEventSource = useMemo(() => {
        if (typeof document === "undefined") return undefined;
        return document.getElementById("root") ?? undefined;
    }, []);

    useEffect(() => {
        trackRef.current = container;
    }, [container]);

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
                zIndex: sceneEnabled && isFullscreenTracked ? 10000 : 10,
                pointerEvents: "none",
            }}
        >
            {container && sceneEnabled && (
                <View track={trackRef as React.RefObject<HTMLElement>}>
                    <Scene {...sceneProps} />
                </View>
            )}

        </Canvas>
        <div id="fullscreen-div"></div>
        </>
    );
}