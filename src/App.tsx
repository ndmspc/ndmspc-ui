import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { AnalyticsConsent } from "./lib";
import { beginSceneWait, endSceneWait } from "./app/sceneWait";
import NdmspcAppSwitch from "./app/NdmspcAppSwitch";

// The 3D scene env drags the whole three.js/VR stack with it, so its code is split
// out and only fetched when a pad first asks for the 3D surface. It stays mounted
// from then on — a hidden WebGL scene is cheaper to keep than to rebuild.
const NdmvrEnv = lazy(() =>
  import("@ndmspc/ndmvr")
    .then((module) => ({ default: module.NdmvrEnv }))
    // A chunk that cannot be fetched ends the wait too: React unmounts on the rejection, and a wait
    // nothing can end would outlive the failure.
    .catch((error: unknown) => {
      endSceneWait();
      throw error;
    }),
);

export default function App() {
  const scene = useRef<HTMLDivElement>(null);
  const [sceneVisible, setSceneVisible] = useState(false);
  // Set on the first pad that asks for the 3D surface; the env is then kept mounted.
  const [envRequested, setEnvRequested] = useState(false);
  // Mirrored from state so the `resize` closure (captured once, at mount) reads it.
  const envReady = useRef(false);
  const reflow = useRef<() => void>(() => {});

  useEffect(() => {
    const element = scene.current!;
    let target: HTMLElement | null = null;
    const resize = () => {
      const bounds = target?.getBoundingClientRect();
      const visible =
        Boolean(bounds?.width && bounds.height && target?.isConnected) && envReady.current;
      element.style.visibility = visible ? "visible" : "hidden";
      element.inert = !visible;
      setSceneVisible(visible);
      if (visible && bounds) {
        Object.assign(element.style, {
          left: `${bounds.left}px`,
          top: `${bounds.top}px`,
          width: `${bounds.width}px`,
          height: `${bounds.height}px`,
        });
      }
    };
    reflow.current = resize;
    const observer = new ResizeObserver(resize);
    const show = (event: Event) => {
      observer.disconnect();
      target = (event as CustomEvent<HTMLElement | null>).detail;
      if (target) {
        setEnvRequested(true);
        observer.observe(target);
        // First time only: the env is kept mounted once ready, so later toggles show no wait.
        if (!envReady.current) beginSceneWait();
      } else {
        // The pad stopped asking for 3D before the scene was up — nothing left to wait for.
        endSceneWait();
      }
      window.dispatchEvent(new Event(target ? "focus" : "blur"));
      resize();
    };
    window.addEventListener("ndmspc:scene-target", show);
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", resize, true);
    return () => {
      endSceneWait();
      observer.disconnect();
      window.removeEventListener("ndmspc:scene-target", show);
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", resize, true);
    };
  }, []);

  // The surface only turns visible once the 3D env has actually loaded, so a pad
  // that switched 3D on never shows a blank, click-swallowing overlay while the
  // chunk is still on its way.
  const markEnvReady = () => {
    if (envReady.current) return;
    envReady.current = true;
    // Reveal the surface first, then let the wait dialog go a frame later: the scene must be on
    // screen before the thing covering it disappears.
    requestAnimationFrame(() => {
      reflow.current();
      endSceneWait();
    });
  };

  return (
    <>
      <AnalyticsConsent />
      <NdmspcAppSwitch hideNavigation={sceneVisible} />
      {/* One local scene for the application. Switching Pads only moves and shows this surface. */}
      <div
        ref={scene}
        inert
        style={{
          position: "fixed",
          inset: "0 auto auto 0",
          width: "100%",
          height: "100%",
          visibility: "hidden",
          zIndex: 10,
        }}
      >
        {envRequested ? (
          <Suspense fallback={null}>
            <SceneEnv onReady={markEnvReady} />
          </Suspense>
        ) : null}
      </div>
    </>
  );
}

/** The lazy 3D env plus the mount signal that makes the surface visible. */
function SceneEnv({ onReady }: { onReady: () => void }) {
  useEffect(onReady, [onReady]);
  return <NdmvrEnv menuDefaultOpen={false} />;
}
