import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// The compatibility shims (crypto.randomUUID, legacy WebXR) are installed by
// the library entry, which App imports.
// The library ships its own Tailwind subset (imported by src/lib/index.ts for
// published consumers). Load it *before* the app stylesheet so the app's CSS is
// injected last and wins on shared utilities — otherwise the library's bare
// utilities override the app's responsive variants (e.g. `.fixed` beating the
// sidebar's `md:relative`). Keep this import above "./index.css".
import "./lib/index.css";
import "./index.css";
import App from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
