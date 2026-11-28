import { useEffect, useRef, useState } from 'react'
import { AlertCircle, LoaderCircle } from 'lucide-react'
import { fontFamilyFor, fontShorthandFor, loadFontFace } from '../fonts/fontFace'
import { RED_MARGIN_WRITING_INSET_PX, renderHandwritingPages } from '../rendering/handwritingRenderer'
import { assignmentNotebookText, splitAssignmentNotebookText } from '../rendering/notebookText'
import { loadRenderableGlyphs } from '../rendering/personalGlyphs'
import type { Assignment, HandwritingFont, PersonalGlyph } from '../types'

interface EditableNotebookPageProps {
  assignment: Assignment
  font?: HandwritingFont
  personalGlyphs: PersonalGlyph[]
  onChange: (changes: Pick<Assignment, 'title' | 'content'>) => void
}

export function CanvasHandwritingPreview({ assignment, font, personalGlyphs, onChange }: EditableNotebookPageProps) {
  const pageContainerRef = useRef<HTMLDivElement>(null)
  const editableRef = useRef<HTMLDivElement>(null)
  const skipSyncRef = useRef(false)
  const [pageCount, setPageCount] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [pageWidth, setPageWidth] = useState(650)
  const text = assignmentNotebookText(assignment.title, assignment.content)
  const dimensions = assignment.paperDimensions ?? { width: 210, height: 297, unit: 'mm' as const }
  const aspect = dimensions.width / dimensions.height
  const pageGap = 22
  const fontScale = pageWidth / (dimensions.width * 96 / 25.4)
  const marginPixels = (millimeters: number, pageMillimeters: number) => Math.min(Math.max(0, millimeters) * 96 / 25.4 * fontScale, pageMillimeters * 96 / 25.4 * fontScale * 0.44)
  const marginTop = marginPixels(assignment.margins.top, dimensions.height)
  const marginRight = marginPixels(assignment.margins.right, dimensions.width)
  const marginBottom = marginPixels(assignment.margins.bottom, dimensions.height)
  const marginLeft = marginPixels(assignment.margins.left, dimensions.width)
  const verticalOffsetPixels = assignment.verticalOffset * 96 / 25.4 * fontScale
  const preserveFontMetrics = Boolean(font && assignment.handwritingMode === 'font')
  const editableWidth = pageWidth - marginLeft - marginRight - (assignment.showMarginLine ? RED_MARGIN_WRITING_INSET_PX * fontScale : 0)
  const wrapInset = preserveFontMetrics ? 0 : Math.max(0, editableWidth) * 0.03

  useEffect(() => {
    const editor = editableRef.current
    if (!editor) return
    if (skipSyncRef.current) { skipSyncRef.current = false; return }
    const desired = assignmentNotebookText(assignment.title, assignment.content)
    if (editor.innerText.replace(/\r\n?/g, '\n') !== desired) editor.textContent = desired
  }, [assignment.title, assignment.content])

  useEffect(() => {
    const container = pageContainerRef.current
    const canvas = container?.querySelector('canvas')
    if (!canvas) return
    const observer = new ResizeObserver(() => {
      const width = canvas.getBoundingClientRect().width
      if (width > 0) setPageWidth(width)
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [pageCount])

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    setLoading(true)
    setError(null)
    const render = async () => {
      try {
        let fontFamily = 'Arial'
        if (font) {
          await loadFontFace(font)
          fontFamily = fontFamilyFor(font.id)
          await document.fonts.load(fontShorthandFor(font, assignment.fontSize), text)
        }
        const usedCharacters = new Set(Array.from(text))
        const renderableGlyphs = assignment.handwritingMode === 'personal'
          ? await loadRenderableGlyphs(personalGlyphs.filter((glyph) => usedCharacters.has(glyph.character))) : []
        if (cancelled) return
        timer = setTimeout(() => {
          if (cancelled || !pageContainerRef.current) return
          try {
            const pages = renderHandwritingPages(text, {
              paperStyle: assignment.paperStyle,
              paperDimensions: dimensions,
              margins: assignment.margins,
              fontFamily,
              fontSize: assignment.fontSize,
              lineSpacing: assignment.lineSpacing,
              realismLevel: assignment.handwritingRealism,
              randomSeed: assignment.randomSeed,
              personalGlyphs: renderableGlyphs,
              characterSpacing: assignment.characterSpacing,
              wordSpacing: assignment.wordSpacing,
              baselineOffset: assignment.baselineOffset,
              textAlignment: assignment.textAlignment,
              notebookLineSpacing: assignment.notebookLineSpacing,
              notebookLineColor: assignment.notebookLineColor,
              showMarginLine: assignment.showMarginLine,
              showDate: assignment.showDate,
              dateFormat: assignment.dateFormat,
              showPageNumbers: assignment.showPageNumbers,
              pageNumberPosition: assignment.pageNumberPosition,
              verticalOffset: assignment.verticalOffset,
              pixelRatio: 1,
              preserveFontMetrics,
              fontStyle: font?.style && /italic|oblique/i.test(font.style) ? 'italic' : 'normal',
              fontWeight: font?.weight ?? 400,
            })
            const canvasElements = pages.map(({ canvas, pageNumber }) => {
              canvas.className = 'handwriting-page-canvas editable-notebook-canvas'
              canvas.setAttribute('role', 'presentation')
              canvas.dataset.page = String(pageNumber)
              return canvas
            })
            pageContainerRef.current.replaceChildren(...canvasElements)
            setPageCount(Math.max(1, pages.length))
            setLoading(false)
          } catch (cause) {
            pageContainerRef.current?.replaceChildren()
            setError(cause instanceof Error ? cause.message : 'Could not render this notebook page.')
            setLoading(false)
          }
        }, 45)
      } catch (cause) {
        if (cancelled) return
        pageContainerRef.current?.replaceChildren()
        setError(cause instanceof Error ? cause.message : 'Could not load the selected handwriting font.')
        setLoading(false)
      }
    }
    void render()
    return () => { cancelled = true; if (timer) clearTimeout(timer) }
  }, [text, font, personalGlyphs, assignment.paperStyle, dimensions.width, dimensions.height, assignment.fontSize, assignment.lineSpacing,
    assignment.handwritingRealism, assignment.randomSeed, assignment.handwritingMode, assignment.characterSpacing, assignment.wordSpacing,
    assignment.baselineOffset, assignment.margins.top, assignment.margins.right, assignment.margins.bottom, assignment.margins.left,
    assignment.textAlignment, assignment.notebookLineSpacing, assignment.notebookLineColor, assignment.showMarginLine, assignment.showDate,
    assignment.dateFormat, assignment.showPageNumbers, assignment.pageNumberPosition, assignment.verticalOffset])

  const acceptInput = () => {
    const value = editableRef.current?.innerText ?? ''
    skipSyncRef.current = true
    onChange(splitAssignmentNotebookText(value))
  }

  return (
    <section className="editable-notebook" aria-label="Assignment notebook">
      <div className="notebook-status" aria-live="polite">
        <span>{loading ? <><LoaderCircle size={13} className="spin-icon" /> Updating page…</> : `${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`}</span>
        <span>{assignment.handwritingMode === 'personal' ? 'SAHIL HANDWRITING' : font ? font.name : 'HANDWRITING PAGE'}</span>
      </div>
      {error && <div className="canvas-preview-error" role="alert"><AlertCircle size={14} />{error}</div>}
      <div className="notebook-viewport" onPointerDown={(event) => {
        if (event.target === event.currentTarget) editableRef.current?.focus()
      }}>
        <div className="notebook-spread" style={{ width: `calc(${pageCount} * var(--notebook-page-width) + ${Math.max(0, pageCount - 1) * pageGap}px)`, height: `var(--notebook-page-height)` }}>
          <div className="notebook-page-canvases" ref={pageContainerRef} style={{ gap: pageGap }} />
          <div
            ref={editableRef}
            className="notebook-editable-text"
            contentEditable
            role="textbox"
            aria-label="Type your assignment on the notebook page"
            aria-multiline="true"
            spellCheck
            suppressContentEditableWarning
            onInput={acceptInput}
          />
        </div>
      </div>
      <p className="notebook-help">Click the page and type. Use two returns after the first line to begin the assignment body. Standard selection, copy, paste, undo and redo shortcuts work here.</p>
      <span className="sr-only">The handwriting page is rendered using InkFlow’s shared page renderer.</span>
      <style>{`
        .editable-notebook { --notebook-page-width: min(650px, calc(100vw - 64px)); --notebook-page-height: calc(var(--notebook-page-width) / ${aspect}); }
        .notebook-editable-text { position:absolute; top:${verticalOffsetPixels}px; left:0; z-index:2; width:100%; height:100%; box-sizing:border-box; overflow:visible; padding:${marginTop}px ${marginRight + wrapInset}px ${marginBottom}px ${marginLeft + (assignment.showMarginLine ? RED_MARGIN_WRITING_INSET_PX * fontScale : 0)}px; -webkit-box-decoration-break:clone; box-decoration-break:clone; column-width:var(--notebook-page-width); column-gap:${pageGap}px; column-count:${pageCount}; column-fill:auto; color:transparent; -webkit-text-fill-color:transparent; caret-color:#25384f; font-family:${font ? `\"${fontFamilyFor(font.id)}\"` : 'Arial'}, sans-serif; font-size:${assignment.fontSize * fontScale}px; font-weight:${font?.weight ?? 400}; font-style:${font?.style && /italic|oblique/i.test(font.style) ? 'italic' : 'normal'}; line-height:${assignment.lineSpacing}; letter-spacing:${assignment.handwritingMode === 'personal' ? assignment.characterSpacing * fontScale : 0}px; word-spacing:${assignment.handwritingMode === 'personal' ? assignment.wordSpacing * fontScale : 0}px; text-align:${assignment.textAlignment}; white-space:pre-wrap; overflow-wrap:anywhere; outline:none; }
        .notebook-editable-text::selection { color:transparent; -webkit-text-fill-color:transparent; background:rgba(75, 121, 190, .3); }
      `}</style>
    </section>
  )
}
