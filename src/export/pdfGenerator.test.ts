import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import test from 'node:test'
import { generateAssignmentPdf, getExportDimensions, normalizePdfFilename, parsePageRange } from './pdfGenerator.ts'
import type { PdfExportSettings } from './pdfGenerator.ts'
import type { Assignment, HandwritingFont } from '../types/index.ts'
import type { RenderablePersonalGlyph } from '../rendering/personalGlyphs.ts'

function crc32(data: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of data) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Uint8Array) {
  const name = Buffer.from(type)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crcInput = Buffer.concat([name, Buffer.from(data)])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(crcInput))
  return Buffer.concat([length, name, Buffer.from(data), crc])
}

function onePixelPng() {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(1, 0)
  header.writeUInt32BE(1, 4)
  header[8] = 8
  header[9] = 6
  const pixels = deflateSync(Buffer.from([0, 255, 255, 255, 255]))
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header), pngChunk('IDAT', pixels), pngChunk('IEND', Buffer.alloc(0)),
  ]).toString('base64')
}

const samplePng = `data:image/png;base64,${onePixelPng()}`

class FakeContext {
  font = '18px Arial'
  fillStyle = '#000'
  strokeStyle = '#000'
  lineWidth = 1
  textBaseline = 'alphabetic'
  backgrounds: string[] = []
  drawn: string[] = []
  measureText(text: string) { return { width: Array.from(text).length * 9 } }
  setTransform() {}
  fillRect() { this.backgrounds.push(String(this.fillStyle)) }
  beginPath() {}
  strokeRect() {}
  roundRect() {}
  rect() {}
  arc() {}
  fill() {}
  moveTo() {}
  lineTo() {}
  stroke() {}
  save() {}
  restore() {}
  translate() {}
  rotate() {}
  scale() {}
  strokeText() {}
  fillText(text: string) { this.drawn.push(text) }
  drawImage() {}
}

class FakeCanvas {
  private currentWidth = 0
  firstBitmapWidth = 0
  get width() { return this.currentWidth }
  set width(value: number) { this.currentWidth = value; if (value > 0 && !this.firstBitmapWidth) this.firstBitmapWidth = value }
  height = 0
  style = { width: '', height: '' }
  context = new FakeContext()
  getContext() { return this.context }
  toDataURL() { return samplePng }
  toBlob(callback: BlobCallback) { callback(new Blob([Buffer.from(samplePng.split(',')[1], 'base64')], { type: 'image/png' })) }
}

const assignment: Assignment = {
  id: 'export-test', title: 'Local Test Assignment', content: 'Hello, world!\n\nThis is a PDF export test.',
  handwritingFontId: null, paperStyle: 'ruled', fontSize: 18, lineSpacing: 1.7, handwritingRealism: 'natural', randomSeed: 1337,
  handwritingMode: 'font', characterSpacing: 0, wordSpacing: 0, baselineOffset: 0,
  margins: { top: 18, right: 18, bottom: 18, left: 22 }, createdAt: '', updatedAt: '',
  paperDimensions: { width: 210, height: 297, unit: 'mm' }, textAlignment: 'left', showDate: false, dateFormat: 'locale', showPageNumbers: false, pageNumberPosition: 'bottom-right',
  notebookLineSpacing: 8, notebookLineColor: '#85a4ca', showMarginLine: true, verticalOffset: 0,
}

const settings: PdfExportSettings = {
  paperSize: 'a4', orientation: 'portrait', pageSelection: 'all', pageRange: '1', filename: 'test.pdf',
}

function factory(canvases: FakeCanvas[]) {
  return () => {
    const canvas = new FakeCanvas()
    canvases.push(canvas)
    return canvas as unknown as HTMLCanvasElement
  }
}

async function makePdf(overrides: Partial<PdfExportSettings> = {}, content = assignment.content, paperStyle = assignment.paperStyle, assignmentOverrides: Partial<Assignment> = {}, glyphs?: RenderablePersonalGlyph[]) {
  const canvases: FakeCanvas[] = []
  const blob = await generateAssignmentPdf({ ...assignment, ...assignmentOverrides, content, paperStyle }, undefined, { ...settings, ...overrides }, () => {}, factory(canvases), glyphs)
  const bytes = Buffer.from(await blob.arrayBuffer())
  return { blob, bytes, canvases }
}

function pageCount(pdf: Buffer) {
  return [...pdf.toString('latin1').matchAll(/\/Type\s*\/Page\b/g)].length
}

test('exports a single A4 portrait page as a readable PDF document', async () => {
  const { blob, bytes } = await makePdf()
  assert.equal(blob.type, 'application/pdf')
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
  assert.ok(bytes.toString('latin1').includes('startxref'))
  assert.ok(bytes.toString('latin1').trimEnd().endsWith('%%EOF'))
  assert.equal(pageCount(bytes), 1)
  const mediaBox = /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/.exec(bytes.toString('latin1'))
  assert.ok(mediaBox)
  assert.ok(Math.abs(Number(mediaBox[1]) - 595.28) < 0.02)
  assert.ok(Math.abs(Number(mediaBox[2]) - 841.89) < 0.02)
})

test('exports long assignments to multiple pages and honors selected page ranges', async () => {
  const longText = Array.from({ length: 1300 }, (_, index) => `Line ${index + 1}: ink flow, 123 punctuation!`).join('\n')
  const allPages = await makePdf({}, longText, assignment.paperStyle, { paperDimensions: { width: 148, height: 210, unit: 'mm' } })
  assert.ok(pageCount(allPages.bytes) > 1)
  assert.ok(allPages.canvases.every((canvas) => canvas.width === 0 && canvas.height === 0), 'each page bitmap should be released after export')

  const selected = await makePdf({ pageSelection: 'selected', pageRange: '2' }, longText, assignment.paperStyle, { paperDimensions: { width: 148, height: 210, unit: 'mm' } })
  assert.equal(pageCount(selected.bytes), 1)
})

