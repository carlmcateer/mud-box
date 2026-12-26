import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import type { ReactNode } from 'react'
import { useResolvedTheme } from './theme'

/**
 * Shared 3D stage. Children are in Z-up model space, which the scene maps to three.js Y-up as (x, z, -y).
 * `center` and `size` (model space, mm) frame the camera; changing `fitKey` re-frames it. `from` is where it looks from to
 * begin with: right, up and towards the front.
 */
export function Scene({ children, center, size, fitKey, from = [0.7, 0.55, 0.75], grid = true }: { children: ReactNode; center: [number, number, number]; size: number; fitKey?: string; from?: [number, number, number]; grid?: boolean }) {
  const dark = useResolvedTheme() === 'dark'
  const dist = Math.max(size, 60) * 2.2
  const target: [number, number, number] = [center[0], center[2], -center[1]]
  return (
    <Canvas
      key={fitKey}
      dpr={[1, 2]}
      camera={{ position: [target[0] + dist * from[0], target[1] + dist * from[1], target[2] + dist * from[2]], fov: 35, near: 1, far: 20000 }}
      gl={{ antialias: true }}
    >
      <color attach="background" args={[dark ? '#0e0e10' : '#f5f4f1']} />
      <hemisphereLight args={['#ffffff', dark ? '#202024' : '#d6d3d1', dark ? 1.4 : 1.6]} />
      <directionalLight position={[300, 600, 400]} intensity={dark ? 1.6 : 1.4} />
      <directionalLight position={[-400, 200, -300]} intensity={0.5} />
      {grid && <gridHelper args={[600, 24, dark ? '#2b2b30' : '#d6d3d1', dark ? '#2b2b30' : '#d6d3d1']} position={[0, -0.3, 0]} />}
      <group rotation={[-Math.PI / 2, 0, 0]}>{children}</group>
      <OrbitControls makeDefault target={target} enableDamping dampingFactor={0.12} />
    </Canvas>
  )
}
