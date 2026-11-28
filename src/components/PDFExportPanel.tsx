import { useEffect, useRef } from 'react'
import { ArrowDownToLine, FileText, LoaderCircle, X } from 'lucide-react'
import type { PdfExportSettings } from '../export/pdfGenerator'

interface PDFExportPanelProps {
  settings: PdfExportSettings
  busy: boolean
  error: string | null
  onChange: (settings: PdfExportSettings) => void
  onClose: () => void
  onExport: () => void
}

export function PDFExportPanel({ settings, busy, error, onChange, onClose, onExport }: PDFExportPanelProps) {
  const panelRef = useRef<HTMLElement>(null)
  const busyRef = useRef(busy)
  const closeRef = useRef(onClose)
  busyRef.current = busy
  closeRef.current = onClose
  const update = (changes: Partial<PdfExportSettings>) => onChange({ ...settings, ...changes })

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const panel = panelRef.current
    panel?.querySelector<HTMLElement>('input:not([type="radio"]), select, button')?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) {
        event.preventDefault()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab' || !panel) return
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'))
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previous?.isConnected) previous.focus()
    }
  }, [])

  return (
    <div className="export-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
      <section ref={panelRef} className="export-panel" role="dialog" aria-modal="true" aria-labelledby="export-title" aria-describedby="export-description">
        <header className="export-panel-header"><span className="export-panel-icon"><FileText size={19} /></span><div><p className="overline">LOCAL DOCUMENT</p><h2 id="export-title">Export assignment</h2></div><button type="button" className="icon-button export-close" onClick={onClose} disabled={busy} aria-label="Close export settings"><X size={17} /></button></header>
        <p id="export-description" className="export-description">Create a print-ready PDF from your current page design. Your document stays on this device.</p>

        <label className="export-field"><span>PDF filename</span><input value={settings.filename} onChange={(event) => update({ filename: event.target.value })} maxLength={100} /></label>

        <div className="export-two-column"><label className="export-field"><span>Paper size</span><select value={settings.paperSize} onChange={(event) => update({ paperSize: event.target.value as PdfExportSettings['paperSize'] })}>{settings.paperSize === 'custom' && <option value="custom">Custom</option>}<option value="a4">A4</option><option value="a5">A5</option><option value="letter">Letter</option></select></label><label className="export-field"><span>Orientation</span><select value={settings.orientation} onChange={(event) => update({ orientation: event.target.value as PdfExportSettings['orientation'] })}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label></div>

        <p className="export-quality-label">High Quality</p>

        <fieldset className="export-fieldset page-selection"><legend>Pages to export</legend><label className="page-selection-option"><input type="radio" name="page-selection" checked={settings.pageSelection === 'all'} onChange={() => update({ pageSelection: 'all' })} /><span>All pages</span></label><label className="page-selection-option"><input type="radio" name="page-selection" checked={settings.pageSelection === 'selected'} onChange={() => update({ pageSelection: 'selected' })} /><span>Select pages</span></label>{settings.pageSelection === 'selected' && <label className="export-field page-range-field"><span>Page numbers or ranges</span><input value={settings.pageRange} onChange={(event) => update({ pageRange: event.target.value })} placeholder="1, 3-5" /><small>Example: 1, 3-5 exports pages 1, 3, 4, and 5.</small></label>}</fieldset>

        {busy && <div className="export-progress" role="status"><div className="export-progress-label"><LoaderCircle size={14} className="spin-icon" /><span>Preparing PDF…</span></div><div className="export-progress-track"><span /></div></div>}
        {error && <div className="export-error" role="alert">{error}</div>}

        <footer className="export-panel-footer"><button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancel</button><button type="button" className="primary-button" onClick={onExport} disabled={busy}>{busy ? <><LoaderCircle size={15} className="spin-icon" /> Preparing PDF</> : <><ArrowDownToLine size={15} /> Download PDF</>}</button></footer>
      </section>
    </div>
  )
}
