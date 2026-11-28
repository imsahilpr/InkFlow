import type { HandwritingFont } from '../types'
import { clearHandwritingMetricsCache } from '../rendering/handwritingRenderer.ts'

const loadedFonts = new Map<string, Promise<FontFace>>()

export interface FontMetadata {
  family?: string
  name?: string
  style?: string
  weight?: number
}

interface SfntTable { offset: number; length: number }

function readSfntTables(bytes: ArrayBuffer, requireTrueTypeOutlines: boolean): Map<string, SfntTable> {
  if (bytes.byteLength < 12) throw new Error('This font file is too small to be valid.')
  const view = new DataView(bytes)
  const signature = view.getUint32(0)
  const validSignature = signature === 0x00010000 || signature === 0x4f54544f || signature === 0x74727565
  if (!validSignature) throw new Error('The selected file does not contain a valid TrueType or OpenType font header.')
  if (requireTrueTypeOutlines && signature === 0x4f54544f) throw new Error('Choose a TrueType-outline .TTF file. OpenType/CFF fonts should use the .OTF extension.')

  const tableCount = view.getUint16(4)
  const directoryEnd = 12 + tableCount * 16
  if (!tableCount || tableCount > 4096 || directoryEnd > bytes.byteLength) throw new Error('This font has an invalid table directory.')
  const tables = new Map<string, SfntTable>()
  for (let index = 0; index < tableCount; index += 1) {
    const record = 12 + index * 16
    const tag = String.fromCharCode(view.getUint8(record), view.getUint8(record + 1), view.getUint8(record + 2), view.getUint8(record + 3))
    const offset = view.getUint32(record + 8)
    const length = view.getUint32(record + 12)
    if (offset > bytes.byteLength || length > bytes.byteLength - offset) throw new Error(`The font's ${tag} table extends beyond the file.`)
    tables.set(tag, { offset, length })
  }

  const required = requireTrueTypeOutlines
    ? ['cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name']
    : ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name']
  for (const tag of required) if (!tables.has(tag)) throw new Error(`This font is missing its required ${tag} table.`)
  for (const [tag, minimum] of [['head', 54], ['hhea', 36], ['maxp', 6], ['name', 6]] as const) {
    if (tables.get(tag)!.length < minimum) throw new Error(`This font's ${tag} table is incomplete.`)
  }
  return tables
}

function decodeName(bytes: DataView, offset: number, length: number, platform: number) {
  if (platform === 0 || platform === 3) {
    if (length % 2) return ''
    let value = ''
    for (let index = 0; index < length; index += 2) value += String.fromCharCode(bytes.getUint16(offset + index))
    return value.replace(/\u0000/g, '').trim()
  }
  let value = ''
  for (let index = 0; index < length; index += 1) value += String.fromCharCode(bytes.getUint8(offset + index))
  return value.trim()
}

function metadataFromTables(bytes: ArrayBuffer, tables: Map<string, SfntTable>): FontMetadata {
  const view = new DataView(bytes)
  const nameTable = tables.get('name')!
  const nameOffset = nameTable.offset
  const count = view.getUint16(nameOffset + 2)
  const stringsOffset = view.getUint16(nameOffset + 4)
  const recordsEnd = nameOffset + 6 + count * 12
  const names = new Map<number, Array<{ value: string; priority: number }>>()
  if (recordsEnd <= nameOffset + nameTable.length && stringsOffset <= nameTable.length) {
    for (let index = 0; index < count; index += 1) {
      const record = nameOffset + 6 + index * 12
      const platform = view.getUint16(record)
      const language = view.getUint16(record + 4)
      const nameId = view.getUint16(record + 6)
      const length = view.getUint16(record + 8)
      const stringPosition = nameOffset + stringsOffset + view.getUint16(record + 10)
      if (stringPosition + length > nameOffset + nameTable.length) continue
      const value = decodeName(view, stringPosition, length, platform)
      if (!value) continue
      const priority = platform === 3 && language === 0x0409 ? 0 : platform === 0 || platform === 3 ? 1 : 2
      const candidates = names.get(nameId) ?? []
      candidates.push({ value, priority })
      names.set(nameId, candidates)
    }
  }
  const firstName = (...ids: number[]) => {
    for (const id of ids) {
      const value = names.get(id)?.sort((a, b) => a.priority - b.priority)[0]?.value
      if (value) return value
    }
    return undefined
  }
  const family = firstName(16, 1)
  const subfamily = firstName(17, 2)
  const os2 = tables.get('OS/2')
  const weight = os2 && os2.length >= 6 ? view.getUint16(os2.offset + 4) : undefined
  const selection = os2 && os2.length >= 64 ? view.getUint16(os2.offset + 62) : 0
  const style = subfamily ?? ((selection & 1) !== 0 ? 'Italic' : 'Regular')
  return {
    family,
    name: firstName(4, 6) ?? (family ? `${family}${subfamily && !/^regular$/i.test(subfamily) ? ` ${subfamily}` : ''}` : undefined),
    style,
    weight: weight && weight >= 1 && weight <= 1000 ? weight : (selection & 0x20) !== 0 || /bold/i.test(subfamily ?? '') ? 700 : 400,
  }
}

