import { fontFamilyFor, fontShorthandFor, loadFontFace } from '../fonts/fontFace.ts'
import { iterateHandwritingPages } from '../rendering/handwritingRenderer.ts'
import { loadRenderableGlyphs } from '../rendering/personalGlyphs.ts'
import { assignmentRenderText } from '../rendering/notebookText.ts'
import type { RenderablePersonalGlyph } from '../rendering/personalGlyphs.ts'
import { handwritingStorage } from '../storage/indexedDb.ts'
import type { Assignment, HandwritingFont, PaperDimensions } from '../types'

export type ImageFormat = 'png' | 'jpg'
export const IMAGE_EXPORT_DPI = 300 as const

export interface ImageExportSettings {
  format: ImageFormat
}

export interface GeneratedImagePage {
  pageNumber: number
  width: number
  height: number
  format: ImageFormat
  image: Blob
  thumbnail: Blob
  filename: string
}

export interface ImageGenerationProgress { pageNumber: number }
type CanvasFactory = () => HTMLCanvasElement

const CSS_PX_PER_INCH = 96
const MM_PER_INCH = 25.4
const THUMBNAIL_MAX_WIDTH = 480
const JPEG_QUALITY = 0.94
const MAX_GALLERY_IMAGE_BYTES = 400 * 1024 * 1024

function nextFrame() { return new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0)) }

export function getImageDimensions(dimensions: PaperDimensions) {
  return { width: Math.round(dimensions.width * IMAGE_EXPORT_DPI / MM_PER_INCH), height: Math.round(dimensions.height * IMAGE_EXPORT_DPI / MM_PER_INCH) }
}

export function selectGeneratedPages(pages: GeneratedImagePage[], selectedPageNumbers: Set<number>) {
  return pages.filter((page) => selectedPageNumbers.has(page.pageNumber))
}

export function normalizeImageFilename(title: string, pageNumber: number, format: ImageFormat) {
  const base = (title.trim() || 'inkflow-assignment').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').trim() || 'inkflow-assignment'
  return `${base}-page-${String(pageNumber).padStart(3, '0')}.${format}`
}

function blobFromDataUrl(dataUrl: string, mimeType: string) {
  const encoded = dataUrl.split(',')[1]
  if (!encoded) throw new Error('The browser returned invalid image data.')
  const binary = atob(encoded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type: mimeType })
}

function canvasBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number) {
  if (typeof canvas.toBlob !== 'function') {
    try { return Promise.resolve(blobFromDataUrl(canvas.toDataURL(mimeType, quality), mimeType)) }
    catch (error) { return Promise.reject(error) }
  }
  return new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The browser could not encode this page image. Try JPG format or a shorter assignment.')), mimeType, quality)
    } catch (error) { reject(error) }
  })
}

function writeUint32(bytes: Uint8Array, offset: number, value: number) {
  bytes[offset] = value >>> 24
  bytes[offset + 1] = value >>> 16
  bytes[offset + 2] = value >>> 8
  bytes[offset + 3] = value
}

function readUint32(bytes: Uint8Array, offset: number) {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0
}

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Uint8Array) {
  const chunk = new Uint8Array(data.length + 12)
  writeUint32(chunk, 0, data.length)
  for (let index = 0; index < 4; index += 1) chunk[4 + index] = type.charCodeAt(index)
  chunk.set(data, 8)
  writeUint32(chunk, 8 + data.length, crc32(chunk.subarray(4, 8 + data.length)))
  return chunk
}

function joinBytes(parts: Uint8Array[]) {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const joined = new Uint8Array(total)
  let offset = 0
  for (const part of parts) { joined.set(part, offset); offset += part.length }
  return joined
}

function setPngDpi(bytes: Uint8Array, dpi: number) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  if (bytes.length < 33 || signature.some((value, index) => bytes[index] !== value)) throw new Error('The browser returned invalid PNG data.')
  const pixelsPerMeter = Math.round(dpi / 0.0254)
  const physicalData = new Uint8Array(9)
  writeUint32(physicalData, 0, pixelsPerMeter)
  writeUint32(physicalData, 4, pixelsPerMeter)
  physicalData[8] = 1
  const physicalChunk = pngChunk('pHYs', physicalData)
  const parts: Uint8Array[] = [bytes.subarray(0, 8)]
  let offset = 8
  let replaced = false
  while (offset + 12 <= bytes.length) {
    const length = readUint32(bytes, offset)
    const end = offset + length + 12
    if (end > bytes.length) throw new Error('The browser returned a truncated PNG image.')
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7])
    if (type === 'pHYs') {
      if (!replaced) parts.push(physicalChunk)
      replaced = true
    } else {
      parts.push(bytes.subarray(offset, end))
      if (type === 'IHDR' && !replaced) { parts.push(physicalChunk); replaced = true }
    }
    offset = end
    if (type === 'IEND') break
  }
  if (offset !== bytes.length && offset + 12 > bytes.length) throw new Error('The browser returned a truncated PNG image.')
  if (!replaced) throw new Error('The browser returned a PNG without a valid header.')
  return joinBytes(parts)
}

