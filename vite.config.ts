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
        // Increase max parallel writes to reduce memory buildup
        experimentalMinChunkSize: 20000,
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