test('exports each paper background through the shared Canvas renderer', async () => {
  for (const [paperStyle, expected] of [['ruled', '#fffdf7'], ['plain', '#fffdf7'], ['grid', '#fffdf7']] as const) {
    const { canvases } = await makePdf({}, assignment.content, paperStyle)
    // The assignment paper style is passed to the same shared renderer used in preview.
    assert.ok(canvases[0].context.backgrounds.includes(expected), `${paperStyle} paper should paint its page background`)
  }
})

test('PDF uses the Assignment Sheet header and footer from the shared renderer', async () => {
  const { bytes, canvases } = await makePdf({}, assignment.content, assignment.paperStyle, { title: 'History', paperType: 'assignment-sheet' })
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
  for (const field of ['Topic', 'Date', 'Page No.', 'History', 'Teacher’s Signature']) {
    assert.ok(canvases[0].context.drawn.includes(field), `${field} should appear in the Assignment Sheet PDF page bitmap`)
  }
})

test('PDF rendering accepts each realism setting and a fixed variation seed', async () => {
  for (const handwritingRealism of ['minimal', 'natural', 'high'] as const) {
    const { bytes } = await makePdf({}, assignment.content, assignment.paperStyle, { handwritingRealism, randomSeed: 2026 })
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
    assert.equal(pageCount(bytes), 1)
  }
})

test('PDF export accepts local personal glyphs while preserving missing-font fallback', async () => {
  const glyph: RenderablePersonalGlyph = {
    id: 'local-a', character: 'a', image: new Blob(['local glyph']), width: 12, height: 20,
    baseline: 16, advance: 13, sourceSampleId: 'sheet', createdAt: '', source: {} as CanvasImageSource,
  }
  const { bytes } = await makePdf({}, 'a mixed page', assignment.paperStyle, { handwritingMode: 'personal' }, [glyph])
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
  assert.equal(pageCount(bytes), 1)
})

test('preserves each assignment paper size at a fixed 300 DPI bitmap', async () => {
  for (const paperDimensions of [{ width: 148, height: 210, unit: 'mm' as const }, { width: 215.9, height: 279.4, unit: 'mm' as const }, { width: 120, height: 240, unit: 'mm' as const }]) {
    const { bytes, canvases } = await makePdf({}, assignment.content, assignment.paperStyle, { paperDimensions })
    const mediaBox = /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/.exec(bytes.toString('latin1'))
    assert.ok(mediaBox)
    assert.ok(Math.abs(Number(mediaBox[1]) - paperDimensions.width / 25.4 * 72) < 0.03)
    assert.ok(Math.abs(Number(mediaBox[2]) - paperDimensions.height / 25.4 * 72) < 0.03)
    assert.equal(canvases[0].firstBitmapWidth, Math.round(paperDimensions.width * 300 / 25.4))
    assert.equal(canvases[0].width, 0)
  }
})

test('paper size and orientation choices map to exact page dimensions', () => {
  assert.deepEqual(getExportDimensions('a4', 'portrait'), { width: 210, height: 297, unit: 'mm' })
  assert.deepEqual(getExportDimensions('a5', 'landscape'), { width: 210, height: 148, unit: 'mm' })
  assert.deepEqual(getExportDimensions('letter', 'landscape'), { width: 279.4, height: 215.9, unit: 'mm' })
})

test('validates page selections and rejects malformed ranges', () => {
  assert.deepEqual([...parsePageRange('1, 3-5')], [1, 3, 4, 5])
  assert.throws(() => parsePageRange('3-1'), /low to high/)
  assert.throws(() => parsePageRange('1, two'), /not a valid page/)
})

test('rejects out-of-range page selections and sanitizes filenames', async () => {
  const canvases: FakeCanvas[] = []
  await assert.rejects(generateAssignmentPdf(assignment, undefined, { ...settings, pageSelection: 'selected', pageRange: '4' }, () => {}, factory(canvases)), /outside this document/)
  assert.equal(normalizePdfFilename('Final/report?.pdf', 'assignment'), 'Final-report-.pdf')
})

test('renders selected custom font with native shaping in the PDF renderer', async () => {
  const canvases: FakeCanvas[] = []
  const customFont: HandwritingFont = { id: 'custom-export-font', name: 'Custom', style: 'Italic', weight: 700, file: new Blob([new Uint8Array([0, 1, 0, 0, ...Array(8).fill(0)])]), preview: '', createdAt: '' }
  const originalFontFace = globalThis.FontFace
  const originalDocument = globalThis.document
  const faces: unknown[] = []
  class TestFontFace {
    family: string
    source: unknown
    constructor(family: string, source: unknown) { this.family = family; this.source = source }
    async load() { return this as unknown as FontFace }
  }
  Object.defineProperty(globalThis, 'FontFace', { configurable: true, value: TestFontFace })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { fonts: { add: (face: unknown) => faces.push(face), delete: () => true, load: async () => [] } } })
  try {
    await generateAssignmentPdf(assignment, customFont, settings, () => {}, factory(canvases))
    assert.equal(faces.length, 1)
    assert.ok(canvases[0].context.font.includes('italic 700 18px "InkFlow_customexportfont"'))
    assert.ok(canvases[0].context.drawn.includes('Hello, world!'))
  } finally {
    Object.defineProperty(globalThis, 'FontFace', { configurable: true, value: originalFontFace })
    Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument })
  }
})
