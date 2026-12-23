import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { MeshArrays, MouldResult } from '../core/types'
import type { ViewMode } from '../state/store'
import { Scene } from './Scene'

const COLORS = { plaster: '#f1ece2', box: '#4f8fd6', shape: '#c2410c' }
/** How far each side is pulled away from the parting plane in the plaster and assembled views, mm. */
const EXPLODE = 40
const BOX_GAP = 15

/** Flat-shaded geometry (manifold shares vertices across sharp edges, so smooth normals would smear them). */
function useGeometry(m: MeshArrays) {
  const g = useMemo(() => {
    const indexed = new THREE.BufferGeometry()
    indexed.setAttribute('position', new THREE.BufferAttribute(m.positions, 3))
    indexed.setIndex(new THREE.BufferAttribute(m.indices, 1))
    const flat = indexed.toNonIndexed()
    indexed.dispose()
    flat.computeVertexNormals()
    return flat
  }, [m])
  useEffect(() => () => g.dispose(), [g])
  return g
}

function Solid({ mesh, color, opacity = 1, position }: { mesh: MeshArrays; color: string; opacity?: number; position?: [number, number, number] }) {
  const g = useGeometry(mesh)
  return (
    <mesh geometry={g} position={position}>
      <meshStandardMaterial color={color} roughness={0.75} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} side={THREE.DoubleSide}
        // Translucent boxes share faces with the plaster inside them: push them back so the plaster wins.
        polygonOffset={opacity < 1} polygonOffsetFactor={2} polygonOffsetUnits={2} />
    </mesh>
  )
}

export function MouldView({ result, view }: { result: MouldResult; view: ViewMode }) {
  const [a, b] = result.parts
  if (view === 'boxes') {
    // As printed: both boxes floor-down on the bed, side by side.
    const xa = -(a.boxSize[0] / 2 + BOX_GAP / 2)
    const xb = b.boxSize[0] / 2 + BOX_GAP / 2
    return (
      <Scene center={[0, 0, a.boxSize[2] / 2]} size={a.boxSize[0] + b.boxSize[0]} fitKey="boxes">
        <Solid mesh={a.boxPrint} color={COLORS.box} position={[xa, 0, 0]} />
        <Solid mesh={b.boxPrint} color={COLORS.box} position={[xb, 0, 0]} />
      </Scene>
    )
  }
  const withBoxes = view === 'assembled'
  const height = a.boxSize[1]
  return (
    <Scene center={[0, 0, height / 2 - 20]} size={a.boxSize[0] * 1.3} fitKey="cup">
      <Solid mesh={result.shape} color={COLORS.shape} opacity={0.85} />
      {[a, b].map((p, i) => {
        const offset: [number, number, number] = [0, (i === 0 ? 1 : -1) * EXPLODE, 0]
        return (
          <group key={p.name}>
            <Solid mesh={p.plaster} color={COLORS.plaster} position={offset} />
            {withBoxes && <Solid mesh={p.box} color={COLORS.box} opacity={0.35} position={offset} />}
          </group>
        )
      })}
    </Scene>
  )
}
