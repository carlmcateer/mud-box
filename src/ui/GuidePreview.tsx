import { Download, ExternalLink, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MouldResult } from '../core/types'
import { useStore } from '../state/store'
import { Button } from './controls'
import { downloadGuide, guideFor, type Guide } from './downloads'

/** Browsers on phones and tablets show only a PDF's first page inside a page, or nothing, so it opens in a tab there. */
const READS_PDFS = () => navigator.pdfViewerEnabled !== false && window.matchMedia('(any-pointer: fine)').matches

/** The PDF guide in a window over the app, to read before you download it. */
export function GuidePreview({ result, onClose }: { result: MouldResult; onClose: () => void }) {
  const [guide, setGuide] = useState<(Guide & { url: string }) | null>(null)
  const [error, setError] = useState('')
  const [inPage] = useState(READS_PDFS)
  useEffect(() => {
    let [gone, url] = [false, '']
    const { project, pieceWall, pieceRim } = useStore.getState()
    guideFor(project, result, pieceWall, pieceRim).then(
      (made) => {
        if (gone) return
        url = URL.createObjectURL(new File([made.pdf], made.name, { type: 'application/pdf' }))
        setGuide({ ...made, url })
      },
      (e) => !gone && setError(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      gone = true
      URL.revokeObjectURL(url)
    }
  }, [result])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-3 backdrop-blur-[2px]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Guide to your mould" className="flex h-full max-h-[1100px] w-full max-w-[860px] flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <div className="min-w-0 flex-1 truncate text-[13px] font-semibold">Guide to your mould</div>
          <Button variant="primary" disabled={!guide} onClick={() => guide && downloadGuide(guide)}>
            <Download size={14} /> Download
          </Button>
          <Button variant="ghost" title="Close" onClick={onClose}>
            <X size={16} />
          </Button>
        </div>
        {guide && inPage ? (
          <iframe title="Guide to your mould" src={`${guide.url}#navpanes=0&view=FitH`} className="min-h-0 w-full flex-1 bg-panel-2" />
        ) : (
          <div className="grid min-h-0 flex-1 place-items-center p-6 text-center text-xs text-muted" role="status">
            {error ? (
              <span className="text-danger">Couldn’t make your guide: {error}</span>
            ) : guide ? (
              <a href={guide.url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-sm font-medium text-accent hover:underline">
                <ExternalLink size={15} /> Open the guide in a new tab
              </a>
            ) : (
              'Making your guide. This takes a few seconds…'
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
