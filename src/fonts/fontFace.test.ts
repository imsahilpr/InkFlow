import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { extractFontMetadata, fontFamilyFor, fontShorthandFor, inspectFontFile, loadFontFace, unloadFontFace, validateFontBinary } from './fontFace.ts'
import type { HandwritingFont } from '../types/index.ts'
import { bundledFontUrl } from './bundledFont.ts'

function font(id: string): HandwritingFont {
  return { id, name: id, file: new Blob([new Uint8Array([0, 1, 0, 0, ...Array(8).fill(0)])]), preview: '', createdAt: '' }
}

function utf16be(value: string) {
  const littleEndian = new TextEncoder().encode(value)
  const result = new Uint8Array(littleEndian.length * 2)
  for (let index = 0; index < littleEndian.length; index += 1) result.set([0, littleEndian[index]], index * 2)
  return result
}

function nameTable() {
  const values = [[1, 'InkFlow Test'], [2, 'Bold'], [4, 'InkFlow Test Bold'], [16, 'InkFlow Test'], [17, 'Bold']] as const
  const strings = values.map(([, value]) => utf16be(value))
  const headerSize = 6 + values.length * 12
  const stringSize = strings.reduce((total, value) => total + value.length, 0)
  const result = new Uint8Array(headerSize + stringSize)
  const view = new DataView(result.buffer)
  view.setUint16(0, 0); view.setUint16(2, values.length); view.setUint16(4, headerSize)
  let stringOffset = 0
  values.forEach(([nameId], index) => {
    const offset = 6 + index * 12
    view.setUint16(offset, 3); view.setUint16(offset + 2, 1); view.setUint16(offset + 4, 0x0409)
    view.setUint16(offset + 6, nameId); view.setUint16(offset + 8, strings[index].length); view.setUint16(offset + 10, stringOffset)
    result.set(strings[index], headerSize + stringOffset)
    stringOffset += strings[index].length
  })
  return result
}

function makeSfnt(signature: 'ttf' | 'otf' = 'ttf') {
  const tables: Array<[string, Uint8Array]> = [
    ['cmap', new Uint8Array(4)], ['head', new Uint8Array(54)], ['hhea', new Uint8Array(36)],
    ['hmtx', new Uint8Array(4)], ['maxp', new Uint8Array(6)], ['name', nameTable()],
    ['OS/2', new Uint8Array(64)],
  ]
  if (signature === 'ttf') { tables.push(['glyf', new Uint8Array(4)], ['loca', new Uint8Array(4)]) }
  else tables.push(['CFF ', new Uint8Array(4)])
  const directoryEnd = 12 + tables.length * 16
  const offsets: number[] = []
  let total = directoryEnd
  for (const [, bytes] of tables) { total = (total + 3) & ~3; offsets.push(total); total += bytes.length }
  const bytes = new Uint8Array(total)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, signature === 'ttf' ? 0x00010000 : 0x4f54544f)
  view.setUint16(4, tables.length)
  tables.forEach(([tag, data], index) => {
    const record = 12 + index * 16
    for (let byte = 0; byte < 4; byte += 1) view.setUint8(record + byte, tag.charCodeAt(byte))
    view.setUint32(record + 8, offsets[index]); view.setUint32(record + 12, data.length)
    bytes.set(data, offsets[index])
  })
  view.setUint16(offsets[tables.findIndex(([tag]) => tag === 'OS/2')] + 4, 700)
  return bytes
}

function installFontFaceMock(load: () => Promise<void> = async () => {}) {
  const originalFontFace = globalThis.FontFace
  const originalDocument = globalThis.document
  const registered = new Set<unknown>()
  class MockFontFace {
    status = 'unloaded'
    family: string
    source: unknown
    descriptors: FontFaceDescriptors
    constructor(family: string, source: unknown, descriptors: FontFaceDescriptors) { this.family = family; this.source = source; this.descriptors = descriptors }
    async load() { await load(); this.status = 'loaded'; return this as unknown as FontFace }
  }
  const fontSet = {
    add(face: unknown) { registered.add(face) },
    delete(face: unknown) { return registered.delete(face) },
    load: async () => [],
  }
  Object.defineProperty(globalThis, 'FontFace', { configurable: true, value: MockFontFace })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { fonts: fontSet } })
  return {
    registered,
    restore() {
      Object.defineProperty(globalThis, 'FontFace', { configurable: true, value: originalFontFace })
      Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument })
    },
  }
}

