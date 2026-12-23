import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { MeshArrays, MouldResult } from '../core/types'
import type { ViewMode } from '../state/store'
import { useStore } from '../state/store'
import { helpHover } from './HelpCard'
import { layoutView, potOnlyLayout } from './layout'
import { Scene } from './Scene'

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
      <meshStandardMaterial
        color={color}
        roughness={0.75}
        transparent={opacity < 1}
        opacity={opacity}
        depthWrite={opacity === 1}
        side={THREE.DoubleSide}
        // Translucent walls share faces with the plaster inside them: push them back so the plaster wins.
        polygonOffset={opacity < 1}
        polygonOffsetFactor={2}
        polygonOffsetUnits={2}
      />
    </mesh>
  )
}

/** The mould in 3D. In the pieces view, anything too big for a `bed` mm printer is red. */
export function MouldView({ result, view, bed }: { result: MouldResult; view: ViewMode; bed: number }) {
  const potOnly = useStore((s) => s.potOnly) && view === 'plaster'
  const setPotOnly = useStore((s) => s.setPotOnly)
  const { items, center, size, fitKey } = useMemo(() => (potOnly ? potOnlyLayout(result) : layoutView(result, view, bed)), [result, view, bed, potOnly])
  return (
    <>
      <Scene center={center} size={size} fitKey={fitKey}>
        {items.map((x) => (
          <Solid key={x.key} mesh={x.mesh} color={x.color} opacity={x.opacity} position={x.position} />
        ))}
      </Scene>
      {view === 'plaster' && (
        <button
          type="button"
          aria-pressed={potOnly}
          onClick={() => setPotOnly(!potOnly)}
          {...helpHover('view.potOnly')}
          className={`absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border px-3 py-1 text-xs shadow-sm transition ${potOnly ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-panel text-muted hover:text-fg'}`}
        >
          Pot only
        </button>
      )}
    </>
  )
}
