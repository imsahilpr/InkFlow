import type { DateFormat, HandwritingRealismLevel, PageMargins, PageNumberPosition, PaperDimensions, PaperStyle, PaperType, TextAlignment } from '../types'
import type { RenderablePersonalGlyph } from './personalGlyphs'

const CSS_PIXELS_PER_MM = 96 / 25.4
export const RED_MARGIN_LINE_OFFSET_PX = 8
export const RED_MARGIN_WRITING_INSET_PX = 12
const PAPER_COLOR = '#fffdf7'
function paperTypeFromLegacyStyle(style: PaperStyle): PaperType {
  return style === 'grid' ? 'graph' : style === 'plain' ? 'plain' : 'classic-ruled'
}
let paperTexture: HTMLCanvasElement | OffscreenCanvas | null | undefined

/** Return the writing area shared by the Canvas renderer and editable page overlay. */
export function getPageWritingBounds(width: number, margins: PageMargins, showMarginLine = true) {
  const left = margins.left + (showMarginLine ? RED_MARGIN_WRITING_INSET_PX : 0)
  const right = width - margins.right
  return { left, right, width: Math.max(24, right - left) }
}

export interface PageLayout {
  writingLeft: number
  writingRight: number
  writingWidth: number
  writingTop: number
  writingBottom: number
  headerTop: number
  headerHeight: number
  headerDividerY: number
  topicInput: { left: number; top: number; width: number; height: number }
  headerFields: Array<{ label: string; x: number; width: number }>
  footerTop: number
}

/** Shared page coordinates for Canvas paper decorations, writing, and the editable overlay. */
export function getPageLayout(width: number, height: number, margins: PageMargins, paperType?: PaperType, showMarginLine = true, legacyPaperStyle: PaperStyle = 'ruled', scale = 1): PageLayout {
  const type = paperType ?? paperTypeFromLegacyStyle(legacyPaperStyle)
  const legacyLine = paperType === undefined
  const marginVisible = showMarginLine && (legacyLine || type === 'classic-ruled' || type === 'assignment-sheet')
  const writingLeft = margins.left + (marginVisible ? RED_MARGIN_WRITING_INSET_PX * scale : 0)
  const writingRight = width - margins.right
  const assignmentSheet = type === 'assignment-sheet'
  const headerTop = margins.top
  const headerHeight = assignmentSheet ? 12 * CSS_PIXELS_PER_MM * scale : 0
  const headerDividerY = assignmentSheet ? margins.top + 15 * CSS_PIXELS_PER_MM * scale : margins.top
  const writingTop = assignmentSheet ? margins.top + 18 * CSS_PIXELS_PER_MM * scale : margins.top
  const footerHeight = assignmentSheet ? 20 * CSS_PIXELS_PER_MM * scale : 0
  const footerTop = height - margins.bottom - footerHeight
  const writingBottom = footerTop - (assignmentSheet ? 5 * CSS_PIXELS_PER_MM * scale : 0)
  const gap = assignmentSheet ? 3 * CSS_PIXELS_PER_MM * scale : 0
  const fieldWidth = Math.max(0, width - margins.left - margins.right - gap * 2)
  const topicWidth = fieldWidth * 0.54
  const dateWidth = fieldWidth * 0.25
  const pageWidth = fieldWidth - topicWidth - dateWidth
  const topicX = margins.left
  const dateX = topicX + topicWidth + gap
  const pageX = dateX + dateWidth + gap
  const inputInset = 2 * CSS_PIXELS_PER_MM * scale
  return {
    writingLeft,
    writingRight,
    writingWidth: Math.max(24 * scale, writingRight - writingLeft),
    writingTop,
    writingBottom,
    headerTop,
    headerHeight,
    headerDividerY,
    topicInput: {
      left: topicX + inputInset,
      top: headerTop + 5.5 * CSS_PIXELS_PER_MM * scale,
      width: Math.max(20 * scale, topicWidth - inputInset * 2),
      height: 5 * CSS_PIXELS_PER_MM * scale,
    },
    headerFields: assignmentSheet ? [
      { label: 'Topic', x: topicX, width: topicWidth },
      { label: 'Date', x: dateX, width: dateWidth },
      { label: 'Page No.', x: pageX, width: pageWidth },
    ] : [],
    footerTop,
  }
}

