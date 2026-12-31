import { createReadStream, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitepress'

// Built into dist/docs after the app (`npm run build`), so it is served at <site>/docs/ on GitHub Pages.
const base = `${process.env.BASE_PATH ?? '/'}docs/`
// A full URL: VitePress treats a bare path such as /mud-box/ as a docs page and puts the docs base in front of it.
const app = `https://carlmcateer.github.io${process.env.BASE_PATH ?? '/mud-box/'}`
const clipsDir = fileURLToPath(new URL('../../public/help/', import.meta.url))

export default defineConfig({
  title: 'Mud Box docs',
  description: 'How to turn a pot into a plaster slip-casting mould with Mud Box and a 3D printer.',
  base,
  outDir: '../dist/docs',
  cleanUrls: true,
  lastUpdated: false,
  // The design notes are for the code, not a page of the guide.
  srcExclude: ['plan.md'],
  // The help clips live with the app; `npm run docs:dev` serves them from public/help/ so <Clip> plays there too.
  vite: {
    plugins: [
      {
        name: 'serve-help-clips',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use('/help/', (req, res, next) => {
            const name = decodeURIComponent((req.url ?? '').split('?')[0].replace(/^\//, ''))
            const file = clipsDir + name
            if (!/^clips\/[\w.-]+\.(mp4|jpg)$/.test(name) || !existsSync(file)) return next()
            res.setHeader('Content-Type', name.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg')
            createReadStream(file).pipe(res)
          })
        },
      },
    ],
  },
  head: [['link', { rel: 'icon', href: `${base}icon.svg` }], ...(base.includes('/preview/') ? ([['meta', { name: 'robots', content: 'noindex' }]] as [string, Record<string, string>][]) : [])],
  themeConfig: {
    logo: '/icon.svg',
    siteTitle: 'Mud Box',
    nav: [
      { text: 'Guide', link: '/getting-started' },
      { text: 'Open Mud Box', link: app, target: '_self' },
    ],
    sidebar: [
      { text: 'Start here', items: [
        { text: 'What is Mud Box?', link: '/' },
        { text: 'Your first mould', link: '/getting-started' },
      ] },
      { text: 'Designing', items: [
        { text: 'Form: shape and foot', link: '/pot' },
        { text: 'Drawing the profile', link: '/drawing' },
        { text: 'Handles', link: '/handles' },
        { text: 'Importing a shape', link: '/import' },
        { text: 'Texture', link: '/texture' },
        { text: 'Mould: the plaster', link: '/mould' },
        { text: 'Parts: the plastic pieces', link: '/parts' },
      ] },
      { text: 'Making it', items: [
        { text: 'Review and print', link: '/review-and-export' },
        { text: 'Pouring and casting', link: '/pouring-and-casting' },
        { text: 'Troubleshooting', link: '/troubleshooting' },
      ] },
      { text: 'More', items: [
        { text: 'Simple and Advanced', link: '/advanced' },
        { text: 'Changelog', link: '/changelog' },
        { text: 'Acknowledgements', link: '/acknowledgements' },
      ] },
    ],
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: 'https://github.com/carlmcateer/mud-box' }],
  },
})
