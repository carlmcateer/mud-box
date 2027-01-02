import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { useRef, useState, type ComponentProps, type ReactNode } from 'react'
import type { Group, GridHelper } from 'three'
import { useResolvedTheme } from './theme'
import { OPENING, WIDE, type V3 } from './viewCamera'
import { CameraRig, toThree, ViewCube, type Framed, type ViewControl } from './ViewCube'

/** The grid everything stands on. Seen from underneath it would only be in the way. */
function Floor({ line }: { line: string }) {
  const grid = useRef<GridHelper>(null)
  useFrame(({ camera }) => {
    if (grid.current) grid.current.visible = camera.position.y > grid.current.position.y
  })
  return <gridHelper ref={grid} args={[600, 24, line, line]} position={[0, -0.3, 0]} />
}

/** What is in a canvas. Its refs are its own: a canvas that is being replaced lets go of its refs after the new one has set them. */
function Stage({ children, target, rig }: { children: ReactNode; target: V3; rig: Pick<ComponentProps<typeof CameraRig>, 'control' | 'cube' | 'from' | 'frame'> | null }) {
  const group = useRef<Group>(null)
  const orbit = useRef(null)
  // Only where it starts: the rig moves it after that, so that a pan or a fitted view isn't undone when the design changes.
  const [start] = useState(target)
  return (
    <>
      <group ref={group} rotation={[-Math.PI / 2, 0, 0]}>
        {children}
      </group>
      <OrbitControls ref={orbit} makeDefault target={rig ? start : target} enableDamping dampingFactor={0.12} />
      {rig && <CameraRig {...rig} group={group} orbit={orbit} center={target} />}
    </>
  )
}

/**
 * Shared 3D stage. Children are in Z-up model space, which the scene maps to three.js Y-up as (x, z, -y).
 * `center` and `size` (model space, mm) frame the camera; changing `fitKey` re-frames it. `from` is where it looks from to
 * begin with: right, up and towards the front.
 *
 * It has a view cube and a home button, unless `cube` is off. Then it opens with everything in view, and home goes back to that. In a
 * view whose parts move, `frame` says what home shows instead, and it opens on `center` and `size`.
 */
export function Scene({ children, center, size, fitKey, from = OPENING, grid = true, cube = true, frame }: { children: ReactNode; center: V3; size: number; fitKey?: string; from?: V3; grid?: boolean; cube?: boolean; frame?: (aspect: number) => Framed }) {
  const dark = useResolvedTheme() === 'dark'
  const dist = Math.max(size, 60) * 2.2
  const target = toThree(center)
  const control = useRef<ViewControl | null>(null)
  const turning = useRef<HTMLDivElement>(null)
  return (
    <div className="relative h-full w-full">
      <Canvas
        key={fitKey}
        dpr={[1, 2]}
        camera={{ position: [target[0] + dist * from[0], target[1] + dist * from[1], target[2] + dist * from[2]], fov: WIDE, near: 1, far: 20000 }}
        gl={{ antialias: true }}
      >
        <color attach="background" args={[dark ? '#0e0e10' : '#f5f4f1']} />
        <hemisphereLight args={['#ffffff', dark ? '#202024' : '#d6d3d1', dark ? 1.4 : 1.6]} />
        <directionalLight position={[300, 600, 400]} intensity={dark ? 1.6 : 1.4} />
        <directionalLight position={[-400, 200, -300]} intensity={0.5} />
        {grid && <Floor line={dark ? '#2b2b30' : '#d6d3d1'} />}
        <Stage target={target} rig={cube ? { control, cube: turning, from, frame } : null}>
          {children}
        </Stage>
      </Canvas>
      {cube && <ViewCube control={control} cube={turning} />}
    </div>
  )
}
