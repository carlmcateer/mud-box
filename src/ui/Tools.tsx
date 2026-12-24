import { useEffect, useMemo, type ReactNode } from 'react'
import * as THREE from 'three'
import type { Extra } from './process'

/** How see-through a tool is, on every material of it. */
function Look({ color, opacity, rough = 0.6, metal = 0 }: { color: string; opacity: number; rough?: number; metal?: number }) {
  return <meshStandardMaterial key={opacity < 1 ? 'clear' : 'solid'} color={color} roughness={rough} metalness={metal} transparent={opacity < 1} opacity={opacity} depthWrite={opacity >= 1} side={THREE.DoubleSide} />
}
const UPRIGHT: [number, number, number] = [Math.PI / 2, 0, 0]
/** A round bar between two heights, `r0` at the bottom and `r1` at the top. */
function Bar({ from, to, r0, r1 = r0, children }: { from: number; to: number; r0: number; r1?: number; children: ReactNode }) {
  return (
    <mesh position={[0, 0, (from + to) / 2]} rotation={UPRIGHT}>
      <cylinderGeometry args={[r1, r0, to - from, 28]} />
      {children}
    </mesh>
  )
}
/** Frees a geometry made here once it is replaced. */
function useMade(make: () => THREE.BufferGeometry, deps: unknown[]) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const g = useMemo(make, deps)
  useEffect(() => () => g.dispose(), [g])
  return g
}

/** A jug, by the tip of its spout. The rest of it is towards +x. */
function Jug({ opacity }: { opacity: number }) {
  const body = useMade(() => new THREE.LatheGeometry([[0, -80], [23, -80], [25, -77], [31, -4], [32, 0], [29.5, 0], [28.5, -5], [22.5, -75], [0, -75]].map(([r, y]) => new THREE.Vector2(r, y)), 40), [])
  const handle = useMade(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[63, -12], [82, -14], [86, -38], [74, -60], [59, -62]].map(([x, z]) => new THREE.Vector3(x, 0, z))), 30, 4, 10), [])
  const look = <Look color="#cbd5e1" opacity={opacity} rough={0.35} />
  return (
    <>
      <mesh geometry={body} position={[34, 0, 0]} rotation={UPRIGHT}>{look}</mesh>
      <mesh position={[7, 0, -7]} rotation={UPRIGHT} scale={[1, 1, 0.8]}>
        <cylinderGeometry args={[8, 0.5, 14, 20, 1, true]} />
        {look}
      </mesh>
      <mesh geometry={handle}>{look}</mesh>
    </>
  )
}

/** An air blow gun, by the tip of its rubber nozzle, pointing up. */
function BlowGun({ opacity }: { opacity: number }) {
  const hose = useMade(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[66, -84], [84, -88], [104, -98], [128, -101], [170, -101]].map(([x, z]) => new THREE.Vector3(x, 0, z))), 40, 4.5, 12), [])
  return (
    <>
      <Bar from={-20} to={3} r0={11} r1={5}><Look color="#1f2937" opacity={opacity} rough={0.9} /></Bar>
      <Bar from={-48} to={-20} r0={4}><Look color="#d1d5db" opacity={opacity} rough={0.3} metal={0.5} /></Bar>
      <Bar from={-54} to={-48} r0={9} r1={5}><Look color="#9ca3af" opacity={opacity} rough={0.4} metal={0.4} /></Bar>
      <Bar from={-94} to={-54} r0={10}><Look color="#dc7a1c" opacity={opacity} /></Bar>
      <group position={[36, 0, -81]} rotation={[0, 1.67, 0]}>
        <mesh rotation={UPRIGHT} scale={[1, 1, 0.8]}>
          <capsuleGeometry args={[9, 48, 8, 20]} />
          <Look color="#dc7a1c" opacity={opacity} />
        </mesh>
      </group>
      <mesh position={[24, 0, -63]} rotation={[0, 0.5, 0]}>
        <boxGeometry args={[24, 7, 5]} />
        <Look color="#374151" opacity={opacity} />
      </mesh>
      <mesh geometry={hose}><Look color="#2563eb" opacity={opacity} /></mesh>
    </>
  )
}

/** A flat rasp, by the middle of its underside, with its handle towards -y. */
function Rasp({ opacity }: { opacity: number }) {
  return (
    <>
      <mesh position={[0, 0, 2.5]}>
        <boxGeometry args={[27, 116, 5]} />
        <Look color="#8b949e" opacity={opacity} rough={0.45} metal={0.45} />
      </mesh>
      {Array.from({ length: 15 }, (_, i) => (
        <mesh key={i} position={[0, -49 + i * 7, 5.2]} rotation={[0, 0, i % 2 ? 0.35 : -0.35]}>
          <boxGeometry args={[23, 1.6, 0.8]} />
          <Look color="#3f4650" opacity={opacity} />
        </mesh>
      ))}
      <group position={[0, -58, 4]} rotation={[-0.2, 0, 0]}>
        <mesh position={[0, -8, 1]}>
          <cylinderGeometry args={[6, 6.5, 14, 20]} />
          <Look color="#d1a54a" opacity={opacity} rough={0.35} metal={0.4} />
        </mesh>
        <mesh position={[0, -43, 1]}>
          <capsuleGeometry args={[8.5, 44, 8, 20]} />
          <Look color="#a8703c" opacity={opacity} />
        </mesh>
      </group>
    </>
  )
}

