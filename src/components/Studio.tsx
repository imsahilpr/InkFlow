import { useReducer, useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, ArrowDownToLine, ChevronDown, Moon, PenLine, Save, Settings2, Shuffle, Sun, X } from 'lucide-react'
import { CanvasHandwritingPreview } from './CanvasHandwritingPreview'
import { GeneratedImagesGallery } from './GeneratedImagesGallery'
import { PDFExportPanel } from './PDFExportPanel'
import { downloadPdf, generateAssignmentPdf, getExportDimensions, normalizePdfFilename } from '../export/pdfGenerator'
import type { PdfExportSettings } from '../export/pdfGenerator'
import { generateAssignmentImages } from '../export/imageGenerator'
import { selectGeneratedPages } from '../export/imageGenerator'
import type { ImageExportSettings } from '../export/imageGenerator'
import { createImagesZip, downloadZip } from '../export/imageZip'
import { hasCurrentImagePreview, imageGenerationKey, imageOutputReducer, initialImageOutputState } from '../export/imageOutput'
import { paperStyleForType, paperTypeFromLegacyStyle, type Assignment, type HandwritingFont, type HandwritingRealismLevel, type PageMargins, type PaperType, type TextAlignment, type PersonalGlyph } from '../types'

interface StudioProps {
  assignment: Assignment
  fonts: HandwritingFont[]
  personalGlyphs: PersonalGlyph[]
  saving: boolean
  darkMode: boolean
  onChange: (assignment: Assignment) => void
  onSave: () => void
  onBack: () => void
  onOpenFonts: () => void
  onOpenHandwriting: () => void
  onOpenSettings: () => void
  onToggleTheme: () => void
  onNotify: (message: string, error: boolean) => void
}

const paperNames: Record<PaperType, string> = { 'classic-ruled': 'Classic Ruled', 'assignment-sheet': 'Assignment Sheet', plain: 'Plain', graph: 'Graph', dotted: 'Dotted' }
const paperSizes = [
  { label: 'A4', width: 210, height: 297 },
  { label: 'A5', width: 148, height: 210 },
  { label: 'Letter', width: 215.9, height: 279.4 },
]
const realismOptions: Array<{ value: HandwritingRealismLevel; label: string }> = [
  { value: 'minimal', label: 'Minimal' }, { value: 'natural', label: 'Natural' }, { value: 'high', label: 'High' },
]
const alignmentOptions: Array<{ value: TextAlignment; label: string; Icon: typeof AlignLeft }> = [
  { value: 'left', label: 'Align left', Icon: AlignLeft },
  { value: 'center', label: 'Align center', Icon: AlignCenter },
  { value: 'right', label: 'Align right', Icon: AlignRight },
]

function createRandomSeed() { return crypto.getRandomValues(new Uint32Array(1))[0] }
function selectedPaperSize(assignment: Assignment) {
  return paperSizes.find((size) => Math.abs(size.width - assignment.paperDimensions.width) < 0.2 && Math.abs(size.height - assignment.paperDimensions.height) < 0.2)?.label ?? 'custom'
}
function exportPaperSize(assignment: Assignment): PdfExportSettings['paperSize'] {
  const selected = selectedPaperSize(assignment)
  return selected === 'a5' ? 'a5' : selected === 'letter' ? 'letter' : selected === 'custom' ? 'custom' : 'a4'
}
function exportOrientation(assignment: Assignment): PdfExportSettings['orientation'] {
  return assignment.paperDimensions.width > assignment.paperDimensions.height ? 'landscape' : 'portrait'
}
function compressPageNumbers(pageNumbers: number[]) {
  const sorted = [...new Set(pageNumbers)].sort((a, b) => a - b)
  const ranges: string[] = []
  for (let index = 0; index < sorted.length;) {
    const start = sorted[index]
    let end = start
    while (sorted[index + 1] === end + 1) { index += 1; end = sorted[index] }
    ranges.push(start === end ? String(start) : `${start}-${end}`)
    index += 1
  }
  return ranges.join(', ')
}

