import { useEffect, useRef, useState } from "react";
import { NdmvrEnv } from "@ndmspc/ndmvr";
import { AnalyticsConsent } from "./lib";
import NdmspcAppSwitch from "./app/NdmspcAppSwitch";

export default function App() {
  const scene = useRef<HTMLDivElement>(null);
  const [sceneVisible, setSceneVisible] = useState(false);

  useEffect(() => {
    const element = scene.current!;
    let target: HTMLElement | null = null;
    const resize = () => {
      const bounds = target?.getBoundingClientRect();
      const visible = Boolean(bounds?.width && bounds.height && target?.isConnected);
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
    const observer = new ResizeObserver(resize);
    const show = (event: Event) => {
      observer.disconnect();
      target = (event as CustomEvent<HTMLElement | null>).detail;
      if (target) observer.observe(target);
      window.dispatchEvent(new Event(target ? "focus" : "blur"));
      resize();
    };
    window.addEventListener("ndmspc:scene-target", show);
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", resize, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("ndmspc:scene-target", show);
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", resize, true);
    };
  }, []);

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
        <NdmvrEnv menuDefaultOpen={false} />
      </div>
    </>
  );
}
