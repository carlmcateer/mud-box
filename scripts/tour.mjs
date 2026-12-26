/**
 * Dev only: records the docs' walk-throughs of the app itself, public/help/clips/tour.*.mp4 (and .jpg posters).
 * It drives a headless Chrome of its own, so your browser and saved design aren't touched. Needs Google Chrome and ffmpeg.
 *
 *   npm run dev -- --port 5174 --host 127.0.0.1     (in another terminal)
 *   node scripts/tour.mjs [tour.shape,tour.points]  (all of them without a list)
 */
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const APP = process.env.APP ?? 'http://127.0.0.1:5174/?nowelcome'
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const [W, H, FPS] = [1100, 700, 12]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const home = mkdtempSync(join(tmpdir(), 'mudbox-tour-'))
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(home, 'profile')}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--enable-gpu', `--window-size=${W},${H}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
const port = await new Promise((ok, no) => {
  let said = ''
  chrome.stderr.on('data', (d) => {
    said += d
    const m = said.match(/ws:\/\/127\.0\.0\.1:(\d+)/)
    if (m) ok(m[1])
  })
  chrome.on('exit', () => no(new Error('Chrome stopped')))
})
const [{ webSocketDebuggerUrl }] = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === 'page')
const ws = new WebSocket(webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let calls = 0
const waiting = new Map()
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data)
  if (!waiting.has(m.id)) return
  const [ok, no] = waiting.get(m.id)
  waiting.delete(m.id)
  if (m.error) no(new Error(m.error.message))
  else ok(m.result)
}
const send = (method, params = {}) => new Promise((ok, no) => (waiting.set(++calls, [ok, no]), ws.send(JSON.stringify({ id: calls, method, params }))))
const js = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
  return r.result.value
}

