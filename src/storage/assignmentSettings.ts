import { DEFAULT_DOCUMENT_SETTINGS, type Assignment, type PaperDimensions, type PaperType, type TextAlignment } from '../types/index.ts'

const defaultDimensions: PaperDimensions = { ...DEFAULT_DOCUMENT_SETTINGS.paperDimensions }

/** Supplies page settings for older IndexedDB records and pre-settings backups. */
export function withAssignmentSettings(assignment: Assignment): Assignment {
  const dimensions = assignment.paperDimensions
  const paperDimensions = dimensions && Number.isFinite(dimensions.width) && dimensions.width >= 50 && dimensions.width <= 1000
    && Number.isFinite(dimensions.height) && dimensions.height >= 50 && dimensions.height <= 1000
    ? { width: dimensions.width, height: dimensions.height, unit: 'mm' as const }
    : { ...defaultDimensions }
  const lineColor = assignment.notebookLineColor
  const validPaperType = ['classic-ruled', 'assignment-sheet', 'plain', 'graph', 'dotted'].includes(String(assignment.paperType))
  return {
    ...assignment,
    paperDimensions,
    ...(validPaperType ? { paperType: assignment.paperType as PaperType } : {}),
    textAlignment: (['left', 'center', 'right'].includes(String(assignment.textAlignment)) ? assignment.textAlignment : 'left') as TextAlignment,
    showDate: typeof assignment.showDate === 'boolean' ? assignment.showDate : DEFAULT_DOCUMENT_SETTINGS.showDate,
    dateFormat: (['locale', 'short', 'long', 'iso'].includes(String(assignment.dateFormat)) ? assignment.dateFormat : DEFAULT_DOCUMENT_SETTINGS.dateFormat),
    showPageNumbers: typeof assignment.showPageNumbers === 'boolean' ? assignment.showPageNumbers : DEFAULT_DOCUMENT_SETTINGS.showPageNumbers,
    pageNumberPosition: (['bottom-left', 'bottom-center', 'bottom-right', 'top-right'].includes(String(assignment.pageNumberPosition)) ? assignment.pageNumberPosition : DEFAULT_DOCUMENT_SETTINGS.pageNumberPosition),
    notebookLineSpacing: Number.isFinite(assignment.notebookLineSpacing) && assignment.notebookLineSpacing >= 3 && assignment.notebookLineSpacing <= 30
      ? assignment.notebookLineSpacing : DEFAULT_DOCUMENT_SETTINGS.notebookLineSpacing,
    notebookLineColor: typeof lineColor === 'string' && /^#[0-9a-f]{6}$/i.test(lineColor) ? lineColor : DEFAULT_DOCUMENT_SETTINGS.notebookLineColor,
    showMarginLine: typeof assignment.showMarginLine === 'boolean' ? assignment.showMarginLine : DEFAULT_DOCUMENT_SETTINGS.showMarginLine,
    verticalOffset: Number.isFinite(assignment.verticalOffset) ? Math.min(100, Math.max(-100, assignment.verticalOffset)) : DEFAULT_DOCUMENT_SETTINGS.verticalOffset,
  }
}
