import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import babel from "@rolldown/plugin-babel";
import dts from "vite-plugin-dts";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Library build config (default).
//
// Builds the publishable NDMSPC UI library from `src/lib`. The legacy app used
// as the demo page lives under `src/app_old` and is built by `vite.config.app.ts`
// instead (see `npm run dev`, `npm run build:app`, `npm run preview`).
export default defineConfig({
  // The library must not publish the demo's static assets.
  publicDir: false,
  plugins: [
    react(),
    babel({
      presets: [
        // React Compiler is enforced for library code: a component that cannot
        // be compiled fails the build instead of silently shipping uncompiled.
        // The demo/app config keeps the default lax behaviour for src/app_old.
        reactCompilerPreset({
          target: "19",
          panicThreshold: "all_errors",
        }),
      ],
    }),
    tailwindcss(),
    // The bundled type declarations are only needed for publishing; they are the
    // slowest part of the library build. Local iterations can skip them with
    // `SKIP_DTS=1 npm run build`.
    ...(process.env.SKIP_DTS
      ? []
      : [
          dts({
            tsconfigPath: "./tsconfig.app.json",
            include: ["src/lib"],
            insertTypesEntry: true,
            bundleTypes: true,
          }),
        ]),
  ],
  build: {
    chunkSizeWarningLimit: 1000,
    lib: {
      entry: resolve(__dirname, "src/lib/index.ts"),
      name: "NdmspcUI",
      formats: ["es"],
      fileName: (format) => `ndmspc-ui.${format}.js`,
      // Emitted alongside the JS as dist/ndmspc-ui.css and re-exported from
      // package.json as "@ndmspc/ndmspc-ui/styles.css".
      cssFileName: "ndmspc-ui",
    },
    rollupOptions: {
      // Keep runtime peers out of the bundle so consuming apps provide them.
      // `@base-ui/react`, `class-variance-authority`, `lucide-react` back the shadcn
      // primitives (src/lib/components/ui); `jsroot`, `marked` and `mermaid` back the
      // viewport's renderers. All are declared dependencies, so they resolve from the
      // consumer's install instead of being duplicated.
      external: (id) =>
        !!id &&
        (/^react($|\/)/.test(id) ||
          /^react-dom($|\/)/.test(id) ||
          /^three($|\/)/.test(id) ||
          /^jsroot($|\/)/.test(id) ||
          /^marked($|\/)/.test(id) ||
          /^mermaid($|\/)/.test(id) ||
          /^@react-three\//.test(id) ||
          /^@ndmspc\//.test(id) ||
          /^@base-ui\//.test(id) ||
          /^class-variance-authority($|\/)/.test(id) ||
          /^lucide-react($|\/)/.test(id)),
    },
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
      "@resvg/resvg-js": resolve(__dirname, "./src/app_old/lib/resvg-browser-stub.ts"),
    },
    dedupe: ["three"],
  },
});
