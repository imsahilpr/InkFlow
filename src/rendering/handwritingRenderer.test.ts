import assert from 'node:assert/strict'
import test from 'node:test'
import { getPageWritingBounds, renderHandwritingPages } from './handwritingRenderer.ts'
import type { HandwritingRenderSettings } from './handwritingRenderer.ts'
import type { RenderablePersonalGlyph } from './personalGlyphs.ts'

class MockContext {
  font = '18px sans-serif'
  fillStyle: string | CanvasGradient | CanvasPattern = '#000'
  strokeStyle: string | CanvasGradient | CanvasPattern = '#000'
  lineWidth = 1
  globalAlpha = 1
  textBaseline: CanvasTextBaseline = 'alphabetic'
  drawn: Array<{ text: string; x: number; y: number; alpha: number }> = []
  images: Array<{ source: CanvasImageSource; x: number; y: number; width: number; height: number }> = []
  fills: string[] = []
  dotFills = 0
  segments: Array<{ x1: number; y1: number; x2: number; y2: number; color: string }> = []
  gradientStops: string[] = []
  private pathStart: { x: number; y: number } | undefined
  strokeCount = 0
  private offsetX = 0
  private offsetY = 0
  private stack: Array<{ x: number; y: number; alpha: number }> = []
  private size() { return Number(this.font.match(/^(\d+(?:\.\d+)?)px/)?.[1] ?? 18) }
  setTransform() {}
  fillRect() { this.fills.push(String(this.fillStyle)) }
  createLinearGradient() { return { addColorStop: (_offset: number, color: string) => this.gradientStops.push(color) } as CanvasGradient }
  beginPath() {}
  moveTo(x: number, y: number) { this.pathStart = { x, y } }
  lineTo(x: number, y: number) { if (this.pathStart) this.segments.push({ x1: this.pathStart.x, y1: this.pathStart.y, x2: x, y2: y, color: String(this.strokeStyle) }) }
  stroke() { this.strokeCount += 1 }
  strokeRect() {}
  roundRect() {}
  rect() {}
  arc() {}
  fill() { this.dotFills += 1 }
  save() { this.stack.push({ x: this.offsetX, y: this.offsetY, alpha: this.globalAlpha }) }
  restore() { const point = this.stack.pop(); if (point) { this.offsetX = point.x; this.offsetY = point.y; this.globalAlpha = point.alpha } }
  translate(x: number, y: number) { this.offsetX += x; this.offsetY += y }
  rotate() {}
  measureText(text: string) { return { width: Array.from(text).length * this.size() * 0.56 } as TextMetrics }
  fillText(text: string, x: number, y: number) { this.drawn.push({ text, x: x + this.offsetX, y: y + this.offsetY, alpha: this.globalAlpha }) }
  strokeText() {}
  scale() {}
  drawImage(source: CanvasImageSource, x: number, y: number, width: number, height: number) { this.images.push({ source, x, y, width, height }) }
}

class MockCanvas {
  width = 0
  height = 0
  className = ''
  style = { width: '', height: '' }
  context = new MockContext()
  getContext() { return this.context }
  setAttribute() {}
}

const baseSettings: HandwritingRenderSettings = {
  paperStyle: 'ruled',
  paperDimensions: { width: 210, height: 297, unit: 'mm' },
  margins: { top: 18, right: 18, bottom: 18, left: 22 },
  fontFamily: 'InkFlow_TestFont',
  fontSize: 18,
  lineSpacing: 1.7,
  variation: 0.68,
  pixelRatio: 1,
}

function render(text: string, overrides: Partial<HandwritingRenderSettings> = {}) {
  const canvases: MockCanvas[] = []
  const pages = renderHandwritingPages(text, { ...baseSettings, ...overrides }, () => {
    const canvas = new MockCanvas()
    canvases.push(canvas)
    return canvas as unknown as HTMLCanvasElement
  })
  return { pages, canvases }
}

test('empty content creates one clean paper page', () => {
  const { pages, canvases } = render('')
  assert.equal(pages.length, 1)
  assert.equal(canvases[0].context.drawn.length, 0)
  assert.ok(canvases[0].context.strokeCount > 0)
})

test('draws upper/lowercase, digits, and punctuation with the configured font', () => {
  const { canvases } = render('InkFlow ABC xyz 123!?.,')
  const context = canvases[0].context
  const drawn = context.drawn.map((glyph) => glyph.text).join('')
  for (const character of 'InkFlowABCxyz123!?. ,'.replaceAll(' ', '')) assert.ok(drawn.includes(character), `expected ${character} to be drawn`)
  assert.ok(context.font.includes('InkFlow_TestFont'))
})