test('creates a stable, CSS-safe family name', () => {
  assert.equal(fontFamilyFor('font-1_ab'), 'InkFlow_font1ab')
})

test('resolves the bundled font below the deployed GitHub Pages base path', () => {
  assert.equal(bundledFontUrl('https://example.github.io/InkFlow/'), 'https://example.github.io/InkFlow/fonts/MyHandwriting.ttf')
  assert.equal(bundledFontUrl('http://localhost:5173/'), 'http://localhost:5173/fonts/MyHandwriting.ttf')
})

test('bundled MyHandwriting.ttf is a valid, readable TrueType font', async () => {
  const bytes = await readFile(new URL('../../public/fonts/MyHandwriting.ttf', import.meta.url))
  const bundled = new File([bytes], 'MyHandwriting.ttf', { type: 'font/ttf' })
  await validateFontBinary(bundled)
  const metadata = await extractFontMetadata(bundled)
  assert.ok(metadata.family || metadata.name)
})

test('waits for loading and registers a font face only once', async () => {
  const browser = installFontFaceMock()
  try {
    const savedFont = font('font-cache-test')
    const [first, second] = await Promise.all([loadFontFace(savedFont), loadFontFace(savedFont)])
    assert.equal(first, second)
    assert.equal(browser.registered.size, 1)
    unloadFontFace(savedFont.id)
    await Promise.resolve()
    assert.equal(browser.registered.size, 0)
  } finally { browser.restore() }
})

test('registers imported font style and weight for Canvas selection', async () => {
  const browser = installFontFaceMock()
  try {
    const imported = { ...font('styled-font'), style: 'Italic', weight: 650 }
    await loadFontFace(imported)
    const face = [...browser.registered][0] as { descriptors: FontFaceDescriptors }
    assert.equal(face.descriptors.style, 'italic')
    assert.equal(face.descriptors.weight, '650')
    assert.equal(fontShorthandFor(imported, 18), 'italic 650 18px "InkFlow_styledfont"')
  } finally { browser.restore() }
})

test('reports font parse failures without registering the broken face', async () => {
  const browser = installFontFaceMock(async () => { throw new Error('decode failed') })
  try {
    await assert.rejects(loadFontFace(font('font-bad-test')), /decode failed/)
    assert.equal(browser.registered.size, 0)
  } finally { browser.restore() }
})

test('validates SFNT tables, retains OTF support, and rejects invalid or truncated files', async () => {
  const ttf = new File([makeSfnt('ttf')], 'ink.ttf')
  const otf = new File([makeSfnt('otf')], 'ink.otf')
  await validateFontBinary(ttf)
  await validateFontBinary(otf)
  await assert.rejects(validateFontBinary(new File(['not a font payload'], 'bad.ttf')), /valid TrueType or OpenType font header/)
  await assert.rejects(validateFontBinary(new File([new Uint8Array([0, 1, 0, 0, ...Array(8).fill(0)])], 'truncated.ttf')), /invalid table directory/)
  await assert.rejects(validateFontBinary(new File([makeSfnt('otf')], 'wrong-extension.ttf')), /TrueType-outline/)
  await assert.rejects(validateFontBinary(new File(['font'], 'bad.woff')), /Choose a TrueType/)
})

test('extracts family, full name, style, and weight from font metadata', async () => {
  const metadata = await extractFontMetadata(new Blob([makeSfnt('ttf')]))
  assert.equal(metadata.family, 'InkFlow Test')
  assert.equal(metadata.name, 'InkFlow Test Bold')
  assert.equal(metadata.style, 'Bold')
  assert.equal(metadata.weight, 700)
  const inspected = await inspectFontFile(new File([makeSfnt('ttf')], 'ink.ttf'))
  assert.equal(inspected.metadata.family, 'InkFlow Test')
  assert.equal(inspected.checksum.length, 64)
})
