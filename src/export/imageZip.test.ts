import assert from 'node:assert/strict'
import test from 'node:test'
import { createImagesZip } from './imageZip.ts'
import type { GeneratedImagePage } from './imageGenerator.ts'

function page(pageNumber: number, format: 'png' | 'jpg', contents: string): GeneratedImagePage {
  return { pageNumber, width: 100, height: 140, format, image: new Blob([contents]), thumbnail: new Blob(), filename: `source-${pageNumber}.${format}` }
}

function uint16(bytes: Uint8Array, offset: number) { return new DataView(bytes.buffer, bytes.byteOffset + offset, 2).getUint16(0, true) }
function uint32(bytes: Uint8Array, offset: number) { return new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, true) }

function zipEntries(bytes: Uint8Array) {
  const endOffset = bytes.length - 22
  assert.equal(uint32(bytes, endOffset), 0x06054b50)
  const count = uint16(bytes, endOffset + 10)
  let offset = uint32(bytes, endOffset + 16)
  const entries: Array<{ name: string; bytes: Uint8Array; crc: number }> = []
  for (let index = 0; index < count; index += 1) {
    assert.equal(uint32(bytes, offset), 0x02014b50)
    const crc = uint32(bytes, offset + 16)
    const size = uint32(bytes, offset + 24)
    const nameLength = uint16(bytes, offset + 28)
    const localOffset = uint32(bytes, offset + 42)
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength))
    assert.equal(uint32(bytes, localOffset), 0x04034b50)
    const localNameLength = uint16(bytes, localOffset + 26)
    const extraLength = uint16(bytes, localOffset + 28)
    const contentOffset = localOffset + 30 + localNameLength + extraLength
    entries.push({ name, bytes: bytes.slice(contentOffset, contentOffset + size), crc })
    offset += 46 + nameLength
  }
  return entries
}

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
  }
  return (crc ^ 0xffffffff) >>> 0
}

test('creates a valid ZIP with sequential filenames and original image bytes', async () => {
  const zip = await createImagesZip([page(4, 'jpg', 'jpeg page four'), page(2, 'png', 'png page two')])
  assert.equal(zip.type, 'application/zip')
  const entries = zipEntries(new Uint8Array(await zip.arrayBuffer()))
  assert.deepEqual(entries.map((entry) => entry.name), ['Page-01.png', 'Page-02.jpg'])
  assert.deepEqual(entries.map((entry) => new TextDecoder().decode(entry.bytes)), ['png page two', 'jpeg page four'])
  assert.ok(entries.every((entry) => crc32(entry.bytes) === entry.crc))
})

test('rejects empty selections before creating an archive', async () => {
  await assert.rejects(createImagesZip([]), /Select at least one generated page/)
})