test('preserves native font shaping by drawing complete shaped lines without per-glyph transforms', () => {
  const text = 'AV office café'
  const { canvases } = render(text, { preserveFontMetrics: true, realismLevel: 'high', characterSpacing: 5, wordSpacing: 8, baselineOffset: 5 })
  assert.deepEqual(canvases[0].context.drawn.map((glyph) => glyph.text), [text])
  assert.equal(canvases[0].context.drawn[0].x, baseSettings.margins.left * (96 / 25.4) + 12)
})

test('preserves special characters while wrapping and paginating', () => {
  const text = 'Résumé: café, 50% — data@local.test\nUnicode: naïve façade; “quotes” + symbols.'
  const { canvases } = render(text, {
    paperDimensions: { width: 52, height: 65, unit: 'mm' },
    margins: { top: 5, right: 5, bottom: 5, left: 5 },
    fontSize: 15,
    lineSpacing: 1.35,
  })
  const drawn = canvases.flatMap((canvas) => canvas.context.drawn.map((glyph) => glyph.text)).join('')
  assert.equal(drawn, text.replace(/\s/g, ''))
})

test('keeps paragraph breaks and automatically wraps long lines', () => {
  const paragraph = render('First line\n\nSecond paragraph')
  const first = paragraph.canvases[0].context.drawn.find((glyph) => glyph.text === 'F')!
  const second = paragraph.canvases[0].context.drawn.find((glyph) => glyph.text === 'S')!
  assert.ok(second.y - first.y >= baseSettings.fontSize * baseSettings.lineSpacing * 1.7)

  const wrapped = render('one two three four five six seven eight nine ten', {
    paperDimensions: { width: 50, height: 90, unit: 'mm' },
    margins: { top: 5, right: 5, bottom: 5, left: 5 },
    fontSize: 16,
    lineSpacing: 1.3,
  })
  assert.ok(wrapped.canvases[0].context.drawn.some((glyph) => glyph.y > wrapped.canvases[0].context.drawn[0].y))
})

test('applies alignment and vertical offset inside the shared page margins', () => {
  const left = render('short line', { realismLevel: 'minimal', randomSeed: 22 }).canvases[0].context.drawn[0]
  const center = render('short line', { realismLevel: 'minimal', randomSeed: 22, textAlignment: 'center' }).canvases[0].context.drawn[0]
  const right = render('short line', { realismLevel: 'minimal', randomSeed: 22, textAlignment: 'right' }).canvases[0].context.drawn[0]
  const shifted = render('short line', { realismLevel: 'minimal', randomSeed: 22, verticalOffset: 10 }).canvases[0].context.drawn[0]
  const bounds = getPageWritingBounds(210 * 96 / 25.4, { top: 18 * 96 / 25.4, right: 18 * 96 / 25.4, bottom: 18 * 96 / 25.4, left: 22 * 96 / 25.4 }, true)
  assert.ok(left.x >= 22 * 96 / 25.4 + 12 - 1)
  assert.ok(center.x > left.x && center.x < right.x)
  assert.ok(right.x > center.x)
  assert.ok(right.x < bounds.right)
  assert.ok(getPageWritingBounds(500, { top: 0, right: 50, bottom: 0, left: 50 }, false).left === 50)
  assert.ok(shifted.y > left.y + 30)
})

test('writing and wrapping stay inside the red-line and right-margin boundaries', () => {
  const settings = {
    paperDimensions: { width: 52, height: 70, unit: 'mm' as const },
    margins: { top: 5, right: 9, bottom: 5, left: 7 },
    fontSize: 14,
    lineSpacing: 1.25,
    realismLevel: 'minimal' as const,
    randomSeed: 12,
  }
  const width = 52 * 96 / 25.4
  const margins = { top: 5 * 96 / 25.4, right: 9 * 96 / 25.4, bottom: 5 * 96 / 25.4, left: 7 * 96 / 25.4 }
  const bounds = getPageWritingBounds(width, margins)
  for (const textAlignment of ['left', 'center', 'right'] as const) {
    const { pages, canvases } = render('A long sentence that must wrap at the right page margin and continue below.', { ...settings, textAlignment })
    const glyphs = canvases.flatMap((canvas) => canvas.context.drawn)
    assert.ok(pages.length >= 1)
    assert.ok(glyphs.every((glyph) => glyph.x >= bounds.left - 1), `${textAlignment} text must start after the red line`)
    assert.ok(glyphs.every((glyph) => glyph.x + 14 * 0.56 <= bounds.right), `${textAlignment} text must stay before the right margin`)
  }
})

