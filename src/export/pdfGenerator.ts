import type { jsPDF as JsPdfDocument } from 'jspdf'
import { fontFamilyFor, fontShorthandFor, loadFontFace } from '../fonts/fontFace.ts'
import { iterateHandwritingPages } from '../rendering/handwritingRenderer.ts'
import { assignmentRenderText } from '../rendering/notebookText.ts'
import { loadRenderableGlyphs } from '../rendering/personalGlyphs.ts'
import type { RenderablePersonalGlyph } from '../rendering/personalGlyphs.ts'
import { handwritingStorage } from '../storage/indexedDb.ts'
import type { Assignment, HandwritingFont } from '../types'

export type ExportPaperSize = 'a4' | 'a5' | 'letter' | 'custom'
export type ExportOrientation = 'portrait' | 'landscape'
export type PageSelectionMode = 'all' | 'selected'

export interface PdfExportSettings {
  paperSize: ExportPaperSize
  orientation: ExportOrientation
  pageSelection: PageSelectionMode
  pageRange: string
  filename: string
}

export interface PdfExportProgress {
  pageNumber: number
  selectedPages: number
}

const PAPER_SIZES = {
  a4: { width: 210, height: 297, unit: 'mm' as const },
  a5: { width: 148, height: 210, unit: 'mm' as const },
  letter: { width: 215.9, height: 279.4, unit: 'mm' as const },
}

export function getExportDimensions(paperSize: Exclude<ExportPaperSize, 'custom'>, orientation: ExportOrientation) {
  const dimensions = PAPER_SIZES[paperSize]
  return orientation === 'portrait'
    ? { ...dimensions }
    : { width: dimensions.height, height: dimensions.width, unit: 'mm' as const }
}

export function parsePageRange(range: string): Set<number> {
  const selected = new Set<number>()
  const tokens = range.split(',').map((token) => token.trim()).filter(Boolean)
  if (!tokens.length) throw new Error('Enter at least one page number or page range.')

  for (const token of tokens) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(token)
    if (!match) throw new Error(`“${token}” is not a valid page number or range.`)
    const start = Number(match[1])
    const end = Number(match[2] ?? match[1])
    if (start < 1 || end < start) throw new Error('Page numbers must be positive and ranges must go from low to high.')
    if (end > 10_000) throw new Error('Page selections are limited to the first 10,000 pages.')
    for (let page = start; page <= end; page += 1) selected.add(page)
  }
  return selected
}

export function normalizePdfFilename(filename: string, title: string) {
  const source = filename.trim() || title.trim() || 'inkflow-assignment'
  const baseName = source.replace(/\.pdf$/i, '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').trim()
  return `${baseName || 'inkflow-assignment'}.pdf`
}

function nextFrame() {
  return new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0))
}

async function encodePagePng(canvas: HTMLCanvasElement): Promise<string | Uint8Array> {
  if (typeof canvas.toBlob !== 'function') return canvas.toDataURL('image/png')
  const blob = await new Promise<Blob>((resolve, reject) => {
    try { canvas.toBlob((value) => value ? resolve(value) : reject(new Error('The browser could not encode a rendered PDF page.')), 'image/png') }
    catch (error) { reject(error) }
  })
  return new Uint8Array(await blob.arrayBuffer())
}

