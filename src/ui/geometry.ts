import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { MeshArrays } from '../core/types'

/** Flat-shaded geometry (manifold shares vertices across sharp edges, so smooth normals would smear them). */
export function useGeometry(m: MeshArrays) {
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
