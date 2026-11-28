import type { HandwritingSample, PersonalGlyph } from '../types'

const MAX_SAMPLE_BYTES = 15 * 1024 * 1024
const MAX_SAMPLE_DIMENSION = 8000
const MAX_SAMPLE_PIXELS = 24_000_000
const MAX_GLYPH_PIXELS = 4_000_000

export interface DecodedSampleDimensions {
  width: number
  height: number
  close?: () => void
}

export function decodeHandwritingImage(blob: Blob): Promise<CanvasImageSource & DecodedSampleDimensions> {
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob)
  return new Promise((resolve, reject) => {
    const image = new Image()
    const url = URL.createObjectURL(blob)
    image.onload = () => { URL.revokeObjectURL(url); resolve(image as CanvasImageSource & DecodedSampleDimensions) }
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This browser could not decode the handwriting image.')) }
    image.src = url
  })
}

export async function prepareHandwritingSample(
  file: File,
  decode: (file: Blob) => Promise<DecodedSampleDimensions> = decodeHandwritingImage,
): Promise<HandwritingSample> {
  const extensionType = /\.png$/i.test(file.name) ? 'image/png' : /\.(jpe?g)$/i.test(file.name) ? 'image/jpeg' : undefined
  const mimeType = file.type || extensionType
  if (!extensionType || !mimeType || !['image/png', 'image/jpeg'].includes(mimeType) || mimeType !== extensionType) {
    throw new Error('Choose a PNG or JPG/JPEG reference sheet.')
  }
  if (!file.size || file.size > MAX_SAMPLE_BYTES) throw new Error('Each handwriting sheet must be smaller than 15 MB.')
  const bitmap = await decode(file)
  try {
    if (!bitmap.width || !bitmap.height) throw new Error('This image has invalid dimensions.')
    if (bitmap.width > MAX_SAMPLE_DIMENSION || bitmap.height > MAX_SAMPLE_DIMENSION) throw new Error('Reference sheets must be no larger than 8000 × 8000 pixels.')
    if (bitmap.width * bitmap.height > MAX_SAMPLE_PIXELS) throw new Error('This image has too many pixels to edit reliably. Resize it to 24 megapixels or less and try again.')
    return {
      id: crypto.randomUUID(), name: file.name, mimeType,
      image: file.slice(0, file.size, mimeType), width: bitmap.width, height: bitmap.height,
      createdAt: new Date().toISOString(),
    }
  } finally { bitmap.close?.() }
}

export interface GlyphCrop {
  x: number
  y: number
  width: number
  height: number
}

export function reassignPersonalGlyph(glyph: PersonalGlyph, character: string): PersonalGlyph {
  if (Array.from(character).length !== 1) throw new Error('Map a glyph to exactly one character.')
  return { ...glyph, character }
}

export async function createPersonalGlyph(
  source: CanvasImageSource,
  crop: GlyphCrop,
  character: string,
  sourceSampleId: string,
  baselinePercent = 80,
  advancePercent = 100,
  createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas'),
): Promise<PersonalGlyph> {
  if (Array.from(character).length !== 1) throw new Error('Map a glyph to exactly one character.')
  if (![crop.x, crop.y, crop.width, crop.height].every(Number.isFinite) || crop.x < 0 || crop.y < 0 || crop.width < 2 || crop.height < 2) {
    throw new Error('Choose a crop at least 2 × 2 pixels in size.')
  }
  if (crop.width * crop.height > MAX_GLYPH_PIXELS) throw new Error('A glyph crop must be 4 megapixels or smaller. Tighten the crop around the character and try again.')
  const canvas = createCanvas()
  canvas.width = Math.round(crop.width)
  canvas.height = Math.round(crop.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Your browser could not open the glyph crop canvas.')
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height)
  // Remove clean white scan paper so saved glyphs can sit on notebook backgrounds.
  // Colored paper rules and shadows can still enter a crop; users can avoid them by tightening the crop.
  try {
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    for (let index = 0; index < pixels.data.length; index += 4) {
      const [red, green, blue] = pixels.data.subarray(index, index + 3)
      if (red > 238 && green > 238 && blue > 238) pixels.data[index + 3] = 0
    }
    context.putImageData(pixels, 0, 0)
  } catch { /* Keep the faithfully cropped bitmap if pixel access is unavailable. */ }
  const image = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not save this glyph crop.')), 'image/png'))
  return {
    id: crypto.randomUUID(), character, image,
    width: canvas.width, height: canvas.height,
    baseline: canvas.height * Math.min(100, Math.max(0, baselinePercent)) / 100,
    advance: canvas.width * Math.min(200, Math.max(20, advancePercent)) / 100,
    sourceSampleId, createdAt: new Date().toISOString(),
  }
}