export function Studio({ assignment, fonts, personalGlyphs, saving, darkMode, onChange, onSave, onBack, onOpenFonts, onOpenHandwriting, onOpenSettings, onToggleTheme, onNotify }: StudioProps) {
  const update = (changes: Partial<Assignment>) => onChange({ ...assignment, ...changes })
  const updateMargin = (key: keyof PageMargins, value: number) => update({ margins: { ...assignment.margins, [key]: value } })
  const selectedFont = fonts.find((font) => font.id === assignment.handwritingFontId)
  const [exportOpen, setExportOpen] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [imageDialogOpen, setImageDialogOpen] = useState(false)
  const [imageOutput, dispatchImageOutput] = useReducer(imageOutputReducer, initialImageOutputState)
  const [zipBusy, setZipBusy] = useState(false)
  const [imageSettings, setImageSettings] = useState<ImageExportSettings>({ format: 'png' })
  const generatedImages = imageOutput.pages
  const selectedImagePages = imageOutput.selectedPageNumbers
  const imageBusy = imageOutput.busy
  const imageError = imageOutput.error || null
  const [exportSettings, setExportSettings] = useState<PdfExportSettings>({
    paperSize: exportPaperSize(assignment), orientation: exportOrientation(assignment), pageSelection: 'all', pageRange: '1', filename: normalizePdfFilename('', assignment.title),
  })

  const updatePdfSettings = (next: PdfExportSettings) => {
    setExportSettings(next)
    let dimensions = next.paperSize === 'custom'
      ? { ...assignment.paperDimensions }
      : getExportDimensions(next.paperSize, next.orientation)
    if (next.paperSize === 'custom' && exportOrientation(assignment) !== next.orientation) {
      dimensions = { width: dimensions.height, height: dimensions.width, unit: 'mm' }
    }
    if (assignment.paperDimensions.width !== dimensions.width || assignment.paperDimensions.height !== dimensions.height) {
      update({ paperDimensions: dimensions })
    }
  }

  const openExport = () => {
    setExportSettings((current) => ({ ...current, paperSize: exportPaperSize(assignment), orientation: exportOrientation(assignment), filename: normalizePdfFilename('', assignment.title) }))
    setExportError(null)
    setExportOpen(true)
  }

  const exportPdf = async () => {
    setExportBusy(true)
    setExportError(null)
    try {
      const blob = await generateAssignmentPdf(assignment, selectedFont, exportSettings)
      const filename = normalizePdfFilename(exportSettings.filename, assignment.title)
      downloadPdf(blob, filename)
      setExportOpen(false)
      onNotify('Download complete.', false)
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'InkFlow could not generate this PDF. Please try again.')
    } finally { setExportBusy(false) }
  }

  const generateImages = async (force = false) => {
    const generationKey = imageGenerationKey(assignment, selectedFont, imageSettings, personalGlyphs)
    if (!force && hasCurrentImagePreview(imageOutput, generationKey)) return
    dispatchImageOutput({ type: 'start' })
    try {
      const pages = await generateAssignmentImages(assignment, selectedFont, imageSettings)
      if (!pages.length) throw new Error('This assignment does not contain any pages to export.')
      dispatchImageOutput({ type: 'success', pages, generationKey })
      onNotify('Download complete.', false)
    } catch (error) {
      dispatchImageOutput({ type: 'failure', error: error instanceof Error ? error.message : 'InkFlow could not generate the page images. Try JPG format or a shorter assignment.' })
    }
  }

  const downloadImagesZip = async () => {
    const pages = selectGeneratedPages(generatedImages, selectedImagePages)
    if (!pages.length) return
    setZipBusy(true)
    dispatchImageOutput({ type: 'error', error: '' })
    try {
      const archive = await createImagesZip(pages)
      const name = (assignment.title.trim() || 'inkflow-assignment').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').trim() || 'inkflow-assignment'
      downloadZip(archive, `${name}-pages.zip`)
      onNotify('Download complete.', false)
    } catch (error) {
      dispatchImageOutput({ type: 'error', error: error instanceof Error ? error.message : 'InkFlow could not create the ZIP archive.' })
    } finally { setZipBusy(false) }
  }

  const openPdfExport = () => {
    setImageDialogOpen(false)
    const selected = selectGeneratedPages(generatedImages, selectedImagePages)
    if (generatedImages.length && selected.length > 0 && selected.length < generatedImages.length) {
      setExportSettings((current) => ({ ...current, pageSelection: 'selected', pageRange: compressPageNumbers(selected.map((page) => page.pageNumber)) }))
    } else if (generatedImages.length && selected.length === generatedImages.length) {
      setExportSettings((current) => ({ ...current, pageSelection: 'all' }))
    }
    openExport()
  }

  return (
    <div className="studio-page">
      <header className="studio-topbar">
        <button className="studio-brand" type="button" onClick={onBack} aria-label="Return to InkFlow workspace">
          <span className="studio-brand-mark"><PenLine size={16} /></span><span>inkflow<span className="brand-period">.</span></span>
        </button>
        <div className="studio-document-name" title={assignment.title || 'Untitled assignment'}>{assignment.title || 'Untitled assignment'}</div>
        <div className="studio-actions">
          <details className="studio-settings-menu">
            <summary aria-label="Settings and libraries" title="Settings"><Settings2 size={16} /><span>Settings</span></summary>
            <div className="studio-settings-popover">
              <button type="button" onClick={onOpenFonts}>Font library</button>
              <button type="button" onClick={onOpenHandwriting}>My Handwriting</button>
              <button type="button" onClick={onOpenSettings}>Backup & preferences</button>
            </div>
          </details>
          <button className="studio-icon-button theme-toggle" type="button" onClick={onToggleTheme} aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'} title={darkMode ? 'Light mode' : 'Dark mode'}>
            {darkMode ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button className="secondary-button export-trigger" type="button" onClick={() => { dispatchImageOutput({ type: 'error', error: '' }); setImageDialogOpen(true) }}><ArrowDownToLine size={14} /><span>Export</span></button>
          <button className="primary-button save-button" onClick={onSave} disabled={saving}>{saving ? <><span className="spinner" /> Saving</> : <><Save size={15} /><span>Save</span></>}</button>
        </div>
      </header>

      <main className="studio-workspace">
        <div className="writing-toolbar" aria-label="Writing controls">
          <label className="toolbar-control toolbar-font"><span>Font</span><select aria-label="Handwriting font" value={assignment.handwritingFontId ?? ''} onChange={(event) => update({ handwritingFontId: event.target.value || null })}>
            <option value="">System font</option>{fonts.map((font) => <option value={font.id} key={font.id}>{font.name}</option>)}
          </select></label>
          <label className="toolbar-control toolbar-size"><span>Size <output>{assignment.fontSize}px</output></span><input aria-label="Font size" type="range" min="12" max="30" value={assignment.fontSize} onChange={(event) => update({ fontSize: Number(event.target.value) })} /></label>
          <div className="toolbar-alignment" role="group" aria-label="Text alignment">{alignmentOptions.map(({ value, label, Icon }) => <button type="button" key={value} className={assignment.textAlignment === value ? 'active' : ''} aria-label={label} aria-pressed={assignment.textAlignment === value} onClick={() => update({ textAlignment: value })}><Icon size={15} /></button>)}</div>
          <label className="toolbar-control toolbar-select"><span>Paper</span><select aria-label="Paper size" value={selectedPaperSize(assignment)} onChange={(event) => {
            const size = paperSizes.find((option) => option.label === event.target.value)
            if (size) update({ paperDimensions: { width: size.width, height: size.height, unit: 'mm' } })
          }}>
            {selectedPaperSize(assignment) === 'custom' && <option value="custom">Custom</option>}{paperSizes.map((size) => <option value={size.label} key={size.label}>{size.label}</option>)}
          </select></label>
          <label className="toolbar-control toolbar-select"><span>Paper type</span><select aria-label="Paper type" value={assignment.paperType ?? paperTypeFromLegacyStyle(assignment.paperStyle)} onChange={(event) => { const paperType = event.target.value as PaperType; update({ paperType, paperStyle: paperStyleForType(paperType) }) }}>{(Object.keys(paperNames) as PaperType[]).map((paperType) => <option key={paperType} value={paperType}>{paperNames[paperType]}</option>)}</select></label>
          <details className="toolbar-margin-menu"><summary>Margins <ChevronDown size={13} /></summary><div className="margin-popover"><span className="margin-popover-title">Page margins · mm</span><div className="margin-grid">{(['top', 'right', 'bottom', 'left'] as (keyof PageMargins)[]).map((side) => <label key={side} className="margin-input"><span>{side}</span><input aria-label={`${side} margin in millimeters`} type="number" min="0" max="50" value={assignment.margins[side]} onChange={(event) => updateMargin(side, Math.min(50, Math.max(0, Number(event.target.value))))} /></label>)}</div></div></details>
          <label className="toolbar-control toolbar-leading"><span>Line <output>{assignment.lineSpacing.toFixed(1)}×</output></span><input aria-label="Text line spacing" type="range" min="1.2" max="2.4" step="0.1" value={assignment.lineSpacing} onChange={(event) => update({ lineSpacing: Number(event.target.value) })} /></label>
        </div>

        <details className="more-settings">
          <summary>More Settings <ChevronDown size={14} /></summary>
          <div className="more-settings-content">
            <div className="more-setting-block"><span className="more-setting-label">Writing source</span><div className="writing-mode-options" role="group" aria-label="Writing source">
              <button type="button" className={assignment.handwritingMode === 'font' ? 'writing-mode-option selected' : 'writing-mode-option'} aria-pressed={assignment.handwritingMode === 'font'} onClick={() => update({ handwritingMode: 'font' })}><strong>Font</strong><small>Selected TTF/OTF</small></button>
              <button type="button" className={assignment.handwritingMode === 'personal' ? 'writing-mode-option selected' : 'writing-mode-option'} aria-pressed={assignment.handwritingMode === 'personal'} onClick={() => update({ handwritingMode: 'personal' })}><strong>My Handwriting</strong><small>{personalGlyphs.length} glyphs saved</small></button>
            </div>{assignment.handwritingMode === 'personal' && personalGlyphs.length === 0 && <p className="control-help">Import and crop glyphs from My Handwriting. Missing characters use the selected font.</p>}</div>

            <label className="more-setting-block"><span className="more-setting-label">Notebook rule spacing <output>{assignment.notebookLineSpacing} mm</output></span><input type="range" min="3" max="30" step="0.5" value={assignment.notebookLineSpacing} onChange={(event) => update({ notebookLineSpacing: Number(event.target.value) })} /></label>
            <label className="more-setting-block color-setting"><span className="more-setting-label">Notebook rule color</span><input aria-label="Notebook line color" type="color" value={assignment.notebookLineColor} onChange={(event) => update({ notebookLineColor: event.target.value })} /></label>

            <div className="more-setting-block"><span className="more-setting-label">Date</span><label className="setting-check"><input type="checkbox" checked={assignment.showDate} onChange={(event) => update({ showDate: event.target.checked })} /> Show date on page</label>{assignment.showDate && <select aria-label="Date format" value={assignment.dateFormat} onChange={(event) => update({ dateFormat: event.target.value as Assignment['dateFormat'] })}><option value="locale">Locale format</option><option value="short">Short date</option><option value="long">Long date</option><option value="iso">YYYY-MM-DD</option></select>}</div>
            <div className="more-setting-block"><span className="more-setting-label">Page numbers</span><label className="setting-check"><input type="checkbox" checked={assignment.showPageNumbers} onChange={(event) => update({ showPageNumbers: event.target.checked })} /> Show page numbers</label>{assignment.showPageNumbers && <select aria-label="Page number position" value={assignment.pageNumberPosition} onChange={(event) => update({ pageNumberPosition: event.target.value as Assignment['pageNumberPosition'] })}><option value="bottom-left">Bottom left</option><option value="bottom-center">Bottom center</option><option value="bottom-right">Bottom right</option><option value="top-right">Top right</option></select>}</div>
            <label className="more-setting-block"><span className="more-setting-label">Vertical text position <output>{assignment.verticalOffset} mm</output></span><input type="range" min="-50" max="100" step="1" value={assignment.verticalOffset} onChange={(event) => update({ verticalOffset: Number(event.target.value) })} /></label>
            <label className="setting-check more-setting-block"><input type="checkbox" checked={assignment.showMarginLine} onChange={(event) => update({ showMarginLine: event.target.checked })} /> Show red vertical margin line</label>

            <div className="more-setting-block"><span className="more-setting-label">Handwriting variation</span><div className="realism-options" role="group" aria-label="Handwriting realism">{realismOptions.map((option) => <button key={option.value} type="button" className={assignment.handwritingRealism === option.value ? 'realism-option selected' : 'realism-option'} aria-pressed={assignment.handwritingRealism === option.value} onClick={() => update({ handwritingRealism: option.value })}><strong>{option.label}</strong></button>)}</div><div className="seed-input-wrap"><input aria-label="Variation seed" type="number" min="0" max="4294967295" step="1" value={assignment.randomSeed} onChange={(event) => { const value = Number(event.target.value); if (Number.isInteger(value) && value >= 0 && value <= 4294967295) update({ randomSeed: value }) }} /><button className="icon-button seed-shuffle" type="button" title="Generate a new variation seed" aria-label="Generate a new variation seed" onClick={() => update({ randomSeed: createRandomSeed() })}><Shuffle size={14} /></button></div></div>

            <label className="more-setting-block"><span className="more-setting-label">Letter spacing <output>{assignment.characterSpacing.toFixed(1)} px</output></span><input type="range" min="-3" max="8" step="0.5" value={assignment.characterSpacing} disabled={assignment.handwritingMode !== 'personal'} onChange={(event) => update({ characterSpacing: Number(event.target.value) })} /></label>
            <label className="more-setting-block"><span className="more-setting-label">Word spacing <output>{assignment.wordSpacing.toFixed(1)} px</output></span><input type="range" min="-4" max="20" step="1" value={assignment.wordSpacing} disabled={assignment.handwritingMode !== 'personal'} onChange={(event) => update({ wordSpacing: Number(event.target.value) })} /></label>
            <label className="more-setting-block"><span className="more-setting-label">Glyph baseline <output>{assignment.baselineOffset.toFixed(1)} px</output></span><input type="range" min="-8" max="8" step="0.5" value={assignment.baselineOffset} disabled={assignment.handwritingMode !== 'personal'} onChange={(event) => update({ baselineOffset: Number(event.target.value) })} /></label>
            {assignment.handwritingMode !== 'personal' && <p className="control-help spacing-help">Letter, word, and baseline controls apply to the personal glyph renderer. Imported fonts keep their native spacing and metrics.</p>}
          </div>
        </details>

        <section className="studio-page-stage" aria-label="Editable notebook page">
          <CanvasHandwritingPreview assignment={assignment} font={selectedFont} personalGlyphs={personalGlyphs} onChange={(changes) => update(changes)} />
        </section>
      </main>
      {imageDialogOpen && <div className="image-export-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !imageBusy && !zipBusy) setImageDialogOpen(false) }}><section className="image-export-panel" role="dialog" aria-modal="true" aria-labelledby="image-export-title">
        <header className="image-export-heading"><div><p className="gallery-kicker">LOCAL EXPORTS</p><h2 id="image-export-title">Export assignment</h2><p>Generate page images, download selected pages, or create a combined PDF.</p></div><button className="icon-button" type="button" aria-label="Close export options" disabled={imageBusy || zipBusy} onClick={() => setImageDialogOpen(false)}><X size={17} /></button></header>
        <fieldset className="image-export-options"><legend>Image format</legend><label className={imageSettings.format === 'png' ? 'image-option selected' : 'image-option'}><input type="radio" name="image-format" disabled={imageBusy} checked={imageSettings.format === 'png'} onChange={() => setImageSettings((current) => ({ ...current, format: 'png' }))} /><span><strong>PNG</strong><small>Lossless detail</small></span></label><label className={imageSettings.format === 'jpg' ? 'image-option selected' : 'image-option'}><input type="radio" name="image-format" disabled={imageBusy} checked={imageSettings.format === 'jpg'} onChange={() => setImageSettings((current) => ({ ...current, format: 'jpg' }))} /><span><strong>JPG</strong><small>Smaller files</small></span></label></fieldset>
        <p className="export-quality-label">High Quality</p>
        {imageBusy && <div className="image-generation-progress" role="status"><span className="spinner" /> Generating pages…</div>}
        {zipBusy && <div className="image-generation-progress" role="status"><span className="spinner" /> Preparing high-quality images…</div>}
        {imageError && <div className="export-error" role="alert">{imageError}</div>}
        <div className="export-hub-actions">
          <button className="secondary-button" type="button" disabled={imageBusy || zipBusy || !selectGeneratedPages(generatedImages, selectedImagePages).length} onClick={() => { void downloadImagesZip() }}><ArrowDownToLine size={14} /> {generatedImages.length > 0 && selectedImagePages.size === generatedImages.length ? 'Download all pages as ZIP' : 'Download selected pages as ZIP'}</button>
          <button className="secondary-button" type="button" disabled={imageBusy || zipBusy} onClick={openPdfExport}><ArrowDownToLine size={14} /> Export PDF…</button>
          <button className="primary-button" type="button" disabled={imageBusy || zipBusy} onClick={() => { void generateImages() }}>{imageBusy ? 'Generating pages…' : <><Save size={14} /> Save</>}</button>
        </div>
        <GeneratedImagesGallery pages={generatedImages} selectedPageNumbers={selectedImagePages} onSelectionChange={(selectedPageNumbers) => dispatchImageOutput({ type: 'selection', selectedPageNumbers })} onClear={() => dispatchImageOutput({ type: 'remove' })} onRegenerate={() => { void generateImages(true) }} />
        <footer className="image-export-footer"><button className="secondary-button" type="button" disabled={imageBusy || zipBusy} onClick={() => setImageDialogOpen(false)}>Close</button></footer>
      </section></div>}
      {exportOpen && <PDFExportPanel settings={exportSettings} busy={exportBusy} error={exportError} onChange={updatePdfSettings} onClose={() => setExportOpen(false)} onExport={() => { void exportPdf() }} />}
    </div>
  )
}
