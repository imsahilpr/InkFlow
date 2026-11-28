import assert from 'node:assert/strict'
import test from 'node:test'
import { assignmentStorage, fontStorage, handwritingStorage, workspaceStorage } from './indexedDb.ts'
import type { Assignment, HandwritingFont, HandwritingSample, PersonalGlyph } from '../types/index.ts'

class MemoryRequest {
  result: unknown
  error: DOMException | null = null
  onsuccess: ((event: Event) => void) | null = null
  onerror: ((event: Event) => void) | null = null
}

class MemoryTransaction {
  error: DOMException | null = null
  oncomplete: ((event: Event) => void) | null = null
  onabort: ((event: Event) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  private pending = 0
  private completeScheduled = false
  private stores: Map<string, Map<string, unknown>>
  constructor(stores: Map<string, Map<string, unknown>>) { this.stores = stores }
  objectStore(name: string) {
    const data = this.stores.get(name)!
    const request = (run: () => unknown) => {
      this.pending += 1
      const result = new MemoryRequest()
      setTimeout(() => {
        try { result.result = run(); result.onsuccess?.(new Event('success')) }
        catch (error) { result.error = error as DOMException; result.onerror?.(new Event('error')) }
        this.pending -= 1
        this.scheduleComplete()
      }, 0)
      return result as unknown as IDBRequest<never>
    }
    return {
      put: (value: { id: string }) => request(() => { data.set(value.id, value); return value.id }),
      get: (id: string) => request(() => data.get(id)),
      getAll: () => request(() => [...data.values()]),
      delete: (id: string) => request(() => { data.delete(id); return undefined }),
    } as unknown as IDBObjectStore
  }
  private scheduleComplete() {
    if (this.pending || this.completeScheduled) return
    this.completeScheduled = true
    setTimeout(() => {
      this.completeScheduled = false
      if (!this.pending) this.oncomplete?.(new Event('complete'))
    }, 0)
  }
}

class MemoryDatabase {
  version = 1
  stores = new Map<string, Map<string, unknown>>([['assignments', new Map()], ['fonts', new Map()]])
  objectStoreNames = { contains: (name: string) => this.stores.has(name) }
  createObjectStore(name: string) { this.stores.set(name, new Map()); return {} }
  transaction() { return new MemoryTransaction(this.stores) as unknown as IDBTransaction }
  close() {}
}

test('IndexedDB v1 upgrades add local sample and glyph stores while existing data remains accessible', async () => {
  const database = new MemoryDatabase()
  database.stores.get('assignments')!.set('existing', { id: 'existing', title: 'Before upgrade', content: '', updatedAt: '' })
  database.stores.get('assignments')!.set('corrupt', { id: 'corrupt', title: null, content: '', updatedAt: null })
  const factory = {
    open: (_name: string, version: number) => {
      const request = new MemoryRequest() as MemoryRequest & { onupgradeneeded?: (event: Event) => void; onblocked?: (event: Event) => void }
      setTimeout(() => {
        request.result = database
        if (version > database.version) {
          database.version = version
          request.onupgradeneeded?.(new Event('upgradeneeded'))
        }
        request.onsuccess?.(new Event('success'))
      }, 0)
      return request as unknown as IDBOpenDBRequest
    },
  } as unknown as IDBFactory
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: factory })

  const legacy = await assignmentStorage.get('existing')
  assert.equal(legacy?.title, 'Before upgrade')
  assert.equal(legacy?.margins.top, 18)
  assert.equal(legacy?.handwritingMode, 'font')
  assert.deepEqual(legacy?.paperDimensions, { width: 210, height: 297, unit: 'mm' })
  assert.equal(legacy?.textAlignment, 'left')
  assert.equal(legacy?.notebookLineSpacing, 8)
  const sample: HandwritingSample = { id: 'sheet', name: 'sheet.jpg', mimeType: 'image/jpeg', image: new Blob(['sheet']), width: 20, height: 30, createdAt: '2026-01-01' }
  const glyph: PersonalGlyph = { id: 'a-1', character: 'a', image: new Blob(['crop']), width: 4, height: 6, baseline: 5, advance: 4, sourceSampleId: 'sheet', createdAt: '2026-01-01' }
  await handwritingStorage.saveSample(sample)
  await handwritingStorage.saveGlyph(glyph)
  assert.equal((await handwritingStorage.getSamples())[0].image.size, 5)
  assert.equal((await handwritingStorage.getGlyphs())[0].character, 'a')

  const assignment = { id: 'new', title: 'Saved locally', content: '', handwritingFontId: null, paperStyle: 'plain', fontSize: 18, lineSpacing: 1.7, handwritingRealism: 'natural', randomSeed: 7, handwritingMode: 'personal', characterSpacing: 0, wordSpacing: 0, baselineOffset: 0, margins: { top: 10, right: 10, bottom: 10, left: 10 }, paperDimensions: { width: 210, height: 297, unit: 'mm' }, textAlignment: 'left', showDate: false, dateFormat: 'locale', showPageNumbers: false, pageNumberPosition: 'bottom-right', notebookLineSpacing: 8, notebookLineColor: '#85a4ca', showMarginLine: true, verticalOffset: 0, createdAt: '', updatedAt: '' } as Assignment
  await assignmentStorage.save(assignment)
  const font: HandwritingFont = { id: 'font', name: 'Local font', file: new Blob(['font']), preview: '', createdAt: '' }
  await fontStorage.save(font)
  assert.equal((await assignmentStorage.getAll()).length, 2)
  assert.equal((await fontStorage.getAll())[0].name, 'Local font')

  await handwritingStorage.deleteSample('sheet')
  assert.equal((await handwritingStorage.getSamples()).length, 0)
  assert.equal((await handwritingStorage.getGlyphs()).length, 0)

  await workspaceStorage.merge({ assignments: [assignment], fonts: [font], samples: [sample], glyphs: [glyph] })
  assert.equal((await assignmentStorage.getAll()).length, 2)
  assert.equal((await fontStorage.getAll()).length, 1)
  assert.equal((await handwritingStorage.getSamples()).length, 1)
  assert.equal((await handwritingStorage.getGlyphs()).length, 1)
})
