import { DEFAULT_DOCUMENT_SETTINGS, type Assignment, type HandwritingFont, type HandwritingSample, type PersonalGlyph } from '../types/index.ts'
import { withAssignmentSettings } from './assignmentSettings.ts'

const DATABASE_NAME = 'inkflow-local'
const DATABASE_VERSION = 2
const ASSIGNMENTS_STORE = 'assignments'
const FONTS_STORE = 'fonts'
const SAMPLES_STORE = 'handwritingSamples'
const GLYPHS_STORE = 'personalGlyphs'

export class LocalStorageError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'LocalStorageError'
  }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'))
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction was aborted.'))
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed.'))
  })
}

function isBlob(value: unknown): value is Blob {
  return Boolean(value && typeof value === 'object' && typeof (value as Blob).arrayBuffer === 'function' && Number.isFinite((value as Blob).size))
}

function normalizeAssignment(value: unknown): Assignment | undefined {
  if (!value || typeof value !== 'object') return undefined
  const item = value as Partial<Assignment>
  if (typeof item.id !== 'string' || typeof item.title !== 'string' || typeof item.content !== 'string') return undefined
  const margins: Partial<Assignment['margins']> = item.margins && typeof item.margins === 'object' ? item.margins : {}
  const validMargin = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
  const realism = ['minimal', 'natural', 'high'].includes(String(item.handwritingRealism)) ? item.handwritingRealism! : 'natural'
  return withAssignmentSettings({
    ...item,
    handwritingFontId: typeof item.handwritingFontId === 'string' ? item.handwritingFontId : null,
    paperStyle: ['plain', 'grid', 'ruled'].includes(String(item.paperStyle)) ? item.paperStyle! : 'ruled',
    fontSize: Number.isFinite(item.fontSize) && item.fontSize! > 0 && item.fontSize! <= 200 ? item.fontSize! : DEFAULT_DOCUMENT_SETTINGS.fontSize,
    lineSpacing: Number.isFinite(item.lineSpacing) && item.lineSpacing! >= 0.5 && item.lineSpacing! <= 5 ? item.lineSpacing! : DEFAULT_DOCUMENT_SETTINGS.lineSpacing,
    handwritingRealism: realism,
    randomSeed: Number.isInteger(item.randomSeed) ? item.randomSeed! >>> 0 : 1,
    handwritingMode: item.handwritingMode === 'personal' ? 'personal' : 'font',
    characterSpacing: Number.isFinite(item.characterSpacing) ? item.characterSpacing! : 0,
    wordSpacing: Number.isFinite(item.wordSpacing) ? item.wordSpacing! : 0,
    baselineOffset: Number.isFinite(item.baselineOffset) ? item.baselineOffset! : 0,
    margins: {
      top: validMargin(margins.top) ? margins.top! : DEFAULT_DOCUMENT_SETTINGS.margins.top,
      right: validMargin(margins.right) ? margins.right! : DEFAULT_DOCUMENT_SETTINGS.margins.right,
      bottom: validMargin(margins.bottom) ? margins.bottom! : DEFAULT_DOCUMENT_SETTINGS.margins.bottom,
      left: validMargin(margins.left) ? margins.left! : DEFAULT_DOCUMENT_SETTINGS.margins.left,
    },
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
    updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '',
  } as Assignment)
}

function isFontRecord(value: unknown): value is HandwritingFont {
  if (!value || typeof value !== 'object') return false
  const item = value as HandwritingFont
  return typeof item.id === 'string' && typeof item.name === 'string'
    && (item.fileName === undefined || typeof item.fileName === 'string')
    && (item.family === undefined || typeof item.family === 'string')
    && (item.style === undefined || typeof item.style === 'string')
    && (item.weight === undefined || (Number.isFinite(item.weight) && item.weight >= 1 && item.weight <= 1000))
    && (item.checksum === undefined || typeof item.checksum === 'string')
    && (item.createdAt === undefined || typeof item.createdAt === 'string')
}

function isSampleRecord(value: unknown): value is HandwritingSample {
  if (!value || typeof value !== 'object') return false
  const item = value as HandwritingSample
  return typeof item.id === 'string' && typeof item.name === 'string' && (item.mimeType === 'image/png' || item.mimeType === 'image/jpeg')
    && isBlob(item.image) && Number.isFinite(item.width) && item.width > 0 && Number.isFinite(item.height) && item.height > 0
    && typeof item.createdAt === 'string'
}

