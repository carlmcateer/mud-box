import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { MeshArrays, MouldResult, PartName, PieceKind } from '../core/types'
import type { ViewMode } from '../state/store'
import { Scene } from './Scene'

const COLORS: Record<PieceKind | 'plaster' | 'shape', string> = {
  plaster: '#f1ece2',
  board: '#4f8fd6',
  wall: '#7fb2e5',
  clip: '#e0a23a',
  handle: '#c97b2a',
  plug: '#d9534f',
  shape: '#c2410c',
}
/** How far each part is pulled away from the cup in the plaster and assembled views, mm. */
const EXPLODE: Record<PartName, [number, number, number]> = { 'side-a': [0, 40, 0], 'side-b': [0, -40, 0], foot: [0, 0, -70], 'one-piece': [0, 0, 0] }
const GAP = 15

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

export function MouldView({ result, view }: { result: MouldResult; view: ViewMode }) {
  if (view === 'pieces') {
    // As printed: one of each distinct piece on the bed, with the foot's in a row of their own in front.
    // An air plug is small, so it goes in front of its board, where nothing hides it.
    const plug = result.pieces.find((p) => p.kind === 'plug')
    const inRows = result.pieces.filter((p) => p !== plug)
    const rows = [inRows.filter((p) => !p.name.startsWith('foot-')), inRows.filter((p) => p.name.startsWith('foot-'))].filter((r) => r.length > 0)
    const widths = rows.map((r) => r.reduce((sum, p) => sum + p.size[0] + GAP, -GAP))
    const deepest = Math.max(...result.pieces.map((p) => p.size[1]))
    const placed = rows.flatMap((row, i) => {
      let x = -widths[i] / 2
      return row.map((p) => {
        const at: [number, number, number] = [x + p.size[0] / 2, ((rows.length - 1) / 2 - i) * (deepest + GAP), 0]
        x += p.size[0] + GAP
        return { p, at }
      })
    })
    const board = placed.find(({ p }) => plug && p.name === plug.name.replace('air-plug', 'board'))
    if (plug && board) placed.push({ p: plug, at: [board.at[0], board.at[1] - board.p.size[1] / 2 - GAP - plug.size[1] / 2, 0] })
    return (
      <Scene center={[0, 0, 30]} size={Math.max(...widths) * 0.75} fitKey={`pieces-${result.parts[0].name}`}>
        {placed.map(({ p, at }) => (
          <Solid key={p.name} mesh={p.print} color={COLORS[p.kind]} position={at} />
        ))}
      </Scene>
    )
  }
  const withPieces = view === 'assembled'
  if (result.parts[0].name === 'one-piece') {
    // Assembled: as poured, board down. Plaster: as used, opening up, with the cup lifted out.
    const [part] = result.parts
    const [boardWidth, boardLength, boardHeight] = result.pieces[0].size
    return (
      <Scene center={[0, 0, boardHeight * (withPieces ? 0.6 : 0.95)]} size={Math.max(boardWidth, boardLength) * 1.7} fitKey={`one-piece-${view}`}>
        <Solid mesh={withPieces ? part.poured : part.plaster} color={COLORS.plaster} />
        {withPieces ? (
          result.assembly.map((x, i) => <Solid key={i} mesh={x.mesh} color={COLORS[x.kind]} opacity={x.kind === 'wall' ? 0.35 : 1} />)
        ) : (
          <Solid mesh={result.shape} color={COLORS.shape} position={[0, 0, boardHeight * 0.8]} />
        )}
      </Scene>
    )
  }
  // Frame on the board: its print size is (width, length, …) and the cup stands in the middle of its length.
  const [boardW, boardL] = result.pieces[0].size
  const cupTop = result.shape.positions.reduce((m, v, i) => (i % 3 === 2 ? Math.max(m, v) : m), 0)
  return (
    <Scene center={[0, 0, cupTop / 2 - 40]} size={Math.max(boardW, boardL) * 2.3} fitKey="cup">
      <Solid mesh={result.shape} color={COLORS.shape} opacity={0.85} />
      {result.parts.map((p) => {
        return (
          <group key={p.name} position={EXPLODE[p.name]}>
            <Solid mesh={withPieces ? p.poured : p.plaster} color={COLORS.plaster} />
            {withPieces &&
              result.assembly
                .filter((x) => x.side === p.name)
                .map((x, i) => <Solid key={i} mesh={x.mesh} color={COLORS[x.kind]} opacity={x.kind === 'wall' ? 0.35 : 1} />)}
          </group>
        )
      })}
    </Scene>
  )
}
