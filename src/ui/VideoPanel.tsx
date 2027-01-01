import { Download, Film, Loader2, Share2, X as Close } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { MouldResult } from '../core/types'
import { inMegabytes, VIDEO_SIZES, type VideoSizeId } from '../core/videoSizes'
import { useStore } from '../state/store'
import { Button, Hint, Row, Segmented } from './controls'
import { downloadBlob } from './downloads'

/** The live app, also from the preview site. */
const APP_URL = 'https://carlmcateer.github.io/mud-box/'
const SIZES = (Object.keys(VIDEO_SIZES) as VideoSizeId[]).map((value) => ({ value, label: VIDEO_SIZES[value].label }))

type Job = { state: 'idle' } | { state: 'rendering'; progress: number } | { state: 'done'; file: File; url: string; size: VideoSizeId }

/** Review → Present: the step-by-step animation as a 9:16 social video, to download or share. The same as Mud Wire's. */
export function VideoPanel({ result, ready }: { result: MouldResult | null; ready: boolean }) {
  const project = useStore((s) => s.project)
  const wall = useStore((s) => s.pieceWall)
  const rim = useStore((s) => s.pieceRim)
  const size = useStore((s) => s.videoSize)
  const { notify, setVideoSize } = useStore.getState()
  const [job, setJob] = useState<Job>({ state: 'idle' })
  const abort = useRef<AbortController | null>(null)
  const name = project.name.trim() || 'Untitled mould'
  const caption = `${name}, a slip-casting mould made with Mud Box by batchsizezero.com`

  // A new design makes the last video stale, so stop or drop it.
  useEffect(() => {
    abort.current?.abort()
    setJob({ state: 'idle' })
  }, [project, result, wall, rim])
  useEffect(() => () => abort.current?.abort(), [])
  const url = job.state === 'done' ? job.url : null
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])

  const make = async () => {
    if (!result) return
    const ac = new AbortController()
    abort.current = ac
    setJob({ state: 'rendering', progress: 0 })
    try {
      const { renderProcessVideo } = await import('../io/video')
      const file = await renderProcessVideo(project, result, wall, rim, size, (progress) => !ac.signal.aborted && setJob({ state: 'rendering', progress }), ac.signal)
      if (!ac.signal.aborted) setJob({ state: 'done', file, url: URL.createObjectURL(file), size })
    } catch (err) {
      // A newer one may have started since this was stopped.
      if (abort.current === ac) setJob({ state: 'idle' })
      if (!ac.signal.aborted) notify({ kind: 'error', text: `Couldn’t make the video: ${err instanceof Error ? err.message : err}` })
    }
  }

  const file = job.state === 'done' ? job.file : null
  const canShareFile = !!file && !!navigator.canShare?.({ files: [file] })
  const share = async () => {
    if (!file) return
    try {
      await navigator.share({ files: [file], title: name, text: `${caption} ${APP_URL}` })
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) notify({ kind: 'error', text: 'Sharing didn’t work. Download the video instead.' })
    }
  }
  const enc = encodeURIComponent
  const links = [
    { label: 'X', href: `https://x.com/intent/post?text=${enc(caption)}&url=${enc(APP_URL)}` },
    { label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(APP_URL)}` },
    { label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${enc(APP_URL)}` },
    { label: 'Bluesky', href: `https://bsky.app/intent/compose?text=${enc(`${caption} ${APP_URL}`)}` },
  ]

  if (job.state === 'rendering')
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-muted">
          <span className="flex items-center gap-1.5 tabular-nums">
            <Loader2 size={12} className="animate-spin" /> Rendering video… {Math.round(job.progress * 100)}%
          </span>
          <button type="button" className="flex items-center gap-0.5 hover:text-fg" onClick={() => abort.current?.abort()}>
            <Close size={12} /> Cancel
          </button>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${job.progress * 100}%` }} />
        </div>
        <Hint>Keep this tab open and in front until it is done.</Hint>
      </div>
    )

  const { width, height, limit } = VIDEO_SIZES[size]
  const picker = (
    <Row label="Size" help="review.videoSize">
      <Segmented size="sm" value={size} onChange={setVideoSize} options={SIZES} />
    </Row>
  )

  if (job.state === 'done')
    return (
      <div className="space-y-2">
        <div className="flex gap-2.5">
          <video src={job.url} className="aspect-[9/16] w-16 shrink-0 rounded-md border border-line bg-black object-cover" autoPlay muted loop playsInline />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Button className="w-full" variant="primary" help="review.video" onClick={() => downloadBlob(job.file, job.file.name)}>
              <Download size={14} /> Download ({inMegabytes(job.file.size)})
            </Button>
            {canShareFile && (
              <Button className="w-full" onClick={share} help="review.share">
                <Share2 size={14} /> Share…
              </Button>
            )}
            <button type="button" className="text-left text-[11px] text-muted underline hover:text-fg" onClick={make}>
              {size === job.size ? 'Render again' : `Render again in ${VIDEO_SIZES[size].label} size`}
            </button>
          </div>
        </div>
        {picker}
        {!canShareFile && (
          <div>
            <div className="mb-1 text-[11px] text-muted">Post the link. The video downloads too, so you can attach it:</div>
            <div className="flex flex-wrap gap-1.5">
              {links.map((l) => (
                <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" onClick={() => downloadBlob(job.file, job.file.name)} className="rounded-md border border-line px-2 py-1 text-xs hover:border-accent hover:text-accent">
                  {l.label}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    )

  return (
    <>
      {picker}
      <Button className="w-full" disabled={!ready} onClick={make} help="review.video">
        <Film size={14} /> Make video (9:16)
      </Button>
      <Hint>The whole job, step by step, as a {width} × {height} MP4 {limit === null ? 'for Reels, TikTok and Shorts' : `under ${limit} MB, ${size === 'email' ? 'small enough to email' : 'for messages and slow connections'}`}, with your design’s name, the batchsizezero logo and the project link.</Hint>
    </>
  )
}