function isGlyphRecord(value: unknown): value is PersonalGlyph {
  if (!value || typeof value !== 'object') return false
  const item = value as PersonalGlyph
  return typeof item.id === 'string' && typeof item.character === 'string' && Array.from(item.character).length === 1 && isBlob(item.image)
    && Number.isFinite(item.width) && item.width > 0 && Number.isFinite(item.height) && item.height > 0
    && Number.isFinite(item.baseline) && Number.isFinite(item.advance) && typeof item.sourceSampleId === 'string'
    && typeof item.createdAt === 'string'
}

let databasePromise: Promise<IDBDatabase> | undefined

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new LocalStorageError('This browser does not support local IndexedDB storage.'))
  }

  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
      let blocked = false
      request.onupgradeneeded = () => {
        const database = request.result
        if (!database.objectStoreNames.contains(ASSIGNMENTS_STORE)) {
          database.createObjectStore(ASSIGNMENTS_STORE, { keyPath: 'id' })
        }
        if (!database.objectStoreNames.contains(FONTS_STORE)) {
          database.createObjectStore(FONTS_STORE, { keyPath: 'id' })
        }
        if (!database.objectStoreNames.contains(SAMPLES_STORE)) database.createObjectStore(SAMPLES_STORE, { keyPath: 'id' })
        if (!database.objectStoreNames.contains(GLYPHS_STORE)) database.createObjectStore(GLYPHS_STORE, { keyPath: 'id' })
      }
      request.onsuccess = () => {
        const database = request.result
        if (blocked) {
          database.close()
          return
        }
        database.onversionchange = () => {
          database.close()
          databasePromise = undefined
        }
        resolve(database)
      }
      request.onerror = () => {
        databasePromise = undefined
        reject(request.error ?? new Error('Could not open the local database.'))
      }
      request.onblocked = () => {
        blocked = true
        databasePromise = undefined
        reject(new Error('The local database is busy in another tab. Close other InkFlow tabs and try again.'))
      }
    })
  }

  return databasePromise.catch((error: unknown) => {
    databasePromise = undefined
    const detail = error instanceof Error ? error.message : 'Unknown database error.'
    throw new LocalStorageError(`InkFlow could not access local storage. ${detail}`, { cause: error })
  })
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => Promise<T>,
): Promise<T> {
  try {
    const database = await openDatabase()
    const transaction = database.transaction(storeName, mode)
    const done = transactionDone(transaction)
    try {
      const result = await operation(transaction.objectStore(storeName))
      await done
      return result
    } catch (error) {
      await done.catch(() => undefined)
      throw error
    }
  } catch (error) {
    if (error instanceof LocalStorageError) throw error
    const detail = error instanceof Error ? error.message : 'Unknown database error.'
    throw new LocalStorageError(`Could not complete a local storage operation. ${detail}`, { cause: error })
  }
}

export const assignmentStorage = {
  async getAll(): Promise<Assignment[]> {
    return withStore(ASSIGNMENTS_STORE, 'readonly', async (store) => {
      const records = await requestResult(store.getAll() as IDBRequest<unknown[]>)
      const assignments = records.map(normalizeAssignment).filter((record): record is Assignment => record !== undefined)
      return assignments.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    })
  },
  async get(id: string): Promise<Assignment | undefined> {
    return withStore(ASSIGNMENTS_STORE, 'readonly', async (store) => {
      const record = await requestResult(store.get(id) as IDBRequest<unknown>)
      return normalizeAssignment(record)
    })
  },
  async save(assignment: Assignment): Promise<void> {
    await withStore(ASSIGNMENTS_STORE, 'readwrite', async (store) => {
      await requestResult(store.put(assignment))
    })
  },
  async delete(id: string): Promise<void> {
    await withStore(ASSIGNMENTS_STORE, 'readwrite', async (store) => {
      await requestResult(store.delete(id))
    })
  },
}

