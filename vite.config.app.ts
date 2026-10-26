import path from "path";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import babel from "@rolldown/plugin-babel";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Demo/application build config.
//
// Everything under `src/app_old` is the legacy NDMSPC app kept as the demo page.
// `vite.config.ts` (default) builds the publishable library instead — this file
// is used by `npm run dev`, `npm run build:app` and `npm run preview`.

// Expose the UI build version to the client as import.meta.env.VITE_APP_VERSION. A release/image
// build stamps it through the environment; a local build falls back to `git describe` (tag and
// commit), then to the package version.
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")) as {
  version?: string;
};

function gitVersion(): string {
  try {
    return execFileSync("git", ["describe", "--tags", "--always"], {
      cwd: import.meta.dirname,
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const appVersion =
  process.env.VITE_APP_VERSION?.trim() ||
  gitVersion() ||
  process.env.CI_COMMIT_SHORT_SHA ||
  process.env.GITHUB_SHA?.slice(0, 7) ||
  pkg.version ||
  "0.0.0";

// https://vite.dev/config/
export default defineConfig({
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(appVersion),
  },
  plugins: [
    react(),
    babel({
      presets: [reactCompilerPreset()],
    }),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "@resvg/resvg-js": path.resolve(
        import.meta.dirname,
        "./src/app_old/lib/resvg-browser-stub.ts",
      ),
    },
    // Three is also a peer of the library; one instance in dev avoids duplicate
    // state (WebGL contexts) and double prebundling.
    dedupe: ["three"],
  },
  server: {
    port: 5173,
    // Pre-transform the entry graph at server start, so the first request does
    // not wait on the cold transform of the app and the library barrel.
    warmup: {
      clientFiles: ["./src/main.tsx", "./src/App.tsx", "./src/lib/index.ts"],
    },
    proxy: {
      "/realms": {
        target: "http://localhost:4000",
        changeOrigin: true,
        secure: false,
        ws: true,
      },
      "/resources": {
        target: "http://localhost:4000",
        changeOrigin: true,
        secure: false,
      },
    },
  },
  build: {
    // The app is emitted into the shared `dist` next to the library build
    // (`vite.config.ts`). The ndmspc ui CMake runs `npm run build` (library)
    // and then `npm run build:app` (this config) into the same dist, which the
    // image installs as the server's static root — so dist must contain the
    // app's `index.html` + `assets/`. The library files alone have no page and
    // the server answers `/` with 404. Do not empty the dir here or the library
    // output (ndmspc-ui.es.js/.css, index.d.ts) from the first build is wiped.
    outDir: "dist",
    emptyOutDir: false,
    // The 3D stack and `@ndmspc/ndmvr`'s bundled dist are inherently large and load lazily with the
    // pads/legacy app (they are single pre-bundled modules, so no chunking can split them further);
    // a multi-MB lazy chunk is expected here, not a regression to chase, so the noise floor is set
    // above what this app legitimately emits.
    chunkSizeWarningLimit: 13000,
    // Use esbuild for lightweight minification
    minify: "esbuild",
    // Disable source maps in production to save memory
    sourcemap: false,
    rollupOptions: {
      // Warnings the bundler raises about **dependencies**, silenced here with the reason recorded:
      // jsroot ships a direct `eval` inside its bundled lottie (a path this app does not use), and it is
      // statically imported by `@ndmspc/ndmvr`/`ndmvr-core`, so the dynamic import in `JsrootRenderer`
      // cannot split it. Both would warn on every build for code we do not own; `pluginTimings` is only a
      // report. Turning a check off is not the same as fixing it — `checks` says which noise we accept.
      checks: {
        eval: false,
        ineffectiveDynamicImport: false,
        pluginTimings: false,
      },
      output: {
        // No vendor groups: with `manualChunks`/`codeSplitting` groups, the CJS
        // interop shims (react 19 ships CJS) land in the 3D vendor chunks and
        // the entry chunk must statically import them all at startup — 6 MB+
        // fetched before the app runs. Automatic splitting keeps the shims in
        // small shared chunks, so the 3D stack (three.js, react-three-fiber,
        // uikit) and `@ndmspc/ndmvr` stay out of the startup graph entirely;
        // they load with the pads and the legacy app, which are the only views
        // that use them.
      },
    },
  },
  optimizeDeps: {
    exclude: ["@resvg/resvg-js"],
    // Pre-bundle what the shell and the first views need at dev-server start, so
    // a cold start does not wait on discovery, and opening the pads/legacy app
    // does not trigger the optimize + full-reload round-trip. The renderers'
    // own dynamic imports (mermaid, marked, katex) are left to on-demand
    // discovery to keep the cold start quick.
    include: [
      "react",
      "react-dom",
      "three",
      "zustand",
      "axios",
      "@ndmspc/ndmvr",
      "keycloak-js",
      "framer-motion",
      "react-hook-form",
      "lucide-react",
      "@react-three/fiber",
      "@react-three/drei",
      "@react-three/uikit",
    ],
  },
  ssr: {
    // Skip node modules that cause OOM
    noExternal: [],
  },
});
