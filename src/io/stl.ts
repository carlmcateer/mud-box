/** Binary STL from indexed triangles (x, y, z per vertex, mm, Z up). Copied from Mud Wire's src/io/exports.ts. */
export function writeBinaryStl(pos: ArrayLike<number>, index: ArrayLike<number>, header = 'Mud Box'): Uint8Array {
  const tris = Math.floor(index.length / 3)
  const buf = new ArrayBuffer(84 + tris * 50)
  const bytes = new Uint8Array(buf)
  const dv = new DataView(buf)
  for (let i = 0; i < Math.min(header.length, 80); i++) bytes[i] = header.charCodeAt(i) & 0x7f
  dv.setUint32(80, tris, true)
  let o = 84
  for (let t = 0; t < tris; t++) {
    const a = index[t * 3] * 3
    const b = index[t * 3 + 1] * 3
    const c = index[t * 3 + 2] * 3
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2]
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1
    nx /= l
    ny /= l
    nz /= l
    for (const v of [nx, ny, nz]) {
      dv.setFloat32(o, v, true)
      o += 4
    }
    for (const p of [a, b, c])
      for (let k = 0; k < 3; k++) {
        dv.setFloat32(o, pos[p + k], true)
        o += 4
      }
    o += 2 // attribute byte count
  }
  return bytes
}

/** YYYYMMDD_HHMMSS, local time. */
export function fileStamp(date = new Date()): string {
  const p = (n: number) => n.toString().padStart(2, '0')
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}_${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
}

/**
 * `mudbox_<piece>[_x<count>]_YYYYMMDD_HHMMSS.stl`: no spaces or brackets, so every slicer and printer accepts it.
 * The count says how many to print.
 */
export function pieceFileName(piece: string, count: number, date = new Date()): string {
  return `mudbox_${piece}${count > 1 ? `_x${count}` : ''}_${fileStamp(date)}.stl`
}
