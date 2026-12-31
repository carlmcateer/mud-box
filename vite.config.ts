import { mkdirSync, writeFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

/** Dev only: clips.html posts each rendered help clip here, and it is saved to public/help/clips/. */
function saveHelpClips(): Plugin {
  return {
    name: 'save-help-clips',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__clips/', (req, res) => {
        const name = decodeURIComponent((req.url ?? '').replace(/^\//, ''))
        if (req.method !== 'POST' || !/^[\w.-]+\.(mp4|jpg)$/.test(name)) {
          res.statusCode = 400
          return res.end()
        }
        const chunks: Buffer[] = []
        req.on('data', (c: Buffer) => chunks.push(c))
        req.on('end', () => {
          mkdirSync('public/help/clips', { recursive: true })
          writeFileSync(`public/help/clips/${name}`, Buffer.concat(chunks))
          res.end('ok')
        })
      })
    },
  }
}

// Shown in the About box: the date this build was made.
const BUILD_DATE = new Date().toISOString().slice(0, 10)

// The preview of the next version, published at <base>/preview/: its own saved design, a badge, and kept out of search.
const PREVIEW = (process.env.BASE_PATH ?? '').endsWith('/preview/')
function previewHtml(): Plugin {
  return {
    name: 'preview-html',
    transformIndexHtml: (html) => (PREVIEW ? html.replace('<head>', '<head>\n    <meta name="robots" content="noindex" />').replace('mud-box-v1', 'mud-box-preview-v1') : html),
  }
}

export default defineConfig({
  // BASE_PATH is set by the GitHub Pages workflow (e.g. /mud-box/). Locally it is "/".
  base: process.env.BASE_PATH ?? '/',
  define: { __BUILD_DATE__: JSON.stringify(BUILD_DATE), __PREVIEW__: JSON.stringify(PREVIEW) },
  plugins: [
    saveHelpClips(),
    previewHtml(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Mud Box: slip-casting moulds',
        short_name: 'Mud Box',
        description: 'Turn a pot into a plaster mould, with a box you can 3D print.',
        theme_color: '#023047',
        background_color: '#0e0e10',
        display: 'standalone',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,wasm}'],
        // The docs site and the preview are on the same origin: keep the app's service worker off them, and off the help clips.
        globIgnores: ['docs/**', 'help/**', 'preview/**', '**/occt-import-js*'],
        // The STEP reader is 7.6 MB and few need it, so it is kept once it has been used.
        runtimeCaching: [{ urlPattern: /\/assets\/occt-import-js[^/]*$/, handler: 'CacheFirst', options: { cacheName: 'step-reader', expiration: { maxEntries: 4 } } }],
        // A path inside this build's own base, so that the preview's worker still serves the preview.
        navigateFallbackDenylist: [/\/docs(\/|$)/, ...(PREVIEW ? [] : [/\/preview(\/|$)/])],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
  // manifold-3d ships its own wasm loader; keep Vite's dep optimiser off it so the .wasm is found.
  optimizeDeps: { exclude: ['manifold-3d'] },
  worker: { format: 'es' },
  test: { environment: 'node', testTimeout: 60_000, hookTimeout: 60_000 },
} as any)
