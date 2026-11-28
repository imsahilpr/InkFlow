import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorkspaceBackup, readWorkspaceBackup } from './backup.ts'
import type { Assignment, HandwritingFont, HandwritingSample, PersonalGlyph } from '../types/index.ts'

const assignment: Assignment = {
  id: 'backup-assignment', title: 'Backup sample', content: 'Local text', handwritingFontId: 'backup-font',
  paperStyle: 'ruled', fontSize: 18, lineSpacing: 1.7, handwritingRealism: 'natural', randomSeed: 19,
  handwritingMode: 'font', characterSpacing: 0, wordSpacing: 0, baselineOffset: 0,
  margins: { top: 18, right: 18, bottom: 18, left: 22 }, createdAt: '2026-01-01', updatedAt: '2026-01-02',
  paperDimensions: { width: 210, height: 297, unit: 'mm' }, textAlignment: 'left', showDate: false, dateFormat: 'locale', showPageNumbers: false, pageNumberPosition: 'bottom-right',
  notebookLineSpacing: 8, notebookLineColor: '#85a4ca', showMarginLine: true, verticalOffset: 0,
}

test('round-trips assignments and imported font, sheet, and glyph binaries through a local backup', async () => {
  const fonts: HandwritingFont[] = [{
    id: 'backup-font', name: 'Local font', family: 'Local Family', style: 'Italic', weight: 600,
    fileName: 'local.ttf', checksum: 'hash', file: new Blob([new Uint8Array([0, 1, 2, 255])]), preview: 'Custom preview', createdAt: '2026-01-01',
  }]
  const samples: HandwritingSample[] = [{
    id: 'backup-sheet', name: 'sheet.png', mimeType: 'image/png', image: new Blob([new Uint8Array([137, 80, 78, 71])]),
    width: 100, height: 80, createdAt: '2026-01-01',
  }]
  const glyphs: PersonalGlyph[] = [{
    id: 'backup-glyph', character: 'a', image: new Blob([new Uint8Array([3, 2, 1])]), width: 10, height: 12,
    baseline: 10, advance: 11, sourceSampleId: 'backup-sheet', createdAt: '2026-01-01',
  }]
  const backupFile = new File([await createWorkspaceBackup([assignment], fonts, samples, glyphs)], 'inkflow.json', { type: 'application/json' })
  const restored = await readWorkspaceBackup(backupFile)
  assert.deepEqual(restored.assignments, [assignment])
  assert.equal(restored.fonts[0].family, 'Local Family')
  assert.deepEqual([...new Uint8Array(await restored.fonts[0].file.arrayBuffer())], [0, 1, 2, 255])
  assert.deepEqual([...new Uint8Array(await restored.samples[0].image.arrayBuffer())], [137, 80, 78, 71])
  assert.deepEqual([...new Uint8Array(await restored.glyphs[0].image.arrayBuffer())], [3, 2, 1])
})

test('fills page setting defaults when restoring an older local backup', async () => {
  const legacy = { ...assignment } as Partial<Assignment>
  delete legacy.paperDimensions
  delete legacy.textAlignment
  delete legacy.showDate
  delete legacy.dateFormat
  delete legacy.showPageNumbers
  delete legacy.pageNumberPosition
  delete legacy.notebookLineSpacing
  delete legacy.notebookLineColor
  delete legacy.showMarginLine
  delete legacy.verticalOffset
  const file = new File([JSON.stringify({ format: 'inkflow-local-backup', version: 1, assignments: [legacy], fonts: [], samples: [], glyphs: [] })], 'legacy.json')
  const restored = await readWorkspaceBackup(file)
  assert.deepEqual(restored.assignments[0].paperDimensions, { width: 210, height: 297, unit: 'mm' })
  assert.equal(restored.assignments[0].textAlignment, 'left')
  assert.equal(restored.assignments[0].showDate, false)
  assert.equal(restored.assignments[0].dateFormat, 'locale')
  assert.equal(restored.assignments[0].pageNumberPosition, 'bottom-right')
  assert.equal(restored.assignments[0].notebookLineSpacing, 8)
  assert.equal(restored.assignments[0].paperType, undefined)
})

test('preserves an explicitly selected paper type in local backup and restore', async () => {
  const selected = { ...assignment, paperType: 'assignment-sheet' as const }
  const file = new File([await createWorkspaceBackup([selected], [], [], [])], 'paper-type.json', { type: 'application/json' })
  const restored = await readWorkspaceBackup(file)
  assert.equal(restored.assignments[0].paperType, 'assignment-sheet')
  assert.equal(restored.assignments[0].paperStyle, 'ruled')
})

test('rejects invalid JSON, unknown backup versions, and malformed binary payloads', async () => {
  const input = (value: unknown) => new File([JSON.stringify(value)], 'backup.json', { type: 'application/json' })
  await assert.rejects(readWorkspaceBackup(new File(['{broken'], 'broken.json')), /not a valid InkFlow backup/)
  await assert.rejects(readWorkspaceBackup(input({ format: 'inkflow-local-backup', version: 99 })), /not supported/)
  await assert.rejects(readWorkspaceBackup(input({ format: 'inkflow-local-backup', version: 1, assignments: [{ id: 'broken', title: null }], fonts: [], samples: [], glyphs: [] })), /invalid assignment record/)
  await assert.rejects(readWorkspaceBackup(input({ format: 'inkflow-local-backup', version: 1, assignments: [], fonts: [], samples: [{ id: 'x', name: 'x.png', mimeType: 'image/png', image: '!', width: 1, height: 1, createdAt: '' }], glyphs: [] })), /invalid reference sheet data/)
})
