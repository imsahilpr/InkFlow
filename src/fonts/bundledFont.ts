import { extractFontMetadata, loadFontFace, sha256 } from './fontFace.ts'
import type { HandwritingFont } from '../types/index.ts'

export const BUNDLED_HANDWRITING_FONT_ID = 'inkflow-bundled-myhandwriting'
const FONT_PATH = 'fonts/MyHandwriting.ttf'
let bundledFontPromise: Promise<HandwritingFont> | undefined

export function bundledFontUrl(documentBaseUri: string) {
  return new URL(FONT_PATH, documentBaseUri).toString()
}

async function loadBundledFont(): Promise<HandwritingFont> {
  const response = await fetch(bundledFontUrl(document.baseURI))
  if (!response.ok) throw new Error(`Could not load the bundled MyHandwriting.ttf font (${response.status}).`)
  const file = await response.blob()
  if (file.size === 0) throw new Error('The bundled MyHandwriting.ttf font is empty.')
  const metadata = await extractFontMetadata(file)
  let checksum: string | undefined
  try { checksum = await sha256(file) } catch { /* Loading still works if file checksums are unavailable. */ }
  const font: HandwritingFont = {
    id: BUNDLED_HANDWRITING_FONT_ID,
    builtIn: true,
    name: 'MyHandwriting',
    family: metadata.family,
    style: metadata.style,
    weight: metadata.weight,
    fileName: 'MyHandwriting.ttf',
    checksum,
    file,
    preview: 'The quick brown fox jumps over the lazy dog.',
    createdAt: '',
  }
  await loadFontFace(font)
  return font
}

/** Fetches the shipped font through the current document base so GitHub Pages subpaths work. */
export function getBundledHandwritingFont() {
  if (!bundledFontPromise) {
    bundledFontPromise = loadBundledFont().catch((error: unknown) => {
      bundledFontPromise = undefined
      throw error
    })
  }
  return bundledFontPromise
}