export const fontStorage = {
  async getAll(): Promise<HandwritingFont[]> {
    return withStore(FONTS_STORE, 'readonly', async (store) => {
      const records = await requestResult(store.getAll() as IDBRequest<unknown[]>)
      const fonts = records.filter(isFontRecord)
      return fonts.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    })
  },
  async save(font: HandwritingFont): Promise<void> {
    await withStore(FONTS_STORE, 'readwrite', async (store) => {
      await requestResult(store.put(font))
    })
  },
  async delete(id: string): Promise<void> {
    await withStore(FONTS_STORE, 'readwrite', async (store) => {
      await requestResult(store.delete(id))
    })
  },
}

/** Local reference sheets and extracted bitmap glyphs; no image data leaves this browser. */
export const handwritingStorage = {
  async getSamples(): Promise<HandwritingSample[]> {
    return withStore(SAMPLES_STORE, 'readonly', async (store) => {
      const records = await requestResult(store.getAll() as IDBRequest<unknown[]>)
      return records.filter(isSampleRecord).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    })
  },
  async saveSample(sample: HandwritingSample): Promise<void> {
    await withStore(SAMPLES_STORE, 'readwrite', async (store) => { await requestResult(store.put(sample)) })
  },
  async deleteSample(id: string): Promise<void> {
    try {
      const database = await openDatabase()
      const transaction = database.transaction([SAMPLES_STORE, GLYPHS_STORE], 'readwrite')
      const done = transactionDone(transaction)
      try {
        await requestResult(transaction.objectStore(SAMPLES_STORE).delete(id))
        const glyphs = await requestResult(transaction.objectStore(GLYPHS_STORE).getAll() as IDBRequest<PersonalGlyph[]>)
        await Promise.all(glyphs.filter((glyph) => glyph.sourceSampleId === id).map((glyph) => requestResult(transaction.objectStore(GLYPHS_STORE).delete(glyph.id))))
        await done
      } catch (error) { await done.catch(() => undefined); throw error }
    } catch (error) {
      if (error instanceof LocalStorageError) throw error
      const detail = error instanceof Error ? error.message : 'Unknown database error.'
      throw new LocalStorageError(`Could not remove the local handwriting sheet. ${detail}`, { cause: error })
    }
  },
  async getGlyphs(): Promise<PersonalGlyph[]> {
    return withStore(GLYPHS_STORE, 'readonly', async (store) => {
      const records = await requestResult(store.getAll() as IDBRequest<unknown[]>)
      return records.filter(isGlyphRecord).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    })
  },
  async saveGlyph(glyph: PersonalGlyph): Promise<void> {
    await withStore(GLYPHS_STORE, 'readwrite', async (store) => { await requestResult(store.put(glyph)) })
  },
  async deleteGlyph(id: string): Promise<void> {
    await withStore(GLYPHS_STORE, 'readwrite', async (store) => { await requestResult(store.delete(id)) })
  },
}

/** Merge a validated backup in one transaction so storage failures cannot leave a partial restore. */
export const workspaceStorage = {
  async merge(data: { assignments: Assignment[]; fonts: HandwritingFont[]; samples: HandwritingSample[]; glyphs: PersonalGlyph[] }): Promise<void> {
    try {
      const database = await openDatabase()
      const transaction = database.transaction([ASSIGNMENTS_STORE, FONTS_STORE, SAMPLES_STORE, GLYPHS_STORE], 'readwrite')
      const done = transactionDone(transaction)
      try {
        const requests: Promise<unknown>[] = []
        for (const item of data.assignments) requests.push(requestResult(transaction.objectStore(ASSIGNMENTS_STORE).put(item)))
        for (const item of data.fonts) requests.push(requestResult(transaction.objectStore(FONTS_STORE).put(item)))
        for (const item of data.samples) requests.push(requestResult(transaction.objectStore(SAMPLES_STORE).put(item)))
        for (const item of data.glyphs) requests.push(requestResult(transaction.objectStore(GLYPHS_STORE).put(item)))
        await Promise.all(requests)
        await done
      } catch (error) { await done.catch(() => undefined); throw error }
    } catch (error) {
      if (error instanceof LocalStorageError) throw error
      const detail = error instanceof Error ? error.message : 'Unknown database error.'
      throw new LocalStorageError(`Could not restore the local workspace backup. ${detail}`, { cause: error })
    }
  },
}