/** A potter's rib, by the middle of its straight edge, which runs along x. */
function Rib({ opacity }: { opacity: number }) {
  const plate = useMade(() => {
    const s = new THREE.Shape()
    s.moveTo(-15, 0)
    s.lineTo(15, 0)
    s.bezierCurveTo(21, 14, 19, 38, 8, 41)
    s.bezierCurveTo(3, 42, 3, 36, 0, 36)
    s.bezierCurveTo(-3, 36, -3, 42, -8, 41)
    s.bezierCurveTo(-19, 38, -21, 14, -15, 0)
    return new THREE.ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: true, bevelSize: 0.7, bevelThickness: 0.7, bevelSegments: 2, curveSegments: 20 })
  }, [])
  return (
    <mesh geometry={plate} position={[0, 0.8, 0.7]} rotation={UPRIGHT}>
      <Look color="#c58b4e" opacity={opacity} />
    </mesh>
  )
}

/** A tub to catch the slip, standing on z = 0, with liquid up to `level`. */
function Tub({ radius, level, liquid, opacity }: { radius: number; level: number; liquid: string; opacity: number }) {
  const shell = useMade(() => new THREE.LatheGeometry([[0, 0], [radius - 7, 0], [radius - 5, 1.5], [radius, 32], [radius + 2, 33], [radius - 2.5, 33], [radius - 8, 3], [0, 3]].map(([r, y]) => new THREE.Vector2(r, y)), 56), [radius])
  return (
    <>
      <mesh geometry={shell} rotation={UPRIGHT}><Look color="#64748b" opacity={opacity} /></mesh>
      {level > 3.2 && (
        <mesh position={[0, 0, level]}>
          <circleGeometry args={[radius - 8 + ((level - 3) * 5.5) / 30, 56]} />
          <Look color={liquid} opacity={opacity} rough={0.35} />
        </mesh>
      )}
    </>
  )
}

/** Something running: a tube along a path, from `radius[0]` thick at its start to `radius[1]` at its end, with round ends. */
function Stream({ path, radius: [from, to], color }: { path: [number, number, number][]; radius: [number, number]; color: string }) {
  const g = useMade(() => {
    const points = path.map((p) => new THREE.Vector3(...p))
    const around = 14
    // Round caps: extra rings that shrink to a point beyond each end.
    const rings: { at: THREE.Vector3; r: number }[] = []
    const n = points.length
    const lead = (i: number, j: number) => points[i].clone().sub(points[j]).normalize()
    const [back, on] = [lead(0, 1), lead(n - 1, n - 2)]
    for (const a of [90, 60, 30]) rings.push({ at: points[0].clone().addScaledVector(back, from * Math.sin((a * Math.PI) / 180)), r: from * Math.cos((a * Math.PI) / 180) })
    points.forEach((at, i) => rings.push({ at, r: from + ((to - from) * i) / (n - 1) }))
    for (const a of [30, 60, 90]) rings.push({ at: points[n - 1].clone().addScaledVector(on, to * Math.sin((a * Math.PI) / 180)), r: to * Math.cos((a * Math.PI) / 180) })
    const positions = new Float32Array(rings.length * around * 3)
    const index: number[] = []
    // The path stays in one upright plane, so its sideways direction never changes.
    const flat = points[n - 1].clone().sub(points[0]).setZ(0)
    const across = flat.length() > 1e-6 ? new THREE.Vector3(-flat.y, flat.x, 0).normalize() : new THREE.Vector3(0, 1, 0)
    rings.forEach(({ at, r }, i) => {
      const [a, b] = [rings[Math.max(0, i - 1)].at, rings[Math.min(rings.length - 1, i + 1)].at]
      const up = b.clone().sub(a).normalize().cross(across)
      for (let k = 0; k < around; k++) {
        const q = (2 * Math.PI * k) / around
        const p = at.clone().addScaledVector(across, r * Math.cos(q)).addScaledVector(up, r * Math.sin(q))
        positions.set([p.x, p.y, p.z], (i * around + k) * 3)
        if (i > 0) {
          const [c, d] = [(i - 1) * around + k, (i - 1) * around + ((k + 1) % around)]
          index.push(c, d, c + around, d, d + around, c + around)
        }
      }
    })
    const made = new THREE.BufferGeometry()
    made.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    made.setIndex(index)
    made.computeVertexNormals()
    return made
  }, [path, from, to])
  return (
    <mesh geometry={g}>
      <Look color={color} opacity={1} rough={0.35} />
    </mesh>
  )
}

export function ExtraMesh({ extra: x }: { extra: Extra }) {
  if (x.kind === 'stream') return <Stream path={x.path} radius={x.radius} color={x.color} />
  if (x.opacity < 0.01) return null
  if (x.kind === 'ball')
    return (
      <mesh position={x.at} scale={x.radius}>
        <sphereGeometry args={[1, 16, 12]} />
        <Look color={x.color} opacity={x.opacity} />
      </mesh>
    )
  return (
    <group position={x.at} quaternion={x.turn} scale={x.scale ?? 1}>
      {x.kind === 'jug' && <Jug opacity={x.opacity} />}
      {x.kind === 'gun' && <BlowGun opacity={x.opacity} />}
      {x.kind === 'rasp' && <Rasp opacity={x.opacity} />}
      {x.kind === 'rib' && <Rib opacity={x.opacity} />}
      {x.kind === 'tub' && <Tub radius={x.radius} level={x.level} liquid={x.liquid} opacity={x.opacity} />}
    </group>
  )
}
