import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import type { MouldResult, Project } from '../core/types'
import { useStore } from '../state/store'
import { useGeometry } from './geometry'
import { PlayerBar, usePlayback } from './Player'
import { processLayout, type Actor, type Cut, type Extra, type Frame } from './process'
import { Scene } from './Scene'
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

function ActorMesh({ actor: { mesh, color, opacity, turn, position, scale, cuts } }: { actor: Actor }) {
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

function ExtraMesh({ extra: { kind, at, radius: [bottom, top], length, color, opacity } }: { extra: Extra }) {
  if (opacity < 0.01 || (kind === 'rod' && length < 0.1)) return null
  return (
    <mesh position={at} rotation={[Math.PI / 2, 0, 0]} scale={kind === 'rod' ? [1, length, 1] : bottom}>
      {kind === 'rod' ? <cylinderGeometry args={[top, bottom, 1, 24]} /> : <sphereGeometry args={[1, 16, 12]} />}
      <meshStandardMaterial key={opacity < 1 ? 'clear' : 'solid'} color={color} roughness={0.5} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
    </mesh>
  )
}

/** The `size` that Scene needs to show a frame in a view this wide for its height. */
const sizeOf = ({ width, height }: Frame, aspect: number) => Math.max(60, height / 1.38, width / (1.45 * aspect))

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
    // A little low, to clear the controls along the bottom.
    const [x, y, z] = frame.center
    const now = { center: [x, y, z - frame.height * 0.05] as Frame['center'], size: sizeOf(frame, size.width / size.height) }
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
  const { piece, slip } = usePiece(project, wall, rim, true, result.cavity)
  const process = useMemo(() => processLayout(result, piece, slip, project.mould.footStyle === 'inset'), [result, piece, slip, project.mould.footStyle])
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
    <Scene {...start} fitKey={fitKey}>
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