test('renders the five paper types with distinct decorations while retaining legacy ruled defaults', () => {
  const classic = render('sample', { paperType: 'classic-ruled' }).canvases[0].context
  const sheet = render('sample', { paperType: 'assignment-sheet', topicText: 'Science' }).canvases[0].context
  const plain = render('sample', { paperType: 'plain' }).canvases[0].context
  const graph = render('sample', { paperType: 'graph' }).canvases[0].context
  const dotted = render('sample', { paperType: 'dotted' }).canvases[0].context
  const legacy = render('sample').canvases[0].context
  assert.ok(classic.segments.some((line) => line.y1 === line.y2))
  assert.ok(sheet.drawn.some((glyph) => glyph.text === 'Science'))
  assert.ok(sheet.drawn.some((glyph) => glyph.text === 'Teacher’s Signature'))
  assert.equal(plain.segments.length, 0)
  assert.ok(graph.segments.some((line) => line.x1 === line.x2))
  assert.ok(dotted.dotFills > plain.dotFills)
  assert.deepEqual(legacy.segments, classic.segments)
})

test('Assignment Sheet writing starts below its header and ends above the reserved footer', () => {
  const { canvases } = render('write here', { paperType: 'assignment-sheet', topicText: 'Topic' })
  const layout = canvases[0].context
  const text = layout.drawn.find((glyph) => glyph.text === 'w')!
  const headerLabel = layout.drawn.find((glyph) => glyph.text === 'Topic')!
  const signature = layout.drawn.find((glyph) => glyph.text === 'Teacher’s Signature')!
  assert.ok(text.y > headerLabel.y)
  assert.ok(text.y < signature.y)
  assert.ok(text.x >= baseSettings.margins.left * 96 / 25.4 + 12)
})

test('long content paginates and carries the paper style to every page', () => {
  const text = Array.from({ length: 75 }, (_, index) => `Paragraph ${index + 1}: words, punctuation, and numbers 123.`).join('\n\n')
  const ruled = render(text, { paperDimensions: { width: 70, height: 75, unit: 'mm' }, margins: { top: 5, right: 5, bottom: 5, left: 5 }, fontSize: 14, lineSpacing: 1.4 })
  assert.ok(ruled.pages.length > 1)
  assert.ok(ruled.canvases.every((canvas) => canvas.context.fills.includes('#fffdf7')))

  const plain = render('Plain paper', { paperStyle: 'plain', showMarginLine: false })
  const grid = render('Grid paper', { paperStyle: 'grid' })
  assert.equal(plain.canvases[0].context.fills[0], '#fffdf7')
  assert.equal(plain.canvases[0].context.strokeCount, 0)
  assert.ok(grid.canvases[0].context.strokeCount > 0)
})

test('optional red margin line works on plain and grid paper', () => {
  const plain = render('Plain paper', { paperStyle: 'plain', showMarginLine: true }).canvases[0].context
  const grid = render('Grid paper', { paperStyle: 'grid', showMarginLine: true }).canvases[0].context
  assert.equal(plain.strokeCount, 1)
  assert.ok(grid.strokeCount > 1)
})

test('ruled paper uses muted blue rules and a thin red writing boundary on warm paper', () => {
  const { canvases } = render('Fresh notebook paper')
  const context = canvases[0].context
  assert.equal(context.fills[0], '#fffdf7')
  assert.ok(context.gradientStops.some((color) => color.includes('0.045')), 'paper edge shading stays subtle')
  assert.ok(context.segments.some(({ y1, y2, color }) => y1 === y2 && color.includes('133, 164, 202')))
  assert.ok(context.segments.some(({ x1, x2, color }) => x1 === x2 && color.includes('213, 117, 117')))
})

test('date format and page number position settings are drawn on every rendered page', () => {
  const { canvases } = render('Page text', { showDate: true, dateFormat: 'iso', showPageNumbers: true, pageNumberPosition: 'top-right' })
  const decorations = canvases[0].context.drawn
  assert.ok(decorations.some(({ text }) => /^\d{4}-\d{2}-\d{2}$/.test(text)))
  assert.ok(decorations.some(({ text, y }) => text === '1' && y < 100))
})

test('interactive rendering can cap pages without changing uncapped export pagination', () => {
  const text = Array.from({ length: 100 }, (_, index) => `Page source ${index} has enough words to fill this small paper.`).join('\n')
  const limited = render(text, { paperDimensions: { width: 52, height: 58, unit: 'mm' }, margins: { top: 5, right: 5, bottom: 5, left: 5 }, maxPages: 2 })
  const complete = render(text, { paperDimensions: { width: 52, height: 58, unit: 'mm' }, margins: { top: 5, right: 5, bottom: 5, left: 5 } })
  assert.equal(limited.pages.length, 2)
  assert.ok(complete.pages.length > limited.pages.length)
})