let frames = 0
let dir = ''
let at = [W / 2, H / 2]
let held = 0
const ALT = 1
const shoot = async () => {
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })
  writeFileSync(join(dir, `${String(frames++).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'))
}
const cursor = (down = false) => js(`window.__tour.cursor(${at[0]}, ${at[1]}, ${down})`)

/** What a scene is written with. Every one of these adds frames. */
const t = {
  js,
  hold: async (seconds) => {
    for (let i = 0; i < Math.round(seconds * FPS); i++) await shoot()
  },
  /** Waits, without filming, until a mould is made. */
  settle: async (ms = 1800) => sleep(ms),
  say: (text) => js(`window.__tour.say(${JSON.stringify(text)})`),
  move: async (to, seconds = 0.5, { down = false, modifiers = 0 } = {}) => {
    const from = at
    const n = Math.max(2, Math.round(seconds * FPS))
    for (let i = 1; i <= n; i++) {
      const u = i / n
      const e = u * u * (3 - 2 * u)
      at = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e]
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at[0], y: at[1], button: down ? 'left' : 'none', buttons: down ? 1 : 0, modifiers })
      await cursor(down)
      await shoot()
    }
  },
  press: async (type, count = 1, modifiers = 0) => {
    await send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: count, modifiers })
    await cursor(type === 'mousePressed')
    await shoot()
  },
  click: async (to, { modifiers = 0, times = 1 } = {}) => {
    await t.move(typeof to === 'string' ? await t.find(to) : to, 0.6, { modifiers })
    for (let i = 1; i <= times; i++) {
      await t.press('mousePressed', i, modifiers)
      await t.press('mouseReleased', i, modifiers)
    }
    await t.hold(0.25)
  },
  drag: async (from, to, { modifiers = 0, seconds = 1.2 } = {}) => {
    await t.move(from, 0.6, { modifiers })
    await t.press('mousePressed', 1, modifiers)
    await t.move(to, seconds, { down: true, modifiers })
    await t.hold(0.3)
    await t.press('mouseReleased', 1, modifiers)
    await t.hold(0.25)
  },
  type: async (text) => {
    for (const c of text) {
      await send('Input.insertText', { text: c })
      await shoot()
      await shoot()
    }
    await t.hold(0.3)
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined })
    await t.hold(0.3)
  },
  /** The middle of what a label or some words name, scrolled into view. `nth` picks among several. */
  find: async (words, nth = 0) => {
    const p = await js(`window.__tour.find(${JSON.stringify(words)}, ${nth})`)
    if (!p) throw new Error(`Nothing says “${words}”`)
    return p
  },
  /** A place in the drawing, mm. */
  mm: (x, y) => js(`window.__tour.mm(${x}, ${y})`),
  /** Sets a slider or a list, with the pointer on it. */
  set: async (words, value, steps = 1) => {
    await t.move(await js(`window.__tour.control(${JSON.stringify(words)})`), 0.6)
    const from = Number(await js(`window.__tour.value(${JSON.stringify(words)})`))
    for (let i = 1; i <= steps; i++) {
      const v = steps === 1 ? value : from + ((value - from) * i) / steps
      await js(`window.__tour.set(${JSON.stringify(words)}, ${JSON.stringify(String(v))})`)
      await shoot()
    }
  },
  /** Films while something moves on the page, in its own time. */
  watch: async (seconds) => {
    const end = Date.now() + seconds * 1000
    let next = Date.now()
    while (Date.now() < end) {
      await shoot()
      next += 1000 / FPS
      await sleep(Math.max(0, next - Date.now()))
    }
  },
}

const HELPERS = `window.__tour = (() => {
  const pointer = document.createElement('div')
  pointer.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l15 12-7 1 4 7-3 1.5-4-7-5 5z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>'
  pointer.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none'
  const ring = document.createElement('div')
  ring.style.cssText = 'position:fixed;left:-17px;top:-17px;width:34px;height:34px;border-radius:50%;background:rgba(33,158,188,.35);z-index:99998;pointer-events:none;display:none'
  const words = document.createElement('div')
  words.style.cssText = 'position:fixed;z-index:99997;pointer-events:none;background:#023047;color:#fff;font:600 17px system-ui;padding:9px 15px;border-radius:10px;display:none'
  document.body.append(ring, pointer, words)
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const middle = (e) => { e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }
  const named = (w) => [...document.querySelectorAll('button, a, input, select, [role=tab]')].filter((e) => seen(e) && (e.getAttribute('aria-label') === w || e.title === w || e.textContent.trim() === w))
  const control = (w) => named(w).find((e) => /INPUT|SELECT/.test(e.tagName)) ?? [...document.querySelectorAll('input[type=range], select, input')].filter(seen).find((e) => { let p = e.parentElement; for (let k = 0; k < 4 && p; k++, p = p.parentElement) if (p.textContent.trim().startsWith(w)) return true })
  return {
    cursor: (x, y, down) => { pointer.style.transform = 'translate(' + (x - 4) + 'px,' + (y - 2) + 'px)'; ring.style.transform = 'translate(' + x + 'px,' + y + 'px)'; ring.style.display = down ? 'block' : 'none' },
    say: (s) => { const drawing = document.querySelector('[aria-label="Drawing aids"]'); Object.assign(words.style, window.__tourLow ? { right: '14px', bottom: '14px', left: '', top: '' } : drawing ? { right: '14px', bottom: '62px', left: '', top: '' } : { left: '316px', top: '70px', right: '', bottom: '' }); words.textContent = s; words.style.display = s ? 'block' : 'none' },
    find: (w, n) => { const all = named(w); const e = [...all.filter((e) => e.textContent.trim() === w), ...all.filter((e) => e.textContent.trim() !== w)][n]; return e && middle(e) },
    control: (w) => middle(control(w)),
    value: (w) => control(w).value,
    set: (w, v) => { const e = control(w); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, v); e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) },
    mm: (x, y) => { const svg = [...document.querySelectorAll('main svg, svg')].sort((a, b) => b.clientWidth - a.clientWidth)[0]; const p = svg.createSVGPoint(); p.x = x; p.y = -y; const q = p.matrixTransform(svg.getScreenCTM()); return [q.x, q.y] },
  }
})()`

/** Each scene: how the app is when it starts, and what happens. `low` puts the captions at the bottom, clear of a message. */
const SCENES = {
  'tour.interface': { state: { sidebarTab: 'start', view: 'profile' }, run: async () => {
    await t.say('Draw the pot in Profile')
    await t.hold(1)
    for (const [view, words] of [['Preview', 'See the finished pot'], ['Pieces', 'See what to print'], ['Assembled', 'See it clipped together']]) {
      await t.click(view)
      await t.say(words)
      await t.settle()
      await t.hold(1.1)
    }
    await t.say('The tabs follow the order of work')
    for (const tab of ['Form', 'Texture', 'Mould', 'Parts', 'Review']) await t.click(tab)
    await t.hold(0.6)
  } },
  'tour.start': { state: { sidebarTab: 'start', view: 'assembled', project: { preset: 'Tumbler' } }, run: async () => {
    await t.say('1. Choose One-piece')
    await t.hold(0.6)
    await t.click(await js(`window.__tour.find([...document.querySelectorAll('button')].find((b) => b.textContent.startsWith('One-piece')).textContent.trim(), 0)`))
    await t.settle()
    await t.hold(1.3)
    await t.say('2. Set your printer’s size')
    await t.set('Bed and height', await js(`[...document.querySelectorAll('select')].flatMap((s) => [...s.options]).find((o) => o.textContent.startsWith('180')).value`))
    await t.hold(1.3)
  } },
  'tour.shape': { state: { sidebarTab: 'form', view: 'profile', project: { mouldType: 'one-piece' } }, run: async () => {
    await t.say('1. Choose what you are making')
    await t.set('What are you making?', 'tumbler')
    await t.settle(800)
    await t.hold(0.8)
    await t.say('2. Choose its size')
    await t.set('Size', 'tumbler-tapered-10-oz')
    await t.settle(800)
    await t.hold(0.8)
    await t.say('3. Drag a point to change the shape')
    const [x, y] = await js(`(() => { const p = JSON.parse(localStorage['mud-box-v1']).state.project.pot.points; const q = p[p.length - 1]; return [q.radius, q.height] })()`)
    await t.drag(await t.mm(x, y), await t.mm(x + 6, y))
    await t.settle(600)
    await t.say('Holds shows how much it takes now')
    await t.move(await js(`window.__tour.control('Holds')`), 0.6)
    await t.hold(1.4)
  } },
  'tour.box': { state: { sidebarTab: 'mould', view: 'assembled', project: { mouldType: 'one-piece', preset: 'Tumbler' } }, run: async () => {
    await t.say('A fixed size lets you use the walls again')
    await t.hold(0.5)
    await t.click('M')
    await t.settle(2200)
    await t.hold(1.3)
    await t.say('Parts has the clips and the plaster amounts')
    await t.click('Parts')
    await t.hold(1.4)
  } },
  'tour.review': { low: true, state: { sidebarTab: 'review', view: 'pieces' }, run: async () => {
    await t.say('1. Look at the checks')
    await t.move([110, 130], 0.6)
    await t.hold(0.9)
    await t.say('2. Download everything')
    await t.click('Download everything')
    await t.hold(1.2)
    await t.say('3. See how much plaster to mix')
    await t.move(await t.find('Plaster and water'), 0.6)
    await js(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Plaster and water').scrollIntoView({ block: 'start', behavior: 'instant' })`)
    await t.hold(1.6)
  } },
  'tour.beds': { state: { sidebarTab: 'review', view: 'pieces' }, run: async () => {
    await t.hold(0.6)
    await t.say('Every copy, laid out on your printer’s beds')
    await t.click('Print beds')
    await t.settle()
    await t.hold(1)
    await t.drag([700, 560], [820, 540])
    await t.hold(0.8)
  } },
  'tour.plaster': { state: { sidebarTab: 'review', view: 'assembled' }, run: async () => {
    await js(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Plaster and water').scrollIntoView({ block: 'start' })`)
    await t.say('What to weigh for each part')
    await t.move([170, 150], 0.6)
    await t.hold(1)
    await t.say('Change the mix')
    await t.click(await js(`window.__tour.find([...document.querySelectorAll('button')].find((b) => b.textContent.startsWith('66 : 100')).textContent.trim(), 0)`))
    await t.hold(1)
    await t.say('Allow for what stays in the bucket')
    await t.set('Extra to mix', 20, 10)
    await t.hold(1.2)
  } },
  'tour.guide': { sharp: 1, low: true, state: { sidebarTab: 'review', view: 'assembled' }, run: async () => {
    await js(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Guide to your mould').scrollIntoView({ block: 'center' })`)
    await t.say('Press Preview to read the guide')
    await t.move([150, 420], 0.4)
    await t.click(await t.find('Preview', 1))
    await t.hold(0.6)
    await t.settle(5000)
    await t.say('Download it, or print it from here')
    await t.hold(2)
  } },
  'tour.steps': { state: { sidebarTab: 'review', view: 'assembled' }, run: async () => {
    await t.say('Press Step by step, then play')
    await t.click('Step by step')
    await t.settle(2500)
    await t.click('Play')
    await t.watch(7)
    await t.say('Or drag to any moment')
    await t.set('How far through the job', 0.93, 26)
    await t.hold(1)
  } },
  'tour.release': { state: { sidebarTab: 'start', view: 'preview' }, run: async () => {
    await t.say('The finished pot')
    await t.settle()
    await t.hold(0.8)
    await t.click('Release')
    await t.say('Watch the mould come off')
    await t.settle(800)
    await t.click('Play')
    await t.watch(4.5)
    await t.hold(0.5)
  } },
  'tour.points': { state: { sidebarTab: 'form', view: 'profile' }, run: async () => {
    await t.say('Drag a point')
    await t.drag(await t.mm(32.5, 45), await t.mm(38, 52))
    await t.say('Double-click to add one')
    await t.click(await t.mm(35.2, 65), { times: 2 })
    await t.hold(0.6)
    await t.say('Type its exact place')
    await t.click(await js(`(() => { const e = [...document.querySelectorAll('[aria-label="What is selected"] label')].find((l) => l.textContent.trim().startsWith('R')).querySelector('input'); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))
    await t.type('28')
    await t.hold(1.2)
  } },
  'tour.handle': { state: { sidebarTab: 'form', view: 'profile' }, run: async () => {
    await t.say('1. Turn the handle on in the Form tab')
    await js(`[...document.querySelectorAll('section button')].find((b) => b.textContent.trim() === 'Handle').scrollIntoView({ block: 'center' })`)
    await t.hold(0.4)
    await t.click(await js(`(() => { const e = [...document.querySelectorAll('label')].find((l) => l.textContent.trim() === 'Handle').querySelector('input'); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))
    await t.settle(900)
    await t.say('2. Drag its points to shape the loop')
    const at = async (i) => t.mm(...(await js(`(() => { const [, x, y] = document.querySelectorAll('svg[aria-label="Profile of the pot"] [data-handle-point]')[${i}].dataset.handlePoint.split(','); return [+x, +y] })()`)))
    await t.drag(await at(2), await (async () => { const [x, y] = await at(2); return [x + 26, y - 6] })())
    await t.say('3. Choose a section')
    await t.click('Strap')
    await t.settle(700)
    await t.set('Width', 24, 10)
    await t.settle(500)
    await t.say('4. See it in the Preview')
    await t.click('Preview')
    await t.settle(2500)
    await t.hold(1.4)
  } },
  'tour.seam': { state: { sidebarTab: 'mould', view: 'profile', project: { mouldType: 'two-part' } }, run: async () => {
    const seam = async () => Number(await js(`document.querySelector('[data-seam]').dataset.seam`))
    const top = await js(`(() => { const p = JSON.parse(localStorage['mud-box-v1']).state.project.pot.points; return p[p.length - 1].height })()`)
    await t.say('The seam follows the widest place')
    await t.hold(1)
    await t.say('Drag it. Red parts would catch')
    await t.drag(await t.mm(48, await seam()), await t.mm(48, top * 0.72))
    await t.hold(0.9)
    await t.say('Put it back')
    await t.click('Follow the widest place')
    await t.hold(0.8)
    await t.say('See both halves in the Preview')
    await t.click('Preview')
    await t.click('Release')
    await t.settle(1500)
    await t.click('Play')
    await t.watch(4)
    await t.hold(0.5)
  } },
  'tour.corners': { state: { sidebarTab: 'form', view: 'profile' }, run: async () => {
    await t.drag(await t.mm(32.5, 45), await t.mm(40, 45))
    await t.say('Make it a rounded corner')
    await t.click(await js(`(() => { const r = document.querySelector('[aria-label="What is selected"] [aria-label="Rounded"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))
    await t.hold(0.5)
    await t.say('Type any radius')
    await t.click(await t.find('Corner radius'))
    await t.type('12.5')
    await t.hold(0.8)
    await t.say('Or hold Alt and drag the point')
    await t.drag(await t.mm(40, 45), await t.mm(33, 45), { modifiers: ALT })
    await t.hold(0.8)
  } },
  'tour.guides': { state: { sidebarTab: 'form', view: 'profile' }, run: async () => {
    await t.say('Drag a guide out of the ruler')
    const [x, y] = await t.mm(10, 58)
    await t.drag([x, 65], [x, y])
    await t.hold(0.3)
    await t.say('Type an exact distance')
    await t.click(await js(`(() => { const e = document.querySelector('[aria-label="What is selected"] input'); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`))
    await t.type('60')
    await t.say('Points snap to it')
    await t.drag(await t.mm(32.5, 45), await t.mm(34, 59.3))
    await t.hold(1)
  } },
  'tour.texture': { state: { sidebarTab: 'texture', view: 'preview', project: { mouldType: 'four-part' } }, run: async () => {
    await t.say('Choose a pattern')
    await t.settle()
    await t.click('Flutes')
    await t.settle(2500)
    await t.hold(1)
    await t.click('Bubbles')
    await t.settle(2500)
    await t.hold(0.8)
    await t.say('Make it deeper')
    await t.set('Amplitude', 2.5, 8)
    await t.settle(2500)
    await t.hold(1.2)
  } },
  'tour.modes': { state: { sidebarTab: 'mould', view: 'assembled', uiMode: 'simple' }, run: async () => {
    await t.say('Simple: what a first mould needs')
    await t.hold(1.2)
    await t.click('Simple mode: switch to Advanced')
    await t.say('Advanced: every setting')
    await t.hold(1.6)
  } },
}

const wanted = process.argv[2]?.split(',') ?? Object.keys(SCENES)
mkdirSync('public/help/clips', { recursive: true })
let failed = false
try {
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1.5, mobile: false })
  await send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {})
  for (const id of wanted) {
    const { state, run } = SCENES[id]
    ;[frames, at] = [0, [W / 2, H * 0.6]]
    dir = join(home, id)
    mkdirSync(dir)
    await send('Page.navigate', { url: APP })
    await sleep(1200)
    const saved = { state: { helpTips: false, theme: 'light', uiMode: 'simple', ...state, project: state.project ?? {} }, version: 4 }
    // A new design, as the app makes it, with what the scene changes.
    await js(`(async () => {
      const { defaultProject, PRESETS } = await import('/src/core/defaults.ts')
      const saved = ${JSON.stringify(saved)}
      const { preset, mouldType, ...rest } = saved.state.project
      const p = { ...defaultProject(), ...rest, mouldType: mouldType ?? 'three-part' }
      if (preset) p.pot.points = PRESETS.find((x) => x.name === preset).points
      if (mouldType === 'one-piece' || mouldType === 'two-part') p.mould = { ...p.mould, airRelease: true, reliefCutCount: 0 }
      localStorage['mud-box-v1'] = JSON.stringify({ ...saved, state: { ...saved.state, project: p } })
    })()`)
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: SCENES[id].sharp ?? 1.5, mobile: false })
    await send('Page.navigate', { url: APP })
    await sleep(3500)
    await js(HELPERS)
    await js(`window.__tourLow = ${!!SCENES[id].low}`)
    // On a screen this small the figures would cover the drawing.
    if (state.view === 'profile') await js(`document.head.insertAdjacentHTML('beforeend', '<style>div:has(> dl){display:none}</style>')`)
    await cursor()
    try {
      await run()
    } catch (e) {
      failed = true
      console.error(id, e.message)
      await shoot()
    }
    await t.say('')
    const input = ['-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', join(dir, '%04d.jpg')]
    execFileSync('ffmpeg', [...input, '-vf', `scale=${W}:-2:flags=lanczos`, '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `public/help/clips/${id}.mp4`])
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', join(dir, `${String(Math.floor(frames * 0.6)).padStart(4, '0')}.jpg`), '-vf', `scale=${W}:-2:flags=lanczos`, '-q:v', '5', `public/help/clips/${id}.jpg`])
    console.log(id, `${(frames / FPS).toFixed(1)} s`)
  }
} finally {
  ws.close()
  chrome.kill()
  await new Promise((r) => (chrome.exitCode === null ? chrome.on('exit', r) : r()))
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
process.exit(failed ? 1 : 0)
