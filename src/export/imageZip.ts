import type { GeneratedImagePage } from './imageGenerator.ts'

const ZIP32_LIMIT = 0xffffffff
const ZIP_ENTRY_LIMIT = 0xffff

function write16(view: DataView, offset: number, value: number) { view.setUint16(offset, value, true) }
function write32(view: DataView, offset: number, value: number) { view.setUint32(offset, value >>> 0, true) }

async function crc32Blob(blob: Blob) {
  let crc = 0xffffffff
  const update = (bytes: Uint8Array) => {
    for (const byte of bytes) {
      crc ^= byte
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
  }
  if (typeof blob.stream === 'function') {
    const reader = blob.stream().getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        update(value)
      }
    } finally { reader.releaseLock() }
  } else {
    update(new Uint8Array(await blob.arrayBuffer()))
  }
  return (crc ^ 0xffffffff) >>> 0
}

function localFileHeader(name: Uint8Array, crc: number, size: number) {
  const header = new Uint8Array(30 + name.length)
  const view = new DataView(header.buffer)
  write32(view, 0, 0x04034b50)
  write16(view, 4, 20)
  write16(view, 6, 0x0800) // UTF-8 filenames
  write16(view, 8, 0) // Store without recompression (PNG/JPG are already compressed)
  write16(view, 10, 0)
  write16(view, 12, 0x0021) // 1980-01-01
  write32(view, 14, crc)
  write32(view, 18, size)
  write32(view, 22, size)
  write16(view, 26, name.length)
  write16(view, 28, 0)
  header.set(name, 30)
  return header
}

function centralFileHeader(name: Uint8Array, crc: number, size: number, localOffset: number) {
  const header = new Uint8Array(46 + name.length)
  const view = new DataView(header.buffer)
  write32(view, 0, 0x02014b50)
  write16(view, 4, 20)
  write16(view, 6, 20)
  write16(view, 8, 0x0800)
  write16(view, 10, 0)
  write16(view, 12, 0)
  write16(view, 14, 0x0021)
  write32(view, 16, crc)
  write32(view, 20, size)
  write32(view, 24, size)
  write16(view, 28, name.length)
  write16(view, 30, 0)
  write16(view, 32, 0)
  write16(view, 34, 0)
  write16(view, 36, 0)
  write32(view, 38, 0)
  write32(view, 42, localOffset)
  header.set(name, 46)
  return header
}

function endOfCentralDirectory(entryCount: number, centralSize: number, centralOffset: number) {
  const end = new Uint8Array(22)
  const view = new DataView(end.buffer)
  write32(view, 0, 0x06054b50)
  write16(view, 4, 0)
  write16(view, 6, 0)
  write16(view, 8, entryCount)
  write16(view, 10, entryCount)
  write32(view, 12, centralSize)
  write32(view, 16, centralOffset)
  write16(view, 20, 0)
  return end
}

/** Builds a ZIP32 archive from selected image blobs without copying the images into a second large buffer. */
export async function createImagesZip(pages: GeneratedImagePage[], onProgress: (pageIndex: number, totalPages: number) => void = () => {}) {
  if (!pages.length) throw new Error('Select at least one generated page before creating a ZIP file.')
  if (pages.length > ZIP_ENTRY_LIMIT) throw new Error('This selection has too many pages for a ZIP archive.')

  const orderedPages = [...pages].sort((a, b) => a.pageNumber - b.pageNumber)
  const localParts: BlobPart[] = []
  const centralParts: Uint8Array[] = []
  let localOffset = 0

  for (let index = 0; index < orderedPages.length; index += 1) {
    const page = orderedPages[index]
    const name = new TextEncoder().encode(`Page-${String(index + 1).padStart(2, '0')}.${page.format}`)
    if (page.image.size > ZIP32_LIMIT || localOffset + page.image.size > ZIP32_LIMIT) throw new Error('This selection is too large for a standard ZIP archive.')
    const crc = await crc32Blob(page.image)
    const header = localFileHeader(name, crc, page.image.size)
    localParts.push(header, page.image)
    centralParts.push(centralFileHeader(name, crc, page.image.size, localOffset))
    localOffset += header.length + page.image.size
    onProgress(index + 1, orderedPages.length)
    if (localOffset > ZIP32_LIMIT) throw new Error('This selection is too large for a standard ZIP archive.')
  }

  const centralDirectory = new Blob(centralParts)
  if (localOffset + centralDirectory.size > ZIP32_LIMIT) throw new Error('This selection is too large for a standard ZIP archive.')
  localParts.push(centralDirectory, endOfCentralDirectory(orderedPages.length, centralDirectory.size, localOffset))
  return new Blob(localParts, { type: 'application/zip' })
}

export function downloadZip(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.style.display = 'none'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
