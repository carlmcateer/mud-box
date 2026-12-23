import wasmUrl from 'manifold-3d/manifold.wasm?url'
import * as THREE from 'three'
import { buildMould } from '../core/mould'
import type { MouldResult, Project } from '../core/types'
import { loadManifold } from '../geom/manifold'
import { layoutView, type Layout } from '../ui/layout'
import type { ClipSpec } from './clipSpecs'

/**
 * Dev only: renders the help clips (public/help/clips/<id>.mp4 and .jpg) frame by frame from the app's real geometry.
 * Used by clips.html; never part of the app bundle.
 */
export const CLIP_W = 480
export const CLIP_H = 320
const FPS = 24
const BG = '#0b0b0d'
export interface RenderedClip {
  mp4: Blob
  jpg: Blob
}
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

const built = new Map<string, MouldResult>()
async function mouldFor(p: Project): Promise<MouldResult> {
  const key = JSON.stringify(p)
  const api = await loadManifold(wasmUrl)
  if (!built.has(key)) built.set(key, buildMould(api, p))
  return built.get(key)!
}

function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, font: number, fill: string, color: string) {
  ctx.font = `600 ${Math.round(font)}px system-ui, -apple-system, "Segoe UI", sans-serif`
  const w = ctx.measureText(text).width + font * 1.3
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x, y, w, font * 1.85, font * 0.6)
  ctx.fill()
  ctx.fillStyle = color
  ctx.fillText(text, x + font * 0.65, y + font * 1.27)
  return w
}

export interface SequenceOptions {
  width?: number
  height?: number
  bitrate?: number
  chips?: string[]
  /** Scene and moment (0 to 1) for the poster. */
  poster?: [number, number]
  /** Play each scene once, start to end, instead of there and back. */
  once?: boolean
}

export async function renderClips(specs: ClipSpec[], o: SequenceOptions = {}): Promise<RenderedClip> {
  const W = o.width ?? CLIP_W
  const H = o.height ?? CLIP_H
  const mb = await import('mediabunny')
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  gl.setSize(W * 2, H * 2, false)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(BG)
  scene.add(new THREE.HemisphereLight('#ffffff', '#202024', 1.4))
  const sun = new THREE.DirectionalLight('#ffffff', 1.6)
  sun.position.set(300, 600, 400)
  const fill = new THREE.DirectionalLight('#ffffff', 0.5)
  fill.position.set(-400, 200, -300)
  scene.add(sun, fill)
  const root = new THREE.Group()
  root.rotation.x = -Math.PI / 2
  scene.add(root)
  const camera = new THREE.PerspectiveCamera(35, W / H, 1, 20000)

  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() })
  const source = new mb.CanvasSource(canvas, { codec: 'avc', bitrate: o.bitrate ?? 550_000, keyFrameInterval: 2 })
  output.addVideoTrack(source, { frameRate: FPS })
  await output.start()

  const posterAt = o.poster ?? [0, specs[0].designs.length > 1 ? 0.75 : 0.35]
  let poster: Blob | null = null
  let frame = 0
  for (const [si, spec] of specs.entries()) {
    const results = await Promise.all(spec.designs.map((d) => mouldFor(d.project)))
    const frames = results.map((r) => layoutView(r, spec.view))
    // One camera for the whole clip, framed on everything it ever shows, so changes in size show and nothing is cropped.
    const box = new THREE.Box3()
    const spare = new THREE.Vector3()
    for (const r of results)
      for (const u of [0, 0.5, 1])
        for (const x of layoutView(r, spec.view, Infinity, spec.open?.(u) ?? 1).items) {
          const m = spec.move ? spec.move(x, u) : [0, 0, 0]
          if (!m) continue
          const q = x.mesh.positions
          for (let i = 0; i < q.length; i += 3) box.expandByPoint(spare.set(q[i] + x.position[0] + m[0], q[i + 1] + x.position[1] + m[1], q[i + 2] + x.position[2] + m[2]))
        }
    const center = box.getCenter(new THREE.Vector3())
    const reach = box.getSize(new THREE.Vector3()).length() / 2
    const groups = frames.map((layout) => {
      const group = new THREE.Group()
      for (const x of layout.items) {
        const indexed = new THREE.BufferGeometry()
        indexed.setAttribute('position', new THREE.BufferAttribute(x.mesh.positions, 3))
        indexed.setIndex(new THREE.BufferAttribute(x.mesh.indices, 1))
        const g = indexed.toNonIndexed()
        g.computeVertexNormals()
        const see = x.opacity < 1
        group.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: x.color, roughness: 0.75, transparent: see, opacity: x.opacity, depthWrite: !see, side: THREE.DoubleSide, polygonOffset: see, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })))
      }
      group.visible = false
      root.add(group)
      return group
    })
    const total = Math.round((spec.seconds ?? Math.max(4, spec.designs.length * 1.7)) * FPS)
    for (let f = 0; f < total; f++, frame++) {
      const t = f / total
      const n = spec.designs.length
      const di = Math.min(n - 1, Math.floor(t * n))
      const local = t * n - di
      const u = o.once ? smooth(local * 1.15) : smooth(1 - Math.abs(local * 2 - 1) * 1.15 + 0.15)
      const layout: Layout = layoutView(results[di], spec.view, Infinity, spec.open?.(u) ?? 1)
      groups.forEach((g, i) => (g.visible = i === di))
      layout.items.forEach((x, i) => {
        const m = spec.move ? spec.move(x, u) : ([0, 0, 0] as const)
        const mesh = groups[di].children[i]
        mesh.visible = m !== null
        if (m) mesh.position.set(x.position[0] + m[0], x.position[1] + m[1], x.position[2] + m[2])
      })
      // A gentle sway there and back, so the clip loops without a jump.
      const az = ((spec.az ?? 40) + (spec.spin ?? 14) * Math.sin(2 * Math.PI * t) * 0.5) * (Math.PI / 180)
      const el = (spec.el ?? 24) * (Math.PI / 180)
      const dist = (reach * 3.15) / (spec.zoom ?? 1)
      const [cx, cy, cz] = [center.x, center.z, -center.y]
      camera.position.set(cx + dist * Math.cos(el) * Math.sin(az), cy + dist * Math.sin(el), cz + dist * Math.cos(el) * Math.cos(az))
      camera.lookAt(cx, cy, cz)
      gl.render(scene, camera)
      ctx.drawImage(gl.domElement, 0, 0, W, H)
      const k = W / CLIP_W
      pill(ctx, spec.designs[di].caption, 12 * k, 12 * k, 15 * k, 'rgba(0,0,0,0.55)', '#f5f5f4')
      if (o.chips) {
        let x = 12 * k
        for (const [i, c] of o.chips.entries()) x += pill(ctx, `${i + 1} ${c}`, x, H - 32 * k, 11 * k, i === si ? '#6bb8dc' : 'rgba(0,0,0,0.6)', i === si ? '#023047' : 'rgba(245,245,244,0.7)') + 6 * k
      }
      await source.add(frame / FPS, 1 / FPS)
      if (si === posterAt[0] && f === Math.floor(total * posterAt[1])) poster = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/jpeg', 0.82))
    }
    for (const g of groups) {
      root.remove(g)
      for (const m of g.children as THREE.Mesh[]) {
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      }
    }
  }
  await output.finalize()
  gl.dispose()
  gl.forceContextLoss()
  return { mp4: new Blob([output.target.buffer!], { type: 'video/mp4' }), jpg: poster! }
}
