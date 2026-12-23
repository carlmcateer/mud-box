import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// BASE_PATH is set by the GitHub Pages workflow (e.g. /mud-box/). Locally it is "/".
// Shown in the About text: the date this build was made.
const BUILD_DATE = new Date().toISOString().slice(0, 10)

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  define: { __BUILD_DATE__: JSON.stringify(BUILD_DATE) },
  plugins: [react(), tailwindcss()],
  // manifold-3d ships its own wasm loader; keep Vite's dep optimiser off it so the .wasm is found.
  optimizeDeps: { exclude: ['manifold-3d'] },
  worker: { format: 'es' },
  test: { environment: 'node' },
} as any)
