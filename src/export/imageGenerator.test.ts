import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import test from 'node:test'
import { generateAssignmentImages, getImageDimensions, selectGeneratedPages } from './imageGenerator.ts'
import type { GeneratedImagePage } from './imageGenerator.ts'
import { renderHandwritingPages } from '../rendering/handwritingRenderer.ts'
import type { RenderablePersonalGlyph } from '../rendering/personalGlyphs.ts'
import type { Assignment } from '../types/index.ts'

function crc32(data: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of data) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Uint8Array) {
  const chunk = new Uint8Array(data.length + 12)
  new DataView(chunk.buffer).setUint32(0, data.length)
  chunk.set(new TextEncoder().encode(type), 4)
  chunk.set(data, 8)
  new DataView(chunk.buffer).setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)))
  return chunk
}

function onePixelPng() {
  const header = new Uint8Array(13)
  new DataView(header.buffer).setUint32(0, 1)
  new DataView(header.buffer).setUint32(4, 1)
  header[8] = 8
  header[9] = 6
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', header), pngChunk('IDAT', new Uint8Array(deflateSync(new Uint8Array([0, 255, 255, 255, 255])))), pngChunk('IEND', new Uint8Array())]
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) { output.set(part, offset); offset += part.length }
  return output
}

const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x60, 0x00, 0x60, 0x00, 0x00, 0xff, 0xd9])
const pngBytes = onePixelPng()

class FakeContext {
  font = '18px Arial'
  fillStyle = '#000'
  strokeStyle = '#000'
  lineWidth = 1
  globalAlpha = 1
  textBaseline = 'alphabetic'
  drawn: string[] = []
  backgrounds: string[] = []
  imageCount = 0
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
  measureText(text: string) { return { width: Array.from(text).length * 9 } }
  fillText(text: string) { this.drawn.push(text) }
  drawImage() { this.imageCount += 1 }
}

class FakeCanvas {
  width = 0
  height = 0
  firstWidth = 0
  style = { width: '', height: '' }
  context = new FakeContext()
  readonly encodedTypes: string[] = []
  getContext() { return this.context }
  toBlob(callback: BlobCallback, type = 'image/png') {
    this.encodedTypes.push(type)
    callback(new Blob([type === 'image/jpeg' ? jpegBytes : pngBytes], { type }))
  }
  setSize(width: number, height: number) { this.width = width; this.height = height; if (width && !this.firstWidth) this.firstWidth = width }
}

function canvasFactory(canvases: FakeCanvas[]) {
  return () => { const canvas = new FakeCanvas(); canvases.push(canvas); return canvas as unknown as HTMLCanvasElement }
}

const assignment: Assignment = {
  id: 'images-test', title: 'Image Export', content: 'Page one has a line.\nPage two follows.', handwritingFontId: null,
  paperStyle: 'ruled', fontSize: 18, lineSpacing: 1.7, handwritingRealism: 'natural', randomSeed: 17, handwritingMode: 'font',
  characterSpacing: 0, wordSpacing: 0, baselineOffset: 0, margins: { top: 18, right: 18, bottom: 18, left: 22 },
  paperDimensions: { width: 210, height: 297, unit: 'mm' }, textAlignment: 'left', showDate: false, dateFormat: 'locale',
  showPageNumbers: true, pageNumberPosition: 'bottom-right', notebookLineSpacing: 8, notebookLineColor: '#85a4ca', showMarginLine: true,
  verticalOffset: 0, createdAt: '', updatedAt: '',
}

async function generate(format: 'png' | 'jpg', value = assignment) {
  const canvases: FakeCanvas[] = []
  const progress: number[] = []
  const pages = await generateAssignmentImages(value, undefined, { format }, ({ pageNumber }) => progress.push(pageNumber), canvasFactory(canvases))
  return { pages, canvases, progress }
}

function pngDensity(blob: Blob) {
  return blob.arrayBuffer().then((buffer) => {
    const data = new Uint8Array(buffer)
    for (let offset = 8; offset + 12 <= data.length;) {
      const length = new DataView(data.buffer, data.byteOffset + offset, 4).getUint32(0)
      const type = new TextDecoder().decode(data.subarray(offset + 4, offset + 8))
      if (type === 'pHYs') return new DataView(data.buffer, data.byteOffset + offset + 8, 9).getUint32(0)
      offset += length + 12
    }
    return 0
  })
}

test('generates PNG pages at 300 DPI with physical dimensions and density metadata', async () => {
  const { pages, canvases } = await generate('png')
  assert.equal(pages.length, 1)
  assert.equal(pages[0].image.type, 'image/png')
  assert.deepEqual({ width: pages[0].width, height: pages[0].height }, getImageDimensions(assignment.paperDimensions))
  assert.equal(Math.round((await pngDensity(pages[0].image)) * 0.0254), 300)
  assert.ok(canvases.every((canvas) => canvas.width === 0 && canvas.height === 0), 'render and thumbnail canvases are released')
})

