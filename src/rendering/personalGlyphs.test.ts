import assert from 'node:assert/strict'
import test from 'node:test'
import { loadRenderableGlyphs } from './personalGlyphs.ts'
import type { PersonalGlyph } from '../types/index.ts'

const glyph = (id: string, character: string): PersonalGlyph => ({ id, character, image: new Blob([id]), width: 10, height: 20, baseline: 16, advance: 11, sourceSampleId: 'sheet', createdAt: '' })

test('skips a damaged glyph image while keeping valid local glyphs renderable', async () => {
  const goodSource = {} as CanvasImageSource
  const loaded = await loadRenderableGlyphs([glyph('good', 'a'), glyph('damaged', 'b')], async (item) => {
    if (item.id === 'damaged') throw new Error('corrupt PNG')
    return goodSource
  })
  assert.equal(loaded.length, 1)
  assert.equal(loaded[0].character, 'a')
  assert.equal(loaded[0].source, goodSource)
})
