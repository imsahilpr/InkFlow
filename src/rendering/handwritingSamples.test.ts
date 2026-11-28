import assert from 'node:assert/strict'
import test from 'node:test'
import { createPersonalGlyph, prepareHandwritingSample, reassignPersonalGlyph } from './handwritingSamples.ts'

test('accepts PNG and JPEG sheets, records dimensions, and retains local binary data', async () => {
  const file = new File([new Uint8Array([1, 2, 3])], 'writing.png', { type: 'image/png' })
  const sample = await prepareHandwritingSample(file, async () => ({ width: 640, height: 480 }))
  assert.equal(sample.name, 'writing.png')
  assert.equal(sample.mimeType, 'image/png')
  assert.equal(sample.width, 640)
  assert.deepEqual([...new Uint8Array(await sample.image.arrayBuffer())], [1, 2, 3])
  const jpg = await prepareHandwritingSample(new File(['jpeg'], 'sheet.jpeg', { type: 'image/jpeg' }), async () => ({ width: 20, height: 30 }))
  assert.equal(jpg.mimeType, 'image/jpeg')
})

test('rejects unsupported or mismatched image types and oversized samples', async () => {
  const decode = async () => ({ width: 10, height: 10 })
  await assert.rejects(prepareHandwritingSample(new File(['x'], 'sheet.gif', { type: 'image/gif' }), decode), /PNG or JPG/)
  await assert.rejects(prepareHandwritingSample(new File(['x'], 'sheet.png', { type: 'image/jpeg' }), decode), /PNG or JPG/)
  await assert.rejects(prepareHandwritingSample(new File([new Uint8Array(15 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }), decode), /smaller than 15 MB/)
  await assert.rejects(prepareHandwritingSample(new File(['x'], 'huge.png', { type: 'image/png' }), async () => ({ width: 9000, height: 1 })), /8000/)
  await assert.rejects(prepareHandwritingSample(new File(['x'], 'pixel-heavy.png', { type: 'image/png' }), async () => ({ width: 6000, height: 5000 })), /24 megapixels or less/)
})

class CropContext {
  drawArgs: unknown[] = []
  pixelData = new Uint8ClampedArray([255, 255, 255, 255, 20, 20, 20, 255])
  clearRect() {}
  drawImage(...args: unknown[]) { this.drawArgs = args }
  getImageData() { return { data: this.pixelData } }
  putImageData() {}
}

class CropCanvas {
  width = 0
  height = 0
  context = new CropContext()
  getContext() { return this.context }
  toBlob(callback: BlobCallback) { callback(new Blob([new Uint8Array([9, 8])], { type: 'image/png' })) }
}

test('extracts a manually mapped crop with baseline and advance metrics', async () => {
  const canvas = new CropCanvas()
  const source = {} as CanvasImageSource
  const glyph = await createPersonalGlyph(source, { x: 14, y: 22, width: 18, height: 26 }, 'g', 'sample-1', 74, 115, () => canvas as unknown as HTMLCanvasElement)
  assert.equal(glyph.character, 'g')
  assert.equal(glyph.width, 18)
  assert.equal(glyph.height, 26)
  assert.ok(Math.abs(glyph.baseline - 19.24) < 0.001)
  assert.ok(Math.abs(glyph.advance - 20.7) < 0.001)
  assert.deepEqual(canvas.context.drawArgs, [source, 14, 22, 18, 26, 0, 0, 18, 26])
  assert.equal(glyph.image.type, 'image/png')
  assert.equal(canvas.context.pixelData[3], 0)
  assert.equal(canvas.context.pixelData[7], 255)
  await assert.rejects(createPersonalGlyph(source, { x: 0, y: 0, width: 2, height: 2 }, 'ab', 'sample-1', 80, 100, () => canvas as unknown as HTMLCanvasElement), /exactly one/)
  await assert.rejects(createPersonalGlyph(source, { x: 0, y: 0, width: 2001, height: 2000 }, 'a', 'sample-1', 80, 100, () => canvas as unknown as HTMLCanvasElement), /4 megapixels or smaller/)
  assert.equal(reassignPersonalGlyph(glyph, 'A').character, 'A')
  await assert.rejects(Promise.resolve().then(() => reassignPersonalGlyph(glyph, '')), /exactly one/)
})