/** Reads common family, full-name, style, and weight fields from standard SFNT tables. */
export async function extractFontMetadata(source: Blob): Promise<FontMetadata> {
  const bytes = await source.arrayBuffer()
  return metadataFromTables(bytes, readSfntTables(bytes, false))
}

export function fontFamilyFor(id: string): string {
  return `InkFlow_${id.replace(/[^a-zA-Z0-9]/g, '')}`
}

export function fontShorthandFor(font: HandwritingFont, size: number) {
  const style = /italic|oblique/i.test(font.style ?? '') ? 'italic ' : ''
  const weight = Math.max(1, Math.min(1000, Math.round(font.weight ?? 400)))
  return `${style}${weight} ${size}px "${fontFamilyFor(font.id)}"`
}

/** Loads each stored font once, and only registers it with the document after the browser parses it. */
export function loadFontFace(font: HandwritingFont): Promise<FontFace> {
  const cached = loadedFonts.get(font.id)
  if (cached) return cached

  const loading = (async () => {
    if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
      throw new Error('Dynamic font previews are not supported in this browser.')
    }
    if (!font.file || typeof font.file.arrayBuffer !== 'function' || font.file.size === 0) {
      throw new Error('This saved font file is missing or empty. Remove it and upload the font again.')
    }

    const descriptors: FontFaceDescriptors = {
      style: /italic|oblique/i.test(font.style ?? '') ? 'italic' : 'normal',
      weight: String(Math.max(1, Math.min(1000, Math.round(font.weight ?? 400)))),
    }
    const face = new FontFace(fontFamilyFor(font.id), await font.file.arrayBuffer(), descriptors)
    await face.load()
    document.fonts.add(face)
    clearHandwritingMetricsCache(fontFamilyFor(font.id))
    return face
  })()

  loadedFonts.set(font.id, loading)
  loading.catch(() => loadedFonts.delete(font.id))
  return loading
}

export function unloadFontFace(id: string) {
  const loading = loadedFonts.get(id)
  loadedFonts.delete(id)
  if (!loading || typeof document === 'undefined' || !document.fonts) return
  void loading.then((face) => document.fonts.delete(face)).catch(() => undefined)
  clearHandwritingMetricsCache(fontFamilyFor(id))
}

export async function sha256(blob: Blob): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Secure file checks are unavailable in this browser.')
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Reads a font binary once for structure, metadata, and duplicate checksum inspection. */
export async function inspectFontFile(file: File): Promise<{ checksum: string; metadata: FontMetadata }> {
  const extension = file.name.toLowerCase().split('.').pop()
  if (extension !== 'ttf' && extension !== 'otf') throw new Error('Choose a TrueType (.ttf) or OpenType (.otf) font file.')
  if (file.size > 50 * 1024 * 1024) throw new Error('Font files must be 50 MB or smaller.')
  const bytes = await file.arrayBuffer()
  const tables = readSfntTables(bytes, extension === 'ttf')
  if (!globalThis.crypto?.subtle) throw new Error('Secure file checks are unavailable in this browser.')
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return {
    checksum: Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(''),
    metadata: metadataFromTables(bytes, tables),
  }
}

export async function validateFontBinary(file: File): Promise<void> {
  const extension = file.name.toLowerCase().split('.').pop()
  if (extension !== 'ttf' && extension !== 'otf') {
    throw new Error('Choose a TrueType (.ttf) or OpenType (.otf) font file.')
  }
  if (file.size > 50 * 1024 * 1024) throw new Error('Font files must be 50 MB or smaller.')
  try {
    const bytes = await file.arrayBuffer()
    readSfntTables(bytes, extension === 'ttf')
  } catch (error) {
    if (error instanceof Error) throw error
    throw new Error('The selected file is not a valid font.')
  }
}
