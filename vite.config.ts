import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

const ReactCompilerConfig = {
  /* ... */
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react({
      babel: {
        plugins: [
          ["babel-plugin-react-compiler", ReactCompilerConfig],
        ],
      },
    }),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@resvg/resvg-js": path.resolve(__dirname, "./src/lib/resvg-browser-stub.ts"),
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


