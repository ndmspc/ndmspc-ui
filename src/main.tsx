import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./app_old/lib/cryptoCompatibility"
import "./app_old/lib/webxrCompatibility"
import "./index.css"
import App from "./App.tsx"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