function setJpegDpi(bytes: Uint8Array, dpi: number) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('The browser returned invalid JPG data.')
  let offset = 2
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) { offset += 1; continue }
    while (bytes[offset] === 0xff) offset += 1
    const marker = bytes[offset++]
    if (marker === 0xd9 || marker === 0xda) break
    if (marker >= 0xd0 && marker <= 0xd7 || marker === 0x01) continue
    if (offset + 2 > bytes.length) break
    const length = (bytes[offset] << 8) | bytes[offset + 1]
    if (length < 2 || offset + length > bytes.length) break
    const data = offset + 2
    if (marker === 0xe0 && length >= 16 && String.fromCharCode(...bytes.subarray(data, data + 5)) === 'JFIF\0') {
      bytes[data + 7] = 1
      bytes[data + 8] = dpi >>> 8
      bytes[data + 9] = dpi & 0xff
      bytes[data + 10] = dpi >>> 8
      bytes[data + 11] = dpi & 0xff
      return bytes
    }
    offset += length
  }
  const app0 = new Uint8Array([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, dpi >>> 8, dpi & 0xff, dpi >>> 8, dpi & 0xff, 0x00, 0x00])
  return joinBytes([bytes.subarray(0, 2), app0, bytes.subarray(2)])
}

async function addDpiMetadata(blob: Blob, format: ImageFormat, dpi: number) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const tagged = format === 'png' ? setPngDpi(bytes, dpi) : setJpegDpi(bytes, dpi)
  return new Blob([tagged], { type: format === 'png' ? 'image/png' : 'image/jpeg' })
}

async function createThumbnail(source: HTMLCanvasElement, createCanvas: CanvasFactory) {
  const thumbnail = createCanvas()
  const scale = Math.min(1, THUMBNAIL_MAX_WIDTH / source.width)
  thumbnail.width = Math.max(1, Math.round(source.width * scale))
  thumbnail.height = Math.max(1, Math.round(source.height * scale))
  try {
    const context = thumbnail.getContext('2d')
    if (!context) throw new Error('The browser could not create a thumbnail canvas.')
    context.drawImage(source, 0, 0, thumbnail.width, thumbnail.height)
    return await canvasBlob(thumbnail, 'image/png')
  } finally { thumbnail.width = 0; thumbnail.height = 0 }
}

export async function generateAssignmentImages(
  assignment: Assignment,
  font: HandwritingFont | undefined,
  settings: ImageExportSettings,
  onProgress: (progress: ImageGenerationProgress) => void = () => {},
  createCanvas: CanvasFactory = () => document.createElement('canvas'),
  personalGlyphsOverride?: RenderablePersonalGlyph[],
): Promise<GeneratedImagePage[]> {
  const text = assignmentRenderText(assignment.title, assignment.content, assignment.paperType)
  const fontFamily = font ? fontFamilyFor(font.id) : 'Arial'
  if (font) {
    await loadFontFace(font)
    await document.fonts.load(fontShorthandFor(font, assignment.fontSize), text)
  }
  let personalGlyphs: RenderablePersonalGlyph[] = []
  if (assignment.handwritingMode === 'personal') {
    const usedCharacters = new Set(Array.from(text))
    personalGlyphs = personalGlyphsOverride
      ? personalGlyphsOverride.filter((glyph) => usedCharacters.has(glyph.character))
      : await loadRenderableGlyphs((await handwritingStorage.getGlyphs()).filter((glyph) => usedCharacters.has(glyph.character)))
  }

  const dimensions = assignment.paperDimensions
  const renderSettings = {
    paperStyle: assignment.paperStyle,
    paperType: assignment.paperType,
    paperDimensions: dimensions,
    margins: assignment.margins,
    fontFamily,
    fontSize: assignment.fontSize,
    lineSpacing: assignment.lineSpacing,
    realismLevel: assignment.handwritingRealism,
    randomSeed: assignment.randomSeed,
    personalGlyphs,
    characterSpacing: assignment.characterSpacing,
    wordSpacing: assignment.wordSpacing,
    baselineOffset: assignment.baselineOffset,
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
    resolutionDpi: IMAGE_EXPORT_DPI,
    pixelRatio: IMAGE_EXPORT_DPI / CSS_PX_PER_INCH,
    preserveFontMetrics: Boolean(font && assignment.handwritingMode === 'font'),
    fontStyle: font?.style && /italic|oblique/i.test(font.style) ? 'italic' as const : 'normal' as const,
    fontWeight: font?.weight ?? 400,
  }
  const mimeType = settings.format === 'png' ? 'image/png' : 'image/jpeg'
  const pages: GeneratedImagePage[] = []
  let generatedBytes = 0
  for (const page of iterateHandwritingPages(text, renderSettings, createCanvas)) {
    onProgress({ pageNumber: page.pageNumber })
    await nextFrame()
    try {
      const width = page.canvas.width
      const height = page.canvas.height
      const thumbnail = await createThumbnail(page.canvas, createCanvas)
      const encoded = await canvasBlob(page.canvas, mimeType, settings.format === 'jpg' ? JPEG_QUALITY : undefined)
      const image = await addDpiMetadata(encoded, settings.format, IMAGE_EXPORT_DPI)
      generatedBytes += image.size + thumbnail.size
      if (generatedBytes > MAX_GALLERY_IMAGE_BYTES) throw new Error('This gallery would exceed 400 MB in this browser session. Try JPG format or generate a shorter assignment.')
      pages.push({ pageNumber: page.pageNumber, width, height, format: settings.format, image, thumbnail, filename: normalizeImageFilename(assignment.title, page.pageNumber, settings.format) })
    } finally {
      page.canvas.width = 0
      page.canvas.height = 0
    }
    await nextFrame()
  }
  return pages
}

export function downloadGeneratedImage(page: GeneratedImagePage) {
  const url = URL.createObjectURL(page.image)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = page.filename
  anchor.style.display = 'none'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
