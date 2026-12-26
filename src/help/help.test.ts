import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { defaultProject } from '../core/defaults'
import { buildMould } from '../core/mould'
import { loadManifold } from '../geom/manifold'
import { parseSession } from '../io/session'
import { mouldZip } from '../ui/downloads'
import { pieceLabel } from '../ui/labels'
import { APP_VERSION } from '../version'
import { CREDITS } from './credits'
import { HELP } from './topics'
import { WARNING_HELP } from './warnings'
import { changelogAnchor, WHATS_NEW } from './whatsNew'

const root = new URL('../../', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root), 'utf8')
const PAGES = readdirSync(new URL('docs/', root)).filter((f) => f.endsWith('.md') && f !== 'plan.md').map((f) => f.slice(0, -3))
/** Heading ids in a docs page: explicit {#id} anchors. */
const anchors = (page: string) => new Set([...read(`docs/${page}.md`).matchAll(/\{#([\w-]+)\}/g)].map((m) => m[1]))
const checkLink = (from: string, link: string) => {
  const [page, anchor] = link.split('#')
  expect(PAGES, `${from}: docs/${page}.md`).toContain(page)
  if (anchor) expect(anchors(page).has(anchor), `${from}: #${anchor} in docs/${page}.md`).toBe(true)
}

describe('help', () => {
  it('every topic links to a heading that exists in the docs', () => {
    for (const [id, t] of Object.entries(HELP)) checkLink(id, t.docs)
  })

  it('every link the app makes into the docs, and between docs pages, exists', () => {
    for (const f of ['Sidebar', 'Welcome', 'About']) for (const m of read(`src/ui/${f}.tsx`).matchAll(/docsPageUrl\('([^']+)'\)/g)) checkLink(f, m[1])
    for (const page of PAGES) for (const m of read(`docs/${page}.md`).matchAll(/\]\(\.\/([\w-]+(?:#[\w-]+)?)\)/g)) checkLink(page, m[1])
  })

  it('every clip a topic or a docs page uses has its video and poster', () => {
    const ids = Object.entries(HELP).filter(([, t]) => 'clip' in t && t.clip).map(([id]) => id)
    for (const id of ids) for (const ext of ['mp4', 'jpg']) expect(existsSync(new URL(`public/help/clips/${id}.${ext}`, root)), `${id}.${ext}`).toBe(true)
    for (const page of PAGES) for (const m of read(`docs/${page}.md`).matchAll(/<Clip id="([^"]+)"/g)) for (const ext of ['mp4', 'jpg']) expect(existsSync(new URL(`public/help/clips/${m[1]}.${ext}`, root)), `${page}: ${m[1]}.${ext}`).toBe(true)
  })

  it('every topic is used by a control', () => {
    const ui = readdirSync(new URL('src/ui/', root)).map((f) => read(`src/ui/${f}`)).join('\n')
    for (const id of Object.keys(HELP)) expect(ui.includes(`'${id}'`) || ui.includes(`"${id}"`), id).toBe(true)
  })

  it('every warning is explained in Troubleshooting, in its own words', () => {
    const source = read('src/core/mould.ts') + read('src/core/pours.ts') + read('src/core/twoPart.ts') + read('src/core/pot.ts') + read('src/core/printBed.ts')
    const docs = read('docs/troubleshooting.md').replace(/\s+/g, ' ')
    for (const w of WARNING_HELP) {
      expect(source, w.says).toContain(w.says)
      expect(docs, w.says).toContain(w.says)
      checkLink(w.says, `troubleshooting#${w.anchor}`)
    }
    // A new warning in the code needs an entry too.
    for (const m of source.matchAll(/warnings\.push\((['`])(.*?)\1\)/g)) expect(WARNING_HELP.some((w) => m[2].includes(w.says)), m[2]).toBe(true)
  })

  it('everyone Mud Box learned from is named in the docs and the README', () => {
    for (const page of ['docs/acknowledgements.md', 'README.md'])
      for (const { name, by, url } of CREDITS) for (const words of [name, by, page.startsWith('docs') && url]) if (words) expect(read(page), page).toContain(words)
    expect(read('README.md').match(/docs\/images\/[\w.-]+/g)?.length).toBeGreaterThan(0)
    for (const m of read('README.md').matchAll(/docs\/images\/[\w.-]+/g)) expect(existsSync(new URL(m[0], root)), m[0]).toBe(true)
  })

  it('the version is the same everywhere, with a changelog entry', () => {
    expect(JSON.parse(read('package.json')).version).toBe(APP_VERSION)
    expect(WHATS_NEW.version).toBe(APP_VERSION)
    expect(anchors('changelog').has(changelogAnchor(APP_VERSION))).toBe(true)
    expect(WHATS_NEW.bullets.length).toBeGreaterThan(0)
  })
})

describe('download everything', () => {
  it('holds every piece, the print list and a design that opens again', async () => {
    const api = await loadManifold()
    for (const mouldType of ['one-piece', 'two-part', 'three-part'] as const) {
      const project = { ...defaultProject(), name: 'Test mug', mouldType }
      const result = buildMould(api, project)
      const files = unzipSync(mouldZip(project, result))
      const names = Object.keys(files)
      expect(names.filter((n) => n.endsWith('.stl'))).toHaveLength(result.pieces.length)
      const list = strFromU8(files['print-list.txt'])
      for (const p of result.pieces) {
        expect(pieceLabel(p.name), 'every piece has a plain name').not.toBe(p.name)
        expect(list).toContain(`${p.count} x ${pieceLabel(p.name)}`)
      }
      expect(list).toMatch(/plaster, \d+ g water/)
      expect(parseSession(strFromU8(files[names.find((n) => n.endsWith('.mudbox'))!]))).toEqual(project)
    }
  }, 60_000)
})
