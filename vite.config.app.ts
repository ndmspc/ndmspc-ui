import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite"
import babel from "@rolldown/plugin-babel";
import { readFileSync } from "node:fs";

// Demo/application build config.
//
// Everything under `src/app_old` is the legacy NDMSPC app kept as the demo page.
// `vite.config.ts` (default) builds the publishable library instead — this file
// is used by `npm run dev`, `npm run build:app` and `npm run preview`.

// Expose the UI package version to the client as import.meta.env.VITE_APP_VERSION.
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")) as {
  version?: string;
};
const appVersion = pkg.version ?? "0.0.0";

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
      "@resvg/resvg-js": path.resolve(import.meta.dirname, "./src/app_old/lib/resvg-browser-stub.ts"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/realms': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        secure: false,
        ws: true
      },
      '/resources': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        secure: false,
      }
    }
  },
  build: {
    // Suppress chunk size warnings
    chunkSizeWarningLimit: 1000,
    // Use esbuild for lightweight minification
    minify: 'esbuild',
    // Disable source maps in production to save memory
    sourcemap: false,
    // Reduce peak memory during bundling
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react')) {
            return 'react-vendor';
          }
          if (id.includes('node_modules/three')) {
            return 'three-vendor';
          }
          if (id.includes('node_modules/@react-three')) {
            return 'react-three-vendor';
          }
        },
      },
    },
  },
  optimizeDeps: {
    exclude: [
      '@resvg/resvg-js',
    ],
    // Pre-bundle large dependencies to reduce memory usage during build
    include: [
      'react',
      'react-dom',
      'three',
      'zustand',
      'axios',
      '@ndmspc/ndmvr',
    ],
  },
  ssr: {
    // Skip node modules that cause OOM
    noExternal: [],
  },
})
