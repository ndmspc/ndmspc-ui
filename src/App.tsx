import { useSyncExternalStore, useEffect } from "react";
import NdmspcNgntApp from "./components/pages/NdmspcNgntApp";
import AnalyticsConsent from "./components/analytics/AnalyticsConsent";
import { xrStore } from "./components/visualization/Scene.tsx"; // путь к твоему xrStore

export default function App() {
  const xrSession = useSyncExternalStore(
    xrStore.subscribe,
    () => xrStore.getState().session
  );

  useEffect(() => {
    document.body.classList.toggle("xr-active", !!xrSession);
    return () => document.body.classList.remove("xr-active");
  }, [xrSession]);

  return (
    <>
      {!xrSession && <AnalyticsConsent />}
      <NdmspcNgntApp/>
    </>
  );
}