test('generates JPG pages at the fixed high-quality resolution and writes density metadata', async () => {
  const { pages, canvases } = await generate('jpg')
  const page = pages[0]
  const bytes = new Uint8Array(await page.image.arrayBuffer())
  assert.equal(page.image.type, 'image/jpeg')
  assert.deepEqual({ width: page.width, height: page.height }, getImageDimensions(assignment.paperDimensions))
  assert.equal(bytes[13], 1)
  assert.equal((bytes[14] << 8) | bytes[15], 300)
  assert.equal((bytes[16] << 8) | bytes[17], 300)
  assert.ok(canvases.some((canvas) => canvas.encodedTypes.includes('image/jpeg')))
})

test('streams multi-page image rendering and reports page progress', async () => {
  const content = Array.from({ length: 100 }, (_, index) => `Line ${index + 1} fills the small sheet.`).join('\n')
  const smallPage = { ...assignment, content, paperDimensions: { width: 70, height: 75, unit: 'mm' as const }, margins: { top: 5, right: 5, bottom: 5, left: 5 } }
  const { pages, progress } = await generate('png', smallPage)
  assert.ok(pages.length > 1)
  assert.deepEqual({ width: pages[0].width, height: pages[0].height }, getImageDimensions(smallPage.paperDimensions))
  assert.deepEqual(progress, pages.map((page) => page.pageNumber))
  assert.deepEqual(pages.map((page) => page.pageNumber), pages.map((_, index) => index + 1))
})

test('image generation retains personal glyph rendering for local handwriting', async () => {
  const canvases: FakeCanvas[] = []
  const glyph: RenderablePersonalGlyph = { id: 'sample-a', character: 'a', image: new Blob(['a']), source: {} as CanvasImageSource, width: 12, height: 20, baseline: 16, advance: 13, sourceSampleId: 'sheet', createdAt: '' }
  await generateAssignmentImages({ ...assignment, title: '', content: 'a only', handwritingMode: 'personal' }, undefined, { format: 'png' }, () => {}, canvasFactory(canvases), [glyph])
  assert.equal(canvases[0].context.imageCount, 1, 'the shared renderer draws the supplied personal glyph')
})

test('page selection filters gallery items without changing generated output', async () => {
  const pages: GeneratedImagePage[] = [1, 2, 3].map((pageNumber) => ({ ...({} as GeneratedImagePage), pageNumber }))
  assert.deepEqual(selectGeneratedPages(pages, new Set([1, 3])).map((page) => page.pageNumber), [1, 3])
  assert.deepEqual(selectGeneratedPages(pages, new Set([1, 2, 3])).map((page) => page.pageNumber), [1, 2, 3])
})

test('image pages use the same page layout and handwriting renderer', async () => {
  const canvases: FakeCanvas[] = []
  const generated = await generateAssignmentImages(assignment, undefined, { format: 'png' }, () => {}, canvasFactory(canvases))
  const rendered = renderHandwritingPages(`${assignment.title}\n\n${assignment.content}`, {
    paperStyle: assignment.paperStyle, paperDimensions: assignment.paperDimensions, margins: assignment.margins, fontFamily: 'Arial',
    fontSize: assignment.fontSize, lineSpacing: assignment.lineSpacing, realismLevel: assignment.handwritingRealism, randomSeed: assignment.randomSeed,
    textAlignment: assignment.textAlignment, notebookLineSpacing: assignment.notebookLineSpacing, notebookLineColor: assignment.notebookLineColor,
    showMarginLine: assignment.showMarginLine, showDate: assignment.showDate, dateFormat: assignment.dateFormat,
    showPageNumbers: assignment.showPageNumbers, pageNumberPosition: assignment.pageNumberPosition, verticalOffset: assignment.verticalOffset,
    pixelRatio: 300 / 96, resolutionDpi: 300,
  }, canvasFactory([]))
  assert.deepEqual(canvases[0].context.drawn, rendered[0].canvas.getContext('2d') && (rendered[0].canvas as unknown as FakeCanvas).context.drawn)
  assert.equal(generated[0].pageNumber, rendered[0].pageNumber)
  assert.deepEqual(canvases[0].context.backgrounds, (rendered[0].canvas as unknown as FakeCanvas).context.backgrounds)
})

test('assignment sheet headers and body are included in generated image rendering', async () => {
  const canvases: FakeCanvas[] = []
  const sheet = { ...assignment, title: 'Science', content: 'Write below the header.', paperType: 'assignment-sheet' as const }
  await generateAssignmentImages(sheet, undefined, { format: 'png' }, () => {}, canvasFactory(canvases))
  assert.ok(canvases[0].context.drawn.includes('Science'))
  assert.ok(canvases[0].context.drawn.includes('Topic'))
  assert.ok(canvases[0].context.drawn.includes('Teacher’s Signature'))
  assert.ok(canvases[0].context.drawn.join('').includes('Writebelowtheheader.'))
})
