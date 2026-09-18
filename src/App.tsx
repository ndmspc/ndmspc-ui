import { AnalyticsConsent } from "./lib";
import NdmspcAppSwitch from "./app/NdmspcAppSwitch";

export default function App() {
  return (
    <>
      <AnalyticsConsent />
      <NdmspcAppSwitch />
    </>
  );
}
