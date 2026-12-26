import { createRoot, extend } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'
import type { GuidePictures, GuideShot } from '../io/guide'
import type { MouldResult, Project } from '../core/types'
import { footIsInset } from './labels'
import { processLayout, type Process, type StepId } from './process'
import { ActorMesh, sizeOf } from './ProcessView'
import { ExtraMesh } from './Tools'
import { makeCast } from './usePiece'

/** Which moment of the animation each picture shows: a step and how far through it. `close` keeps the animation's own close-up. */
const SHOTS: Record<GuideShot, { step: StepId; at: number; close?: boolean; solidWalls?: boolean; noClips?: boolean }> = {
  pot: { step: 'done', at: 0.99 },
  walls: { step: 'box', at: 0.3, noClips: true },
  clips: { step: 'box', at: 0.84, solidWalls: true },
  pour: { step: 'pour', at: 0.5 },
  strip: { step: 'strip', at: 0.5 },
  lift: { step: 'lift', at: 0.57 },
  close: { step: 'close', at: 0.55 },
  slip: { step: 'slip', at: 0.6 },
  drain: { step: 'drain', at: 0.52 },
  trim: { step: 'trim', at: 0.5, close: true },
}
const [WIDTH, HEIGHT] = [900, 560]

/** Moves the camera, without turning it, until everything it can see just fills the picture. */
function fit(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const v = new THREE.Vector3()
  const [right, up, back] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  scene.updateMatrixWorld(true)
  for (let pass = 0; pass < 4; pass++) {
    camera.updateMatrixWorld()
    camera.matrixWorld.extractBasis(right, up, back)
    const [low, high] = [new THREE.Vector2(Infinity, Infinity), new THREE.Vector2(-Infinity, -Infinity)]
    let near = Infinity
    scene.traverseVisible((o) => {
      if (!(o instanceof THREE.Mesh) || (o.material as THREE.Material).opacity < 0.02) return
      const points = o.geometry.getAttribute('position')
      for (let i = 0; i < points.count; i += 3) {
        v.fromBufferAttribute(points, i).applyMatrix4(o.matrixWorld)
        const deep = -v.clone().applyMatrix4(camera.matrixWorldInverse).z
        near = Math.min(near, deep)
        v.project(camera)
        low.min(new THREE.Vector2(v.x, v.y))
        high.max(new THREE.Vector2(v.x, v.y))
      }
    })
    if (!Number.isFinite(near)) return
    const tall = Math.tan((camera.fov * Math.PI) / 360)
    const middle = low.clone().add(high).multiplyScalar(0.5)
    const fills = Math.max(high.x - low.x, high.y - low.y) / 2 / 0.88
    camera.position.addScaledVector(right, middle.x * near * tall * camera.aspect).addScaledVector(up, middle.y * near * tall)
    camera.position.addScaledVector(back, near * (fills - 1))
  }
  camera.updateMatrixWorld()
}

function Drawn({ then }: { then: () => void }) {
  useEffect(then, [then])
  return null
}

export interface Painter {
  process: Process
  canvas: HTMLCanvasElement
  /** Draws one moment, t from 0 to 1. `fitted` frames just what is there; otherwise it is the animation's own framing. */
  paint: (t: number, look?: { fitted?: boolean; solidWalls?: boolean; noClips?: boolean }) => Promise<void>
  free: () => void
}

/** Draws the step-by-step animation off screen, for the guide and the docs' clips. */
export async function processPainter(project: Project, result: MouldResult, wall: number, rim: number, { width = WIDTH, height = HEIGHT, background = '#ffffff' } = {}): Promise<Painter> {
  const cast = await makeCast(project, wall, rim, result.cavity).catch(() => null)
  const process = processLayout(result, cast, footIsInset(result, project))
  extend(THREE as unknown as Parameters<typeof extend>[0])
  const canvas = document.createElement('canvas')
  const root = createRoot(canvas)
  await root.configure({ size: { width, height, top: 0, left: 0 }, dpr: 1, frameloop: 'never', camera: { fov: 35, near: 1, far: 20000 }, gl: { antialias: true, preserveDrawingBuffer: true } })
  let painted = 0
  return {
    process,
    canvas,
    free: () => root.unmount(),
    paint: async (t, { fitted, solidWalls, noClips } = {}) => {
      const { actors: all, extras, frame } = process.at(t)
      const actors = noClips ? all.filter((a) => a.what !== 'clip' && a.what !== 'handle') : all
      let store!: ReturnType<typeof root.render>
      await new Promise<void>((then) => {
        store = root.render(
          <>
            <color attach="background" args={[background]} />
            <hemisphereLight args={['#ffffff', '#d6d3d1', 1.6]} />
            <directionalLight position={[300, 600, 400]} intensity={1.4} />
            <directionalLight position={[-400, 200, -300]} intensity={0.5} />
            <group rotation={[-Math.PI / 2, 0, 0]}>
              {actors.map((a) => (
                <ActorMesh key={a.key} actor={solidWalls && a.what === 'wall' ? { ...a, opacity: 1 } : a} />
              ))}
              {extras.map((e) => (
                <ExtraMesh key={e.key} extra={e} />
              ))}
            </group>
            <Drawn key={painted++} then={then} />
          </>,
        )
      })
      const { gl, scene, camera } = store.getState()
      const [x, y, z] = frame.center
      const far = sizeOf(frame, width / height) * 2.2
      camera.position.set(x + far * 0.7, z + far * 0.55, -y + far * 0.75)
      camera.lookAt(x, z, -y)
      camera.updateMatrixWorld()
      if (fitted) fit(scene, camera as THREE.PerspectiveCamera)
      gl.localClippingEnabled = true
      gl.render(scene, camera)
    },
  }
}

/** Draws the pictures for the guide from the mould itself: the same scenes as Step by step, on white. */
export async function guidePictures(project: Project, result: MouldResult, wall: number, rim: number): Promise<GuidePictures> {
  const { process, canvas, paint, free } = await processPainter(project, result, wall, rim)
  const pictures: GuidePictures = {}
  try {
    for (const [name, { step, at, close, solidWalls, noClips }] of Object.entries(SHOTS) as [GuideShot, (typeof SHOTS)[GuideShot]][]) {
      const s = process.steps.find((x) => x.id === step)
      if (!s) continue
      await paint(s.from + (s.to - s.from) * at, { fitted: !close, solidWalls, noClips })
      const blob = await new Promise<Blob | null>((then) => canvas.toBlob(then, 'image/jpeg', 0.86))
      if (blob) pictures[name] = new Uint8Array(await blob.arrayBuffer())
    }
  } finally {
    free()
  }
  return pictures
}