function getPaperTexture(context: CanvasRenderingContext2D) {
  if (paperTexture === undefined) {
    try {
      const tile = typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(128, 128)
        : typeof document !== 'undefined' ? document.createElement('canvas') : null
      if (!tile) { paperTexture = null; return null }
      tile.width = 128
      tile.height = 128
      const tileContext = tile.getContext('2d')
      if (!tileContext) { paperTexture = null; return null }
      let state = 0x1f123bb5
      const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 0x100000000 }
      for (let index = 0; index < 150; index += 1) {
        tileContext.fillStyle = index % 2 ? 'rgba(115, 99, 66, .12)' : 'rgba(255, 255, 255, .3)'
        tileContext.fillRect(Math.floor(random() * 128), Math.floor(random() * 128), 1, 1)
      }
      paperTexture = tile
    } catch { paperTexture = null }
  }
  if (!paperTexture || !('createPattern' in context)) return null
  try { return context.createPattern(paperTexture as CanvasImageSource, 'repeat') } catch { return null }
}

export interface HandwritingRenderSettings {
  paperStyle: PaperStyle
  paperType?: PaperType
  paperDimensions: PaperDimensions
  margins: PageMargins
  fontFamily: string
  fontSize: number
  lineSpacing: number
  realismLevel?: HandwritingRealismLevel
  /** Direct amplitude override for tests and future custom controls. */
  variation?: number
  /** Fixed per-assignment seed. Changing it changes the glyph arrangement. */
  randomSeed?: number
  personalGlyphs?: RenderablePersonalGlyph[]
  characterSpacing?: number
  wordSpacing?: number
  baselineOffset?: number
  /** Higher values make sharper previews while retaining CSS-pixel layout dimensions. */
  pixelRatio?: number
  /** Exact print resolution for image exports. Dimensions use paper millimeters rather than rounded CSS pixels. */
  resolutionDpi?: number
  /** Preserve a selected imported font's browser shaping, kerning, glyph advances, and native spacing. */
  preserveFontMetrics?: boolean
  fontStyle?: 'normal' | 'italic'
  fontWeight?: number
  textAlignment?: TextAlignment
  notebookLineSpacing?: number
  notebookLineColor?: string
  showMarginLine?: boolean
  topicText?: string
  showDate?: boolean
  dateFormat?: DateFormat
  showPageNumbers?: boolean
  pageNumberPosition?: PageNumberPosition
  verticalOffset?: number
  /** Optional cap for interactive previews; export callers omit this to render every page. */
  maxPages?: number
}

export interface RenderedCanvasPage {
  canvas: HTMLCanvasElement
  width: number
  height: number
  pageNumber: number
}

type CanvasFactory = () => HTMLCanvasElement

const REALISM_AMPLITUDE: Record<HandwritingRealismLevel, number> = {
  minimal: 0.2,
  natural: 0.62,
  high: 0.94,
}

const GLYPH_METRICS_LIMIT = 8192
const glyphWidthCache = new Map<string, number>()

