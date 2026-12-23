// Adapted from Mud Wire (src/io/textureImage.ts there).
import type { TextureImage } from '../core/types'

/** Longest side of a stored picture, px: finer than plaster shows. */
const MAX_SIDE = 256
export const TEXTURE_IMAGE_ACCEPT = '.png,.jpg,.jpeg,.bmp,image/png,image/jpeg,image/bmp'

/** Reads a picture, shrinks it, and keeps it as one grey byte per pixel. Transparent counts as white. */
export async function loadTextureImage(file: File): Promise<TextureImage> {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error(`Couldn’t read “${file.name}” as a picture. Use PNG, JPG or BMP.`)
  })
  const k = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height))
  const [width, height] = [Math.max(2, Math.round(picture.width * k)), Math.max(2, Math.round(picture.height * k))]
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(picture, 0, 0, width, height)
  picture.close()
  const { data } = ctx.getImageData(0, 0, width, height)
  let bytes = ''
  for (let i = 0; i < data.length; i += 4) bytes += String.fromCharCode(Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]))
  return { name: file.name, width, height, data: btoa(bytes) }
}

/** The stored picture as a data URL, for a thumbnail. */
export function textureImageUrl({ width, height, data }: TextureImage): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const out = ctx.createImageData(width, height)
  const bytes = atob(data)
  for (let i = 0; i < width * height; i++) out.data.set([bytes.charCodeAt(i), bytes.charCodeAt(i), bytes.charCodeAt(i), 255], i * 4)
  ctx.putImageData(out, 0, 0)
  return canvas.toDataURL()
}
