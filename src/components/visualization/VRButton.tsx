import { xrStore } from "./Scene";
import { Button } from "../ui/button";
import { Glasses } from "lucide-react";
import { useSyncExternalStore, useCallback, useState } from "react";
import { flushSync } from "react-dom";
import { useCanvasStore } from "../../store/useCanvasStore";
import { isLegacyWebXRRuntime } from "../../lib/webxrCompatibility";

function isSecureWebXRContext() {
  return (
    window.isSecureContext ||
    ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname)
  );
}

export function VRButton({ className }: { className?: string }) {
  const [isPending, setIsPending] = useState(false);
  const setXrImmersiveMode = useCanvasStore((s) => s.setXrImmersiveMode);

  const session = useSyncExternalStore(
    xrStore.subscribe,
    () => xrStore.getState().session
  );

  const isActive = !!session;

  const handleClick = useCallback(async () => {
    if (isPending) return;
    setIsPending(true);

    try {
      if (isActive) {
        await session?.end();
        setXrImmersiveMode(false);
      } else {
        if (isLegacyWebXRRuntime()) {
          throw new Error(
            "Legacy webxr-polyfill is active. Disable the WebXR polyfill/emulator extension and use the headset browser's native WebXR.",
          );
        }

        if (!isSecureWebXRContext()) {
          throw new Error(
            "WebXR requires HTTPS or device-local localhost. Open this app through HTTPS in the headset.",
          );
        }

        flushSync(() => setXrImmersiveMode(true));
        try {
          await xrStore.enterVR();
        } catch (error) {
          setXrImmersiveMode(false);
          throw error;
        }
      }
    } catch (e) {
      console.error("[VRButton] VR toggle error:", e);
      if (e instanceof Error) {
        window.alert(e.message);
      }
    } finally {
      setTimeout(() => setIsPending(false), 500);
    }
  }, [isActive, isPending, session, setXrImmersiveMode]);

  return (
    <Button
      type="button"
      variant={isActive ? "destructive" : "outline"}
      size="sm"
      onClick={handleClick}
      disabled={isPending}
      className={className}
    >
      <Glasses className="h-4 w-4 mr-1" />
      {isPending ? "…" : isActive ? "Exit VR" : "VR"}
    </Button>
  );
}
