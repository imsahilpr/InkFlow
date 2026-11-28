import assert from 'node:assert/strict'
import test from 'node:test'
import { hasCurrentImagePreview, imageGenerationKey, imageOutputReducer, initialImageOutputState } from './imageOutput.ts'
import type { Assignment } from '../types/index.ts'

const assignment = { id: 'a', title: 'A', content: 'Text', paperStyle: 'ruled', paperDimensions: { width: 210, height: 297, unit: 'mm' }, margins: { top: 10, right: 10, bottom: 10, left: 10 }, handwritingMode: 'font' } as Assignment
const page = { pageNumber: 1, filename: 'Page-01.png', format: 'png', width: 2480, height: 3508, image: new Blob(['image']), thumbnail: new Blob(['thumb']) } as const

test('image output Save lifecycle displays generated previews and supports regeneration and removal', () => {
  const key = imageGenerationKey(assignment, undefined, { format: 'png' }, [])
  const generating = imageOutputReducer(initialImageOutputState, { type: 'start' })
  assert.equal(generating.busy, true)
  assert.equal(generating.pages.length, 0)
  const preview = imageOutputReducer(generating, { type: 'success', pages: [page], generationKey: key })
  assert.equal(preview.busy, false)
  assert.equal(preview.pages[0].filename, 'Page-01.png')
  assert.equal(hasCurrentImagePreview(preview, key), true)
  assert.equal(hasCurrentImagePreview(preview, imageGenerationKey(assignment, undefined, { format: 'jpg' }, [])), false)
  const regenerated = imageOutputReducer(preview, { type: 'start' })
  assert.equal(regenerated.busy, true)
  const removed = imageOutputReducer(preview, { type: 'remove' })
  assert.equal(removed.pages.length, 0)
  assert.equal(removed.selectedPageNumbers.size, 0)
})

test('image output errors are visible and do not claim successful previews', () => {
  const failed = imageOutputReducer(initialImageOutputState, { type: 'failure', error: 'Canvas unavailable' })
  assert.equal(failed.error, 'Canvas unavailable')
  assert.equal(failed.pages.length, 0)
  assert.equal(failed.busy, false)
})