export async function generateAssignmentPdf(
  assignment: Assignment,
  font: HandwritingFont | undefined,
  settings: PdfExportSettings,
  onProgress: (progress: PdfExportProgress) => void = () => {},
  createCanvas?: () => HTMLCanvasElement,
  personalGlyphsOverride?: RenderablePersonalGlyph[],
): Promise<Blob> {
  const { jsPDF: JsPDF } = await import('jspdf')
  const dimensions = assignment.paperDimensions
  const orientation = dimensions.width > dimensions.height ? 'landscape' : 'portrait'
  const fontFamily = font ? fontFamilyFor(font.id) : 'Arial'
  const text = assignmentRenderText(assignment.title, assignment.content, assignment.paperType)
  if (font) {
    await loadFontFace(font)
    await document.fonts.load(fontShorthandFor(font, assignment.fontSize), text)
  }
  let personalGlyphs: RenderablePersonalGlyph[] = []
  if (assignment.handwritingMode === 'personal') {
    const characters = new Set(Array.from(text))
    if (personalGlyphsOverride) personalGlyphs = personalGlyphsOverride.filter((glyph) => characters.has(glyph.character))
    else personalGlyphs = await loadRenderableGlyphs((await handwritingStorage.getGlyphs()).filter((glyph) => characters.has(glyph.character)))
  }

  const selectedPages = settings.pageSelection === 'selected' ? parsePageRange(settings.pageRange) : undefined
  const lastSelectedPage = selectedPages ? Math.max(...selectedPages) : undefined
  const pixelRatio = 300 / 96
  const renderSettings = {
    paperStyle: assignment.paperStyle,
    paperType: assignment.paperType,
    paperDimensions: dimensions,
    margins: assignment.margins,
    fontFamily,
    fontSize: assignment.fontSize,
    lineSpacing: assignment.lineSpacing,
    realismLevel: assignment.handwritingRealism ?? 'natural',
    randomSeed: Number.isInteger(assignment.randomSeed) ? assignment.randomSeed >>> 0 : 1,
    personalGlyphs,
    characterSpacing: assignment.characterSpacing ?? 0,
    wordSpacing: assignment.wordSpacing ?? 0,
    baselineOffset: assignment.baselineOffset ?? 0,
    textAlignment: assignment.textAlignment,
    notebookLineSpacing: assignment.notebookLineSpacing,
    notebookLineColor: assignment.notebookLineColor,
    showMarginLine: assignment.showMarginLine,
    topicText: assignment.title,
    showDate: assignment.showDate,
    dateFormat: assignment.dateFormat,
    showPageNumbers: assignment.showPageNumbers,
    pageNumberPosition: assignment.pageNumberPosition,
    verticalOffset: assignment.verticalOffset,
    pixelRatio,
    resolutionDpi: 300,
    preserveFontMetrics: Boolean(font && assignment.handwritingMode !== 'personal'),
    fontStyle: font?.style && /italic|oblique/i.test(font.style) ? 'italic' : 'normal',
    fontWeight: font?.weight ?? 400,
  } as const

  let pdf: JsPdfDocument | undefined
  let selectedPageCount = 0
  let pageNumber = 0
  const compression = 'FAST'

  for (const page of iterateHandwritingPages(text, renderSettings, createCanvas)) {
    pageNumber = page.pageNumber
    const includePage = !selectedPages || selectedPages.has(pageNumber)
    try {
      onProgress({ pageNumber, selectedPages: selectedPageCount })
      await nextFrame()
      if (includePage) {
        const image = await encodePagePng(page.canvas)
        if (!pdf) {
          pdf = new JsPDF({ orientation, unit: 'mm', format: [dimensions.width, dimensions.height], compress: true, putOnlyUsedFonts: true })
          pdf.setProperties({ title: assignment.title || 'InkFlow assignment', creator: 'InkFlow Handwriting Studio', subject: 'Local handwritten assignment' })
        } else {
          pdf.addPage([dimensions.width, dimensions.height], orientation)
        }
        pdf.addImage(image, 'PNG', 0, 0, dimensions.width, dimensions.height, undefined, compression)
        selectedPageCount += 1
      }
    } finally {
      // Each bitmap can be tens of megabytes at high quality; release it before rendering the next page.
      page.canvas.width = 0
      page.canvas.height = 0
    }
    if (lastSelectedPage !== undefined && pageNumber >= lastSelectedPage) break
  }

  if (selectedPages) {
    const outOfRange = [...selectedPages].filter((page) => page > pageNumber)
    if (outOfRange.length) throw new Error(`Page ${outOfRange[0]} is outside this document, which has ${pageNumber} ${pageNumber === 1 ? 'page' : 'pages'}.`)
  }
  if (!pdf || selectedPageCount === 0) throw new Error('No pages were selected for export.')

  return new Blob([pdf.output('arraybuffer')], { type: 'application/pdf' })
}

export function downloadPdf(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.style.display = 'none'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
