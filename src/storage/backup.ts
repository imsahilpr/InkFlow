import type { Assignment, HandwritingFont, HandwritingSample, PersonalGlyph } from '../types'
import { withAssignmentSettings } from './assignmentSettings.ts'

const BACKUP_FORMAT = 'inkflow-local-backup'
const BACKUP_VERSION = 1
const MAX_BACKUP_RAW_BYTES = 100 * 1024 * 1024
const MAX_BACKUP_FILE_BYTES = 140 * 1024 * 1024

export interface WorkspaceBackup {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: string
  assignments: Assignment[]
  fonts: Array<Omit<HandwritingFont, 'file'> & { file: string }>
  samples: Array<Omit<HandwritingSample, 'image'> & { image: string }>
  glyphs: Array<Omit<PersonalGlyph, 'image'> & { image: string }>
}

async function encodeBlob(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  const chunkSize = 32 * 1024
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

function decodeBlob(value: unknown, label: string, mimeType = 'application/octet-stream'): Blob {
  if (typeof value !== 'string' || value.length > MAX_BACKUP_FILE_BYTES || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error(`The backup contains invalid ${label} data.`)
  }
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type: mimeType })
}

function records<T>(value: unknown, label: string): T[] {
  if (!Array.isArray(value)) throw new Error(`The backup is missing its ${label} list.`)
  if (value.length > 100_000) throw new Error(`The backup has too many ${label} records.`)
  return value as T[]
}

function objectRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`The backup contains an invalid ${label} record.`)
  return value as Record<string, unknown>
}

function validAssignment(value: unknown) {
  if (!value || typeof value !== 'object') return false
  const item = value as Assignment & Record<string, unknown>
  const margins = item.margins as Assignment['margins'] | undefined
  return typeof item.id === 'string' && typeof item.title === 'string' && typeof item.content === 'string'
    && Number.isFinite(item.fontSize) && Number.isFinite(item.lineSpacing)
    && ['ruled', 'plain', 'grid'].includes(String(item.paperStyle))
    && Boolean(margins && ['top', 'right', 'bottom', 'left'].every((side) => Number.isFinite(margins[side as keyof typeof margins])))
}

export async function createWorkspaceBackup(
  assignments: Assignment[], fonts: HandwritingFont[], samples: HandwritingSample[], glyphs: PersonalGlyph[],
): Promise<Blob> {
  const binaryBytes = fonts.reduce((total, font) => total + (font.file?.size ?? 0), 0)
    + samples.reduce((total, sample) => total + sample.image.size, 0)
    + glyphs.reduce((total, glyph) => total + glyph.image.size, 0)
  if (binaryBytes > MAX_BACKUP_RAW_BYTES) throw new Error('This workspace is too large for a single JSON backup (100 MB of font and image data maximum). Remove unused files or create smaller backups.')

  const fontRows: WorkspaceBackup['fonts'] = []
  for (const { file, ...font } of fonts) fontRows.push({ ...font, file: await encodeBlob(file) })
  const sampleRows: WorkspaceBackup['samples'] = []
  for (const { image, ...sample } of samples) sampleRows.push({ ...sample, image: await encodeBlob(image) })
  const glyphRows: WorkspaceBackup['glyphs'] = []
  for (const { image, ...glyph } of glyphs) glyphRows.push({ ...glyph, image: await encodeBlob(image) })
  const backup: WorkspaceBackup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    assignments,
    fonts: fontRows,
    samples: sampleRows,
    glyphs: glyphRows,
  }
  const serialized = JSON.stringify(backup)
  if (serialized.length > MAX_BACKUP_FILE_BYTES) throw new Error('This workspace backup would exceed InkFlow’s 140 MB JSON file limit.')
  const output = new Blob([serialized], { type: 'application/json' })
  if (output.size > MAX_BACKUP_FILE_BYTES) throw new Error('This workspace backup would exceed InkFlow’s 140 MB JSON file limit.')
  return output
}

export async function readWorkspaceBackup(file: File): Promise<{
  assignments: Assignment[]; fonts: HandwritingFont[]; samples: HandwritingSample[]; glyphs: PersonalGlyph[]
}> {
  if (file.size > MAX_BACKUP_FILE_BYTES) throw new Error('This backup is larger than InkFlow can import (140 MB).')
  let parsed: unknown
  try { parsed = JSON.parse(await file.text()) } catch { throw new Error('This file is not a valid InkFlow backup.') }
  const backup = objectRecord(parsed, 'backup')
  if (backup.format !== BACKUP_FORMAT || backup.version !== BACKUP_VERSION) throw new Error('This backup format is not supported by this version of InkFlow.')

  const assignments = records<Assignment>(backup.assignments, 'assignment')
  if (assignments.some((assignment) => !validAssignment(assignment))) throw new Error('The backup contains an invalid assignment record.')
  const normalizedAssignments = assignments.map(withAssignmentSettings)
  const fonts = records<unknown>(backup.fonts, 'font').map((value) => {
    const font = objectRecord(value, 'font')
    if (typeof font.id !== 'string' || typeof font.name !== 'string') throw new Error('The backup contains an invalid font record.')
    if ((font.family !== undefined && typeof font.family !== 'string') || (font.style !== undefined && typeof font.style !== 'string') || (font.weight !== undefined && (!Number.isFinite(font.weight) || Number(font.weight) < 1 || Number(font.weight) > 1000))) throw new Error('The backup contains invalid font metadata.')
    return { ...font, file: decodeBlob(font.file, 'font') } as unknown as HandwritingFont
  })
  const samples = records<unknown>(backup.samples, 'reference sheet').map((value) => {
    const sample = objectRecord(value, 'reference sheet')
    if (typeof sample.id !== 'string' || typeof sample.name !== 'string' || (sample.mimeType !== 'image/png' && sample.mimeType !== 'image/jpeg')) throw new Error('The backup contains an invalid reference sheet record.')
    if (!Number.isFinite(sample.width) || Number(sample.width) <= 0 || Number(sample.width) > 8000 || !Number.isFinite(sample.height) || Number(sample.height) <= 0 || Number(sample.height) > 8000 || Number(sample.width) * Number(sample.height) > 24_000_000) throw new Error('The backup contains invalid reference sheet dimensions.')
    return { ...sample, image: decodeBlob(sample.image, 'reference sheet', sample.mimeType) } as unknown as HandwritingSample
  })
  const glyphs = records<unknown>(backup.glyphs, 'glyph').map((value) => {
    const glyph = objectRecord(value, 'glyph')
    if (typeof glyph.id !== 'string' || typeof glyph.character !== 'string') throw new Error('The backup contains an invalid glyph record.')
    if (Array.from(glyph.character).length !== 1 || !Number.isFinite(glyph.width) || Number(glyph.width) <= 0 || Number(glyph.width) > 8000 || !Number.isFinite(glyph.height) || Number(glyph.height) <= 0 || Number(glyph.height) > 8000 || !Number.isFinite(glyph.baseline) || !Number.isFinite(glyph.advance) || typeof glyph.sourceSampleId !== 'string') throw new Error('The backup contains invalid glyph dimensions or metrics.')
    return { ...glyph, image: decodeBlob(glyph.image, 'glyph', 'image/png') } as unknown as PersonalGlyph
  })
  return { assignments: normalizedAssignments, fonts, samples, glyphs }
}
