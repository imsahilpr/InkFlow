import type { PersonalGlyph } from '../types'

/** A decoded local glyph image ready for the synchronous Canvas renderer. */
export interface RenderablePersonalGlyph extends PersonalGlyph {
  source: CanvasImageSource
}

const imageCache = new Map<string, Promise<CanvasImageSource>>()

function decodeImage(glyph: PersonalGlyph): Promise<CanvasImageSource> {
  const cached = imageCache.get(glyph.id)
  if (cached) return cached
  const image = typeof createImageBitmap === 'function'
    ? createImageBitmap(glyph.image)
    : new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image()
        const url = URL.createObjectURL(glyph.image)
        element.onload = () => { URL.revokeObjectURL(url); resolve(element) }
        element.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`Could not decode saved glyph “${glyph.character}”.`)) }
        element.src = url
      })
  imageCache.set(glyph.id, image)
  image.catch(() => imageCache.delete(glyph.id))
  return image
}

/** Loads valid locally stored glyphs; damaged crops are skipped so font fallback remains available. */
export async function loadRenderableGlyphs(glyphs: PersonalGlyph[], decode: (glyph: PersonalGlyph) => Promise<CanvasImageSource> = decodeImage): Promise<RenderablePersonalGlyph[]> {
  const loaded = await Promise.all(glyphs.map(async (glyph) => {
    try { return { ...glyph, source: await decode(glyph) } }
    catch { return null }
  }))
  return loaded.filter((glyph): glyph is RenderablePersonalGlyph => glyph !== null)
}

export function forgetRenderableGlyph(id: string) {
  const pending = imageCache.get(id)
  imageCache.delete(id)
  void pending?.then((source) => { if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) source.close() }).catch(() => undefined)
}