function finitePositive(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function marginPixels(mm: number, maximum: number) {
  const margin = Number.isFinite(mm) ? Math.max(0, mm) * CSS_PIXELS_PER_MM : 0
  return Math.min(margin, maximum * 0.44)
}

function hashSeed(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0 || 1
}

function seededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function variationAmplitude(settings: HandwritingRenderSettings) {
  const amount = settings.realismLevel ? REALISM_AMPLITUDE[settings.realismLevel] : settings.variation ?? REALISM_AMPLITUDE.natural
  return Math.max(0, Math.min(1, Number.isFinite(amount) ? amount : REALISM_AMPLITUDE.natural))
}

function measureGlyph(context: CanvasRenderingContext2D, character: string, fontKey: string) {
  const key = `${fontKey}\u0000${character}`
  const cached = glyphWidthCache.get(key)
  if (cached !== undefined) return cached
  const width = context.measureText(character).width
  if (glyphWidthCache.size >= GLYPH_METRICS_LIMIT) {
    const oldestKey = glyphWidthCache.keys().next().value
    if (oldestKey) glyphWidthCache.delete(oldestKey)
  }
  glyphWidthCache.set(key, width)
  return width
}

export function clearHandwritingMetricsCache(fontFamily?: string) {
  if (!fontFamily) { glyphWidthCache.clear(); return }
  for (const key of glyphWidthCache.keys()) if (key.startsWith(`${fontFamily}|`)) glyphWidthCache.delete(key)
}

function formattedDate(settings: HandwritingRenderSettings) {
  const now = new Date()
  if (settings.dateFormat === 'iso') return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return new Intl.DateTimeFormat(undefined, settings.dateFormat === 'short' ? { dateStyle: 'short' } : settings.dateFormat === 'long' ? { dateStyle: 'long' } : {}).format(now)
}

function drawPaper(context: CanvasRenderingContext2D, width: number, height: number, settings: HandwritingRenderSettings, lineHeight: number, margins: PageMargins, layout: PageLayout, currentPageNumber: number) {
  const background = PAPER_COLOR
  context.fillStyle = background
  context.fillRect(0, 0, width, height)

  const texture = getPaperTexture(context)
  if (texture) {
    context.save()
    context.globalAlpha = 0.16
    context.fillStyle = texture
    context.fillRect(0, 0, width, height)
    context.restore()
  }

  // A soft edge fade adds paper depth in pixels without adding the Studio-only outer shadow.
  if (typeof context.createLinearGradient === 'function') {
    const edge = 12
    context.save()
    let gradient = context.createLinearGradient(0, 0, edge, 0)
    gradient.addColorStop(0, 'rgba(105, 91, 61, 0.045)')
    gradient.addColorStop(1, 'rgba(105, 91, 61, 0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, edge, height)
    gradient = context.createLinearGradient(width - edge, 0, width, 0)
    gradient.addColorStop(0, 'rgba(105, 91, 61, 0)')
    gradient.addColorStop(1, 'rgba(105, 91, 61, 0.045)')
    context.fillStyle = gradient
    context.fillRect(width - edge, 0, edge, height)
    gradient = context.createLinearGradient(0, 0, 0, edge)
    gradient.addColorStop(0, 'rgba(105, 91, 61, 0.025)')
    gradient.addColorStop(1, 'rgba(105, 91, 61, 0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, width, edge)
    gradient = context.createLinearGradient(0, height - edge, 0, height)
    gradient.addColorStop(0, 'rgba(105, 91, 61, 0)')
    gradient.addColorStop(1, 'rgba(105, 91, 61, 0.025)')
    context.fillStyle = gradient
    context.fillRect(0, height - edge, width, edge)
    context.restore()
  }

  // A fine outline keeps the edge quiet on a dark Studio background.
  context.save()
  if (typeof context.strokeRect === 'function') {
    context.strokeStyle = 'rgba(105, 91, 61, 0.12)'
    context.lineWidth = 1
    context.strokeRect(0.5, 0.5, width - 1, height - 1)
  }
  context.restore()

  const type = settings.paperType ?? paperTypeFromLegacyStyle(settings.paperStyle)
  const legacyStyle = settings.paperType === undefined
  context.save()
  context.lineWidth = 0.65
  if (type === 'classic-ruled' || type === 'assignment-sheet') {
    context.beginPath()
    context.strokeStyle = settings.notebookLineColor ? `${settings.notebookLineColor}77` : 'rgba(133, 164, 202, 0.36)'
    const gap = settings.notebookLineSpacing && settings.notebookLineSpacing > 0
      ? settings.notebookLineSpacing * CSS_PIXELS_PER_MM
      : Math.max(17, lineHeight)
    const lineTop = type === 'assignment-sheet' ? layout.writingTop : margins.top
    for (let y = lineTop + gap; y < layout.writingBottom; y += gap) {
      context.moveTo(margins.left, Math.round(y) + 0.5)
      context.lineTo(width - margins.right, Math.round(y) + 0.5)
    }
    context.stroke()
  } else if (type === 'graph') {
    context.beginPath()
    context.strokeStyle = legacyStyle ? 'rgba(135, 165, 198, 0.24)' : settings.notebookLineColor ? `${settings.notebookLineColor}55` : 'rgba(135, 165, 198, 0.24)'
    const gap = legacyStyle ? Math.max(16, lineHeight * 0.72) : Math.max(8, (settings.notebookLineSpacing || 8) * CSS_PIXELS_PER_MM)
    for (let x = margins.left; x < width - margins.right; x += gap) {
      context.moveTo(Math.round(x) + 0.5, layout.writingTop)
      context.lineTo(Math.round(x) + 0.5, layout.writingBottom)
    }
    for (let y = layout.writingTop; y < layout.writingBottom; y += gap) {
      context.moveTo(margins.left, Math.round(y) + 0.5)
      context.lineTo(width - margins.right, Math.round(y) + 0.5)
    }
    context.stroke()
  } else if (type === 'dotted') {
    const gap = Math.max(8, (settings.notebookLineSpacing || 8) * CSS_PIXELS_PER_MM)
    context.fillStyle = settings.notebookLineColor ? `${settings.notebookLineColor}66` : 'rgba(133, 164, 202, 0.36)'
    for (let y = layout.writingTop + gap / 2; y < layout.writingBottom; y += gap) {
      for (let x = margins.left + gap / 2; x < width - margins.right; x += gap) {
        context.beginPath()
        if (typeof context.arc === 'function') context.arc(x, y, 0.8, 0, Math.PI * 2)
        else context.fillRect(x, y, 1, 1)
        if (typeof context.fill === 'function') context.fill()
      }
    }
  }
  const showMargin = settings.showMarginLine !== false && (legacyStyle || type === 'classic-ruled' || type === 'assignment-sheet')
  if (showMargin) {
    context.beginPath()
    context.strokeStyle = 'rgba(213, 117, 117, 0.45)'
    context.moveTo(margins.left + RED_MARGIN_LINE_OFFSET_PX, type === 'assignment-sheet' ? layout.writingTop : margins.top)
    context.lineTo(margins.left + RED_MARGIN_LINE_OFFSET_PX, layout.writingBottom)
    context.stroke()
  }
  context.restore()

  if (type === 'assignment-sheet') {
    context.save()
    context.strokeStyle = 'rgba(105, 117, 132, 0.55)'
    context.fillStyle = '#59616b'
    context.lineWidth = 0.75
    const radius = 4
    const labelFont = `${8.5}px Arial, sans-serif`
    for (const field of layout.headerFields) {
      context.beginPath()
      if (typeof context.roundRect === 'function') context.roundRect(field.x, layout.headerTop, field.width, layout.headerHeight, radius)
      else context.rect(field.x, layout.headerTop, field.width, layout.headerHeight)
      context.stroke()
      context.font = labelFont
      context.textAlign = 'left'
      context.fillText(field.label, field.x + 6, layout.headerTop + 12)
      let value = ''
      if (field.label === 'Topic') value = settings.topicText ?? ''
      else if (field.label === 'Date' && settings.showDate) value = formattedDate(settings)
      else if (field.label === 'Page No.' && settings.showPageNumbers) value = String(currentPageNumber)
      if (value) {
        context.font = '10px Arial, sans-serif'
        context.fillText(value, field.x + 6, layout.headerTop + 31, Math.max(1, field.width - 12))
      }
    }
    context.beginPath()
    context.moveTo(margins.left, layout.headerDividerY)
    context.lineTo(width - margins.right, layout.headerDividerY)
    context.stroke()
    const signatureY = layout.footerTop + 24
    context.font = '9px Arial, sans-serif'
    context.fillText('Teacher’s Signature', margins.left, signatureY)
    context.beginPath()
    context.moveTo(margins.left + 105, signatureY + 2)
    context.lineTo(width - margins.right, signatureY + 2)
    context.stroke()
    context.restore()
  }
}

function measureTracked(context: CanvasRenderingContext2D, text: string, tracking: number, fontKey: string, personalMetrics?: Map<string, number>, characterSpacing = 0, wordSpacing = 0) {
  const characters = Array.from(text)
  return characters.reduce((width, character) => width + (personalMetrics?.get(character) ?? measureGlyph(context, character, fontKey)) + (personalMetrics?.has(character) ? characterSpacing : 0), 0) + Math.max(0, characters.length - 1) * tracking + Math.max(0, characters.filter((character) => character === ' ').length) * wordSpacing
}

function splitLongWord(context: CanvasRenderingContext2D, word: string, width: number, tracking: number, fontKey: string, personalMetrics?: Map<string, number>, characterSpacing = 0, wordSpacing = 0) {
  const chunks: string[] = []
  let chunk = ''
  for (const character of Array.from(word)) {
    const candidate = chunk + character
    if (chunk && measureTracked(context, candidate, tracking, fontKey, personalMetrics, characterSpacing, wordSpacing) > width) {
      chunks.push(chunk)
      chunk = character
    } else {
      chunk = candidate
    }
  }
  if (chunk) chunks.push(chunk)
  return chunks
}

function wrapParagraph(context: CanvasRenderingContext2D, paragraph: string, maxWidth: number, tracking: number, fontKey: string, personalMetrics?: Map<string, number>, characterSpacing = 0, wordSpacing = 0, preserveFontMetrics = false) {
  if (!paragraph.trim()) return ['']

  if (preserveFontMetrics) {
    const lines: string[] = []
    let current = ''
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate = current ? `${current} ${word}` : word
      if (context.measureText(candidate).width <= maxWidth) { current = candidate; continue }
      if (current) lines.push(current)
      let piece = ''
      for (const character of Array.from(word)) {
        if (piece && context.measureText(piece + character).width > maxWidth) {
          lines.push(piece)
          piece = character
        } else piece += character
      }
      current = piece
    }
    if (current) lines.push(current)
    return lines.length ? lines : ['']
  }

  const lines: string[] = []
  let current = ''
  for (const word of paragraph.trim().split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word
    if (measureTracked(context, candidate, tracking, fontKey, personalMetrics, characterSpacing, wordSpacing) <= maxWidth) {
      current = candidate
      continue
    }

    if (current) lines.push(current)
    const pieces = splitLongWord(context, word, maxWidth, tracking, fontKey, personalMetrics, characterSpacing, wordSpacing)
    if (pieces.length > 1) {
      lines.push(...pieces.slice(0, -1))
      current = pieces[pieces.length - 1]
    } else {
      current = word
    }
  }
  if (current) lines.push(current)
  return lines.length ? lines : ['']
}

function drawHandwrittenLine(
  context: CanvasRenderingContext2D,
  line: string,
  x: number,
  baseline: number,
  fontSize: number,
  variation: number,
  random: () => number,
  fontKey: string,
  personalGlyphs: Map<string, RenderablePersonalGlyph[]>,
  characterSpacing: number,
  wordSpacing: number,
  baselineOffset: number,
  preserveFontMetrics = false,
  textAlignment: TextAlignment = 'left',
  contentWidth = 0,
  personalMetrics?: Map<string, number>,
) {
  if (preserveFontMetrics) {
    context.textAlign = textAlignment
    const width = context.measureText(line).width
    const alignedX = textAlignment === 'center' ? x + contentWidth / 2 : textAlignment === 'right' ? x + contentWidth : x
    context.fillText(line, alignedX, baseline, Math.max(width, contentWidth))
    context.textAlign = 'left'
    return
  }
  const estimatedLineWidth = measureTracked(context, line, 0, fontKey, personalMetrics, characterSpacing, wordSpacing)
  const alignmentOffset = textAlignment === 'center' ? (contentWidth - estimatedLineWidth) / 2 : textAlignment === 'right' ? contentWidth - estimatedLineWidth : 0
  let cursorX = x + Math.max(0, alignmentOffset)
  const words = line.split(' ')
  const normalSpace = measureGlyph(context, ' ', fontKey)
  const maxAngle = 0.014 * variation
  const maxBaselineShift = Math.min(1.15, fontSize * 0.05) * variation
  const maxLineShift = Math.min(1.25, fontSize * 0.06) * variation
  const maxWordShift = Math.min(0.65, fontSize * 0.035) * variation
  const maxWordAlignment = Math.min(1.45, fontSize * 0.07) * variation
  const trackingRange = Math.min(0.5, fontSize * 0.022) * variation
  const wordSpaceRange = Math.min(1.8, fontSize * 0.08) * variation
  const maxSizeVariation = 0.035 * variation
  const lineBaseline = baseline + (random() * 2 - 1) * maxLineShift

  for (let wordIndex = 0; wordIndex < words.length; wordIndex += 1) {
    if (wordIndex > 0) cursorX += Math.max(fontSize * 0.16, normalSpace + wordSpacing + (random() * 2 - 1) * wordSpaceRange)
    const wordAlignment = (random() * 2 - 1) * maxWordAlignment
    cursorX += wordIndex === 0 ? Math.max(0, wordAlignment) : wordAlignment
    const wordBaseline = lineBaseline + (random() * 2 - 1) * maxWordShift
    const characters = Array.from(words[wordIndex])
    for (const character of characters) {
      const alternatives = personalGlyphs.get(character)
      if (alternatives?.length) {
        // The existing assignment seed picks among only user-supplied alternate samples.
        const glyph = alternatives[Math.min(alternatives.length - 1, Math.floor(random() * alternatives.length))]
        const scale = fontSize / Math.max(1, glyph.height)
        const drawnWidth = glyph.width * scale
        context.globalAlpha = 1
        context.drawImage(glyph.source, cursorX, wordBaseline + baselineOffset - glyph.baseline * scale, drawnWidth, fontSize)
        cursorX += Math.max(drawnWidth * 0.5, glyph.advance * scale + characterSpacing)
        continue
      }
      const glyphWidth = measureGlyph(context, character, fontKey)
      const angle = (random() * 2 - 1) * maxAngle
      const baselineShift = (random() * 2 - 1) * maxBaselineShift
      const sizeScale = 1 + (random() * 2 - 1) * maxSizeVariation
      const opacity = 1 - random() * 0.075 * variation
      const useTransform = variation > 0 && random() < 0.22 + variation * 0.42
      const addPenWeight = variation > 0.8 && random() < 0.08

      if (useTransform || addPenWeight) {
        context.save()
        context.globalAlpha = opacity
        context.translate(cursorX + glyphWidth / 2, wordBaseline + baselineShift)
        if (useTransform) {
          context.rotate(angle)
          context.scale(1, sizeScale)
        }
        if (addPenWeight) {
          context.lineWidth = Math.max(0.12, fontSize * 0.008 * variation)
          context.strokeStyle = String(context.fillStyle)
          context.strokeText(character, -glyphWidth / 2, 0)
        }
        context.fillText(character, -glyphWidth / 2, 0)
        context.restore()
      } else {
        const previousAlpha = context.globalAlpha
        context.globalAlpha = opacity
        context.fillText(character, cursorX, wordBaseline + baselineShift)
        context.globalAlpha = previousAlpha
      }
      const tracking = (random() * 2 - 1) * trackingRange
      cursorX += Math.max(glyphWidth * 0.65, glyphWidth + tracking + characterSpacing)
    }
  }
}

/** Creates one or more paper canvases and draws wrapped text with repeatable subtle glyph variation. */
export function* iterateHandwritingPages(
  text: string,
  settings: HandwritingRenderSettings,
  createCanvas: CanvasFactory = () => document.createElement('canvas'),
): Generator<RenderedCanvasPage> {
  const width = Math.max(160, Math.round(finitePositive(settings.paperDimensions.width, 210) * CSS_PIXELS_PER_MM))
  const height = Math.max(160, Math.round(finitePositive(settings.paperDimensions.height, 297) * CSS_PIXELS_PER_MM))
  const fontSize = Math.max(8, finitePositive(settings.fontSize, 18))
  const lineSpacing = Math.max(1, finitePositive(settings.lineSpacing, 1.7))
  const lineHeight = fontSize * lineSpacing
  const pixelRatio = Math.max(1, Math.min(3.25, finitePositive(settings.pixelRatio ?? 2, 2)))
  const variation = variationAmplitude(settings)
  const margins: PageMargins = {
    top: marginPixels(settings.margins.top, height),
    right: marginPixels(settings.margins.right, width),
    bottom: marginPixels(settings.margins.bottom, height),
    left: marginPixels(settings.margins.left, width),
  }
  const pageLayout = getPageLayout(width, height, margins, settings.paperType, settings.showMarginLine !== false, settings.paperStyle)
  const writingBounds = { left: pageLayout.writingLeft, right: pageLayout.writingRight, width: pageLayout.writingWidth }
  const textWidth = writingBounds.width
  const trackingForWrap = Math.min(0.12, fontSize * 0.005) * variation
  const fontKey = `${settings.fontFamily}|${fontSize}|${settings.fontStyle ?? 'normal'}|${settings.fontWeight ?? 400}`
  // Explicit assignment seeds remain stable when text is appended or page settings change.
  const fallbackSeed = hashSeed(`${settings.fontFamily}|${settings.fontSize}|${settings.lineSpacing}`)
  const seed = Number.isInteger(settings.randomSeed) ? settings.randomSeed! >>> 0 : fallbackSeed
  const random = seededRandom(seed)
  const personalGlyphs = new Map<string, RenderablePersonalGlyph[]>()
  for (const glyph of settings.personalGlyphs ?? []) {
    const existing = personalGlyphs.get(glyph.character) ?? []
    existing.push(glyph)
    personalGlyphs.set(glyph.character, existing)
  }
  const characterSpacing = Number.isFinite(settings.characterSpacing) ? settings.characterSpacing! : 0
  const wordSpacing = Number.isFinite(settings.wordSpacing) ? settings.wordSpacing! : 0
  const baselineOffset = Number.isFinite(settings.baselineOffset) ? settings.baselineOffset! : 0
  const verticalOffset = Number.isFinite(settings.verticalOffset) ? settings.verticalOffset! * CSS_PIXELS_PER_MM : 0
  const personalMetrics = new Map<string, number>()
  for (const [character, alternatives] of personalGlyphs) {
    const averageAdvance = alternatives.reduce((total, glyph) => total + glyph.advance / Math.max(1, glyph.height) * fontSize, 0) / alternatives.length
    personalMetrics.set(character, averageAdvance)
  }
  let pageNumber = 0
  const initialBaseline = () => Math.max(pageLayout.writingTop + fontSize, pageLayout.writingTop + fontSize + verticalOffset)
  let baseline = initialBaseline()

  const startPage = () => {
    const canvas = createCanvas()
    const resolutionDpi = Number.isFinite(settings.resolutionDpi) && settings.resolutionDpi! > 0 ? settings.resolutionDpi! : undefined
    canvas.width = resolutionDpi
      ? Math.round(finitePositive(settings.paperDimensions.width, 210) * resolutionDpi / 25.4)
      : Math.round(width * pixelRatio)
    canvas.height = resolutionDpi
      ? Math.round(finitePositive(settings.paperDimensions.height, 297) * resolutionDpi / 25.4)
      : Math.round(height * pixelRatio)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    const pageContext = canvas.getContext('2d')
    if (!pageContext) throw new Error('Your browser could not create a 2D canvas context.')
    pageContext.setTransform(resolutionDpi ? canvas.width / width : pixelRatio, 0, 0, resolutionDpi ? canvas.height / height : pixelRatio, 0, 0)
    drawPaper(pageContext, width, height, settings, lineHeight, margins, pageLayout, pageNumber + 1)
    const fontStyle = settings.fontStyle === 'italic' ? 'italic ' : ''
    const fontWeight = Math.max(1, Math.min(1000, Math.round(settings.fontWeight ?? 400)))
    pageContext.font = `${fontStyle}${fontWeight} ${fontSize}px "${settings.fontFamily.replaceAll('"', '')}", sans-serif`
    pageContext.textBaseline = 'alphabetic'
    pageContext.fillStyle = '#3e4b5a'
    pageNumber += 1
    if (settings.showDate && settings.paperType !== 'assignment-sheet') {
      pageContext.save()
      pageContext.font = '10px Arial, sans-serif'
      pageContext.fillStyle = '#777777'
      pageContext.textAlign = 'right'
      const now = new Date()
      const date = settings.dateFormat === 'iso'
        ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
        : new Intl.DateTimeFormat(undefined, settings.dateFormat === 'short' ? { dateStyle: 'short' } : settings.dateFormat === 'long' ? { dateStyle: 'long' } : {}).format(now)
      pageContext.fillText(date, width - margins.right, Math.max(12, margins.top * 0.65))
      pageContext.restore()
    }
    if (settings.showPageNumbers && settings.paperType !== 'assignment-sheet') {
      pageContext.save()
      pageContext.font = '10px Arial, sans-serif'
      pageContext.fillStyle = '#777777'
      const position = settings.pageNumberPosition ?? 'bottom-right'
      const x = position === 'bottom-left' ? margins.left : position === 'bottom-center' ? width / 2 : width - margins.right
      const y = position === 'top-right' ? Math.max(12, margins.top * 0.65) : height - Math.max(6, margins.bottom * 0.4)
      pageContext.textAlign = position === 'bottom-left' ? 'left' : position === 'bottom-center' ? 'center' : 'right'
      pageContext.fillText(String(pageNumber), x, y)
      pageContext.restore()
    }
    return { page: { canvas, width, height, pageNumber }, context: pageContext }
  }

  let currentPage = startPage()
  let context = currentPage.context
  const paragraphs = text.replace(/\r\n?/g, '\n').split('\n')
  for (const paragraph of paragraphs) {
    const layoutWidth = textWidth * 0.97
    const lines = wrapParagraph(context, paragraph, layoutWidth, trackingForWrap, fontKey, personalMetrics, characterSpacing, wordSpacing, settings.preserveFontMetrics)
    for (const line of lines) {
      if (baseline > pageLayout.writingBottom) {
        yield currentPage.page
        if (Number.isFinite(settings.maxPages) && pageNumber >= Math.max(1, Math.floor(settings.maxPages!))) return
        currentPage = startPage()
        context = currentPage.context
        baseline = initialBaseline()
      }
      if (line) drawHandwrittenLine(context, line, writingBounds.left, baseline, fontSize, variation, random, fontKey, personalGlyphs, characterSpacing, wordSpacing, baselineOffset, settings.preserveFontMetrics, settings.textAlignment ?? 'left', layoutWidth, personalMetrics)
      baseline += lineHeight
    }
  }

  yield currentPage.page
}

/** Convenience collector for previews; PDF export can consume iterateHandwritingPages one page at a time. */
export function renderHandwritingPages(
  text: string,
  settings: HandwritingRenderSettings,
  createCanvas: CanvasFactory = () => document.createElement('canvas'),
): RenderedCanvasPage[] {
  return Array.from(iterateHandwritingPages(text, settings, createCanvas))
}