test('natural variation is deterministic for repeatable live previews', () => {
  const first = render('A little natural variation.')
  const second = render('A little natural variation.')
  assert.deepEqual(first.canvases[0].context.drawn, second.canvases[0].context.drawn)

  const extended = render('A little natural variation. Added after the original text.')
  assert.deepEqual(first.canvases[0].context.drawn, extended.canvases[0].context.drawn.slice(0, first.canvases[0].context.drawn.length))
})

test('repeated characters receive subtle but distinct positioning', () => {
  const { canvases } = render('eeeeeeee', { realismLevel: 'high', randomSeed: 944 })
  const repeated = canvases[0].context.drawn.filter((glyph) => glyph.text === 'e')
  assert.equal(repeated.length, 8)
  assert.ok(new Set(repeated.map((glyph) => `${glyph.x.toFixed(3)}:${glyph.y.toFixed(3)}:${glyph.alpha.toFixed(4)}`)).size > 4)
})

test('changing the seed changes the layout while each seed remains repeatable', () => {
  const first = render('Steady letters', { realismLevel: 'natural', randomSeed: 31 })
  const repeated = render('Steady letters', { realismLevel: 'natural', randomSeed: 31 })
  const changed = render('Steady letters', { realismLevel: 'natural', randomSeed: 32 })
  assert.deepEqual(first.canvases[0].context.drawn, repeated.canvases[0].context.drawn)
  assert.notDeepEqual(first.canvases[0].context.drawn, changed.canvases[0].context.drawn)
})

test('realism levels provide increasing degrees of ink and positioning variation', () => {
  const text = 'Variation stays readable across a sentence.'
  const minimal = render(text, { realismLevel: 'minimal', randomSeed: 901 }).canvases[0].context.drawn
  const natural = render(text, { realismLevel: 'natural', randomSeed: 901 }).canvases[0].context.drawn
  const high = render(text, { realismLevel: 'high', randomSeed: 901 }).canvases[0].context.drawn
  const opacitySpread = (glyphs: typeof minimal) => Math.max(...glyphs.map((glyph) => glyph.alpha)) - Math.min(...glyphs.map((glyph) => glyph.alpha))
  assert.ok(opacitySpread(minimal) < opacitySpread(natural))
  assert.ok(opacitySpread(natural) < opacitySpread(high))
})

test('a different font family renders repeatably with the same selected seed', () => {
  const first = render('Letter rhythm', { fontFamily: 'Uploaded_Cursive', realismLevel: 'natural', randomSeed: 401 })
  const second = render('Letter rhythm', { fontFamily: 'Uploaded_Cursive', realismLevel: 'natural', randomSeed: 401 })
  assert.ok(first.canvases[0].context.font.includes('Uploaded_Cursive'))
  assert.deepEqual(first.canvases[0].context.drawn, second.canvases[0].context.drawn)
})

function personalGlyph(character: string, id: string, source: object, width = 12): RenderablePersonalGlyph {
  return { id, character, sourceSampleId: 'sheet', image: new Blob(['glyph']), source: source as CanvasImageSource, width, height: 20, baseline: 16, advance: width + 1, createdAt: '' }
}

test('personal renderer uses supplied bitmap glyphs and falls back for missing characters', () => {
  const personal = personalGlyph('a', 'a-1', { marker: 'hand-drawn-a' })
  const { canvases } = render('ab', { personalGlyphs: [personal], randomSeed: 12 })
  assert.equal(canvases[0].context.images.length, 1)
  assert.equal(canvases[0].context.images[0].source, personal.source)
  assert.ok(canvases[0].context.drawn.some((glyph) => glyph.text === 'b'))
})

test('alternate glyph images are selected deterministically only from supplied versions', () => {
  const alternates = [personalGlyph('a', 'a-1', { version: 1 }), personalGlyph('a', 'a-2', { version: 2 })]
  const first = render('aaaaaaaaaaaa', { personalGlyphs: alternates, randomSeed: 824 })
  const again = render('aaaaaaaaaaaa', { personalGlyphs: alternates, randomSeed: 824 })
  const firstSources = first.canvases[0].context.images.map((item) => item.source)
  const againSources = again.canvases[0].context.images.map((item) => item.source)
  assert.deepEqual(firstSources, againSources)
  assert.equal(new Set(firstSources).size, 2)
})

test('personal glyph rendering remains available across multiple pages', () => {
  const personal = personalGlyph('a', 'a-1', { marker: 'sample' })
  const { pages, canvases } = render('a '.repeat(800), { personalGlyphs: [personal], paperDimensions: { width: 55, height: 60, unit: 'mm' }, margins: { top: 5, right: 5, bottom: 5, left: 5 }, fontSize: 15, lineSpacing: 1.4, randomSeed: 91 })
  assert.ok(pages.length > 1)
  assert.ok(canvases.every((canvas) => canvas.context.images.length > 0))
})
