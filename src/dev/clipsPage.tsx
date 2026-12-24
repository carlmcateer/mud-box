import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CLIP_H, CLIP_W, renderClips, renderProcess, type RenderedClip } from '../help/clipRender'
import { CLIPS, OVERVIEW, OVERVIEW_CHIPS, PROCESS_CLIPS } from '../help/clipSpecs'

/**
 * Dev only (npm run dev → /clips.html): renders the help clips and saves them to public/help/clips/ through the
 * dev server. ?only=<id> renders one; ?auto=1 starts straight away.
 */

const JOBS: { id: string; run: () => Promise<RenderedClip> }[] = [
  ...CLIPS.map((c) => ({ id: c.id as string, run: () => renderClips([c]) })),
  ...PROCESS_CLIPS.map((c) => ({ id: c.id, run: () => renderProcess(c) })),
  // The welcome screen's overview, larger than a help clip.
  { id: 'welcome.overview', run: () => renderClips(OVERVIEW, { width: 768, height: 432, bitrate: 1_000_000, chips: OVERVIEW_CHIPS, once: true, poster: [3, 0.5] }) },
]

async function save(id: string, clip: RenderedClip) {
  for (const [ext, blob] of [['mp4', clip.mp4], ['jpg', clip.jpg]] as const) {
    const r = await fetch(`/__clips/${id}.${ext}`, { method: 'POST', body: blob })
    if (!r.ok) throw new Error(`save ${id}.${ext}: ${r.status}`)
  }
}

function Page() {
  const q = new URLSearchParams(location.search)
  const only = q.get('only')
  const jobs = only ? JOBS.filter((j) => only.split(',').includes(j.id)) : JOBS
  const [state, setState] = useState<Record<string, { url?: string; kb?: number; err?: string; busy?: boolean }>>({})
  const [done, setDone] = useState(false)

  const runAll = async () => {
    setDone(false)
    for (const j of jobs) {
      setState((s) => ({ ...s, [j.id]: { busy: true } }))
      try {
        const clip = await j.run()
        await save(j.id, clip)
        setState((s) => ({ ...s, [j.id]: { url: URL.createObjectURL(clip.mp4), kb: Math.round(clip.mp4.size / 1024) } }))
      } catch (e) {
        console.error(j.id, e)
        setState((s) => ({ ...s, [j.id]: { err: String(e) } }))
      }
    }
    setDone(true)
  }
  if (q.get('auto') && !Object.keys(state).length) queueMicrotask(runAll)

  return (
    <div style={{ padding: 20 }}>
      <h1 style={{ fontSize: 16 }}>Help clips ({jobs.length})</h1>
      <button onClick={runAll} style={{ padding: '6px 12px' }}>Render {only ? 'selected' : 'all'} and save</button>
      <span id="status" style={{ marginLeft: 12 }}>{done ? 'done' : ''}</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 16 }}>
        {jobs.map((j) => {
          const s = state[j.id] ?? {}
          return (
            <figure key={j.id} style={{ margin: 0, width: CLIP_W / 2 }}>
              <div style={{ width: CLIP_W / 2, height: CLIP_H / 2, background: '#000', borderRadius: 6, overflow: 'hidden' }}>
                {s.url && <video src={s.url} autoPlay muted loop playsInline width={CLIP_W / 2} height={CLIP_H / 2} />}
              </div>
              <figcaption style={{ fontSize: 11, marginTop: 4, color: s.err ? '#f87171' : '#a8a29e' }}>
                {j.id} {s.busy ? '…' : s.kb ? `· ${s.kb} KB` : ''} {s.err ?? ''}
              </figcaption>
            </figure>
          )
        })}
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Page />)
