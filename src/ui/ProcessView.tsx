import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import type { MouldResult, Project } from '../core/types'
import { useStore } from '../state/store'
import { footIsInset } from './labels'
import { useGeometry } from './geometry'
import { PlayerBar, usePlayback } from './Player'
import { processLayout, type Actor, type Cut, type Frame } from './process'
import { Scene } from './Scene'
import { ExtraMesh } from './Tools'
import type { Framed } from './ViewCube'
import { usePiece } from './usePiece'

/** Cuts are in model space (Z up); three.js clips in its own (Y up). */
const plane = ({ normal: [x, y, z], constant }: Cut) => new THREE.Plane(new THREE.Vector3(x, z, -y), constant)

/**
 * Lights the inside of something cut open as if the cut were filled in. Looking in through a cut in a closed solid you
 * see only the backs of its far faces, so they are lit as the cut's own face: the last plane the line of sight crossed.
 */
function fillCuts(shader: { fragmentShader: string }) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <normal_fragment_maps>',
    `#include <normal_fragment_maps>
    #if NUM_CLIPPING_PLANES > 0
      float crossed = -1.0;
      for (int i = 0; i < NUM_CLIPPING_PLANES; i ++) {
        vec4 cut = clippingPlanes[i];
        if (cut.w < 0.0) {
          float at = cut.w / dot(vClipPosition, cut.xyz);
          if (at > crossed) { crossed = at; normal = -cut.xyz; }
        }
      }
    #endif`,
  )
}

export function ActorMesh({ actor: { mesh, color, opacity, turn, position, scale, cuts } }: { actor: Actor }) {
  const g = useGeometry(mesh)
  const planes = useMemo(() => cuts.map(plane), [cuts])
  const solid = opacity >= 1
  const seen = opacity > 0.004
  return (
    <group quaternion={turn} position={position} scale={scale} visible={seen}>
      <mesh geometry={g}>
        <meshStandardMaterial key={solid ? 'solid' : 'clear'} color={color} roughness={0.75} transparent={!solid} opacity={opacity} depthWrite={solid} side={planes.length ? THREE.FrontSide : THREE.DoubleSide} clippingPlanes={planes} polygonOffset={!solid} polygonOffsetFactor={2} polygonOffsetUnits={2} />
      </mesh>
      <mesh geometry={g} visible={planes.length > 0 && solid}>
        {/* Towards the eye a little: the far face is shared with whatever is on the other side of it. */}
        <meshStandardMaterial color={color} roughness={0.85} side={THREE.BackSide} clippingPlanes={planes} onBeforeCompile={fillCuts} polygonOffset polygonOffsetFactor={0} polygonOffsetUnits={-6} />
      </mesh>
    </group>
  )
}

/** The `size` that Scene needs to show a frame in a view this wide for its height. */
export const sizeOf = ({ width, height }: Frame, aspect: number) => Math.max(60, height / 1.38, width / (1.45 * aspect))

/** What to frame for a moment of the animation, in a view this wide for its height: a little low, to clear the controls along the bottom. */
const framed = (frame: Frame, aspect: number): Framed => ({ center: [frame.center[0], frame.center[1], frame.center[2] - frame.height * 0.05], size: sizeOf(frame, aspect) })

/** Moves the camera with the action, keeping whatever turn and zoom the user has given it. */
function Follow({ frame, start }: { frame: Frame; start: { center: Frame['center']; size: number } }) {
  const { camera, size, controls, gl } = useThree()
  const was = useRef(start)
  useEffect(() => {
    gl.localClippingEnabled = true
  }, [gl])
  useFrame(() => {
    const orbit = controls as unknown as { target: THREE.Vector3; update: () => void } | null
    if (!orbit) return
    const now = framed(frame, size.width / size.height)
    const { center: a, size: from } = was.current
    if (now.size === from && now.center.every((v, i) => v === a[i])) return
    const offset = camera.position.clone().sub(orbit.target).multiplyScalar(now.size / from)
    orbit.target.add(new THREE.Vector3(now.center[0] - a[0], now.center[2] - a[2], a[1] - now.center[1]))
    camera.position.copy(orbit.target).add(offset)
    orbit.update()
    was.current = now
  })
  return null
}

/** The whole job as an animation: box, plaster, mould, slip, pot. */
export function ProcessView({ result, project, children }: { result: MouldResult; project: Project; children: (player: ReactNode, scene: ReactNode) => ReactNode }) {
  const wall = useStore((s) => s.pieceWall)
  const rim = useStore((s) => s.pieceRim)
  const cast = usePiece(project, wall, rim, true, result.cavity)
  const inset = footIsInset(result, project)
  const process = useMemo(() => processLayout(result, cast, inset), [result, cast, inset])
  const playback = usePlayback(process.duration)
  const { t } = playback
  const { actors, extras, frame } = process.at(t)
  const fitKey = `process-${result.parts.length}`
  // Where the camera starts. It follows the frames from there.
  const start = useMemo(() => {
    const first = process.at(0).frame
    return { center: first.center, size: Math.max(first.height, first.width) / 2 }
    // Only a different kind of mould starts afresh.
  }, [fitKey])
  const i = Math.max(0, process.steps.findLastIndex((s) => t >= s.from - 1e-9))
  const step = process.steps[i]
  return children(
    <PlayerBar playback={playback} label="How far through the job" step={step.label} starts={process.steps.map((s) => s.from)}>
      <div className="flex justify-between gap-3">
        <span className="font-medium">{step.label}</span>
        <span className="shrink-0 tabular-nums text-muted">
          {i + 1} of {process.steps.length}
        </span>
      </div>
    </PlayerBar>,
    <Scene {...start} fitKey={fitKey} frame={(aspect) => framed(frame, aspect)}>
      <Follow key={fitKey} frame={frame} start={start} />
      {actors.map((a) => (
        <ActorMesh key={a.key} actor={a} />
      ))}
      {extras.map((e) => (
        <ExtraMesh key={e.key} extra={e} />
      ))}
    </Scene>,
  )
}
