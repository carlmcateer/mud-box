import type { MouldResult, Project } from '../core/types'
import { processPainter } from '../ui/guidePictures'
import { safeName } from './session'
import { fileStamp } from './stl'

/** 9:16 for Reels, TikTok, Shorts and Stories. */
const VIDEO_W = 1080
const VIDEO_H = 1920
const FPS = 30
const BG = '#0b0b0d'
/** How much faster than in the app it plays, so that the whole job fits in under a minute, and how long it holds the pot at the end, s. */
const SPEED = 1.8
const HOLD = 1.5
const REPO_URL = 'github.com/carlmcateer/mud-box'
const BYLINE = 'Made with Mud Box by batchsizezero.com'

/** The batchsizezero logo, its navy recoloured to near-white so it reads on the dark video. */
async function loadLogo(): Promise<HTMLImageElement | null> {
  try {
    const svg = await (await fetch(`${import.meta.env.BASE_URL}brand/bsz-logo.svg`)).text()
    const img = new Image()
    img.src = URL.createObjectURL(new Blob([svg.replace(/#023047/gi, '#f5f5f4')], { type: 'image/svg+xml' }))
    await img.decode()
    return img
  } catch {
    return null
  }
}

function drawWatermark(ctx: CanvasRenderingContext2D, name: string, stage: string, logo: HTMLImageElement | null) {
  const [W, H] = [VIDEO_W, VIDEO_H]
  const font = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
  // Soft fade behind the bottom band so the text reads over the mould.
  const g = ctx.createLinearGradient(0, H - 420, 0, H)
  g.addColorStop(0, 'rgba(11,11,13,0)')
  g.addColorStop(1, 'rgba(11,11,13,0.85)')
  ctx.fillStyle = g
  ctx.fillRect(0, H - 420, W, 420)
  // And behind the step's name, which the clips pass on their way up.
  const above = ctx.createLinearGradient(0, 0, 0, 260)
  above.addColorStop(0, 'rgba(11,11,13,0.85)')
  above.addColorStop(1, 'rgba(11,11,13,0)')
  ctx.fillStyle = above
  ctx.fillRect(0, 0, W, 260)

  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = 'rgba(245,245,244,0.9)'
  ctx.font = `500 40px ${font}`
  ctx.fillText(stage, 72, 130, W - 144)

  // The design's name, then a small credit for the tool (not the design) and the project's link.
  const size = 76
  const x0 = 64
  const yBase = H - 120
  if (logo) ctx.drawImage(logo, x0, yBase - size + 16, size, size)
  const tx = logo ? x0 + size + 26 : x0
  ctx.fillStyle = '#f5f5f4'
  ctx.font = `600 34px ${font}`
  ctx.fillText(name, tx, yBase - 34, W - tx - 60)
  ctx.fillStyle = '#6bb8dc'
  ctx.font = `500 24px ${font}`
  ctx.fillText(BYLINE, tx, yBase - 2)
  ctx.fillStyle = 'rgba(245,245,244,0.6)'
  ctx.font = `400 21px ${font}`
  ctx.fillText(REPO_URL, tx, yBase + 28)
}

export class VideoUnsupportedError extends Error {}

/**
 * The whole step-by-step animation as a 1080 × 1920 MP4 (H.264), watermarked, frame by frame, so it is smooth on any
 * machine. Everything happens in the browser. Progress goes from 0 to 1; abort the signal to stop.
 */
export async function renderProcessVideo(project: Project, result: MouldResult, wall: number, rim: number, onProgress: (f: number) => void, signal: AbortSignal, now = new Date()): Promise<File> {
  const mb = await import('mediabunny')
  if (typeof VideoEncoder === 'undefined' || !(await mb.canEncodeVideo('avc', { width: VIDEO_W, height: VIDEO_H }))) throw new VideoUnsupportedError('This browser cannot encode MP4 video. Try Chrome, Edge or Safari.')

  const canvas = document.createElement('canvas')
  canvas.width = VIDEO_W
  canvas.height = VIDEO_H
  const ctx = canvas.getContext('2d')!
  const logo = await loadLogo()
  const name = project.name.trim() || 'Untitled mould'
  const painter = await processPainter(project, result, wall, rim, { width: VIDEO_W, height: VIDEO_H, background: BG })
  const { steps, duration } = painter.process

  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() })
  const source = new mb.CanvasSource(canvas, { codec: 'avc', bitrate: 6_000_000, keyFrameInterval: 2 })
  output.addVideoTrack(source, { frameRate: FPS })
  try {
    await output.start()
    const moving = Math.round(((duration / 1000) * FPS) / SPEED)
    const frames = moving + Math.round(HOLD * FPS)
    for (let i = 0; i < frames; i++) {
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
      const t = Math.min(1, i / (moving - 1))
      if (i < moving) await painter.paint(t)
      ctx.drawImage(painter.canvas, 0, 0, VIDEO_W, VIDEO_H)
      drawWatermark(ctx, name, steps[Math.max(0, steps.findLastIndex((s) => t >= s.from - 1e-9))].label, logo)
      await source.add(i / FPS, 1 / FPS)
      if (i % 6 === 0) {
        onProgress(i / frames)
        await new Promise((r) => setTimeout(r, 0)) // let the progress bar paint
      }
    }
    await output.finalize()
    onProgress(1)
    return new File([output.target.buffer!], `mudbox_${safeName(project.name)}_video_${fileStamp(now)}.mp4`, { type: 'video/mp4' })
  } catch (e) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {})
    throw e
  } finally {
    painter.free()
    if (logo) URL.revokeObjectURL(logo.src)
  }
}
