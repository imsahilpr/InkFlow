export type PaperStyle = 'ruled' | 'plain' | 'grid'
export type PaperType = 'classic-ruled' | 'assignment-sheet' | 'plain' | 'graph' | 'dotted'
export function paperTypeFromLegacyStyle(style: PaperStyle): PaperType {
  return style === 'grid' ? 'graph' : style === 'plain' ? 'plain' : 'classic-ruled'
}
export function paperStyleForType(type: PaperType): PaperStyle {
  return type === 'plain' ? 'plain' : type === 'graph' || type === 'dotted' ? 'grid' : 'ruled'
}
export type TextAlignment = 'left' | 'center' | 'right'
export type DateFormat = 'locale' | 'short' | 'long' | 'iso'
export type PageNumberPosition = 'bottom-left' | 'bottom-center' | 'bottom-right' | 'top-right'
export type HandwritingRealismLevel = 'minimal' | 'natural' | 'high'
export type HandwritingMode = 'font' | 'personal'

export interface PageMargins {
  top: number
  right: number
  bottom: number
  left: number
}

export interface PaperDimensions {
  width: number
  height: number
  unit: 'mm'
}

export interface DocumentSettings {
  paperDimensions: PaperDimensions
  paperBackground: string
  lineSpacing: number
  margins: PageMargins
  textAlignment: TextAlignment
  fontSize: number
  showDate: boolean
  dateFormat: DateFormat
  showPageNumbers: boolean
  pageNumberPosition: PageNumberPosition
  notebookLineSpacing: number
  notebookLineColor: string
  showMarginLine: boolean
  verticalOffset: number
}

export interface Assignment {
  id: string
  title: string
  content: string
  handwritingFontId: string | null
  paperStyle: PaperStyle
  /** Optional for older records; absent values keep rendering through their legacy paperStyle. */
  paperType?: PaperType
  fontSize: number
  lineSpacing: number
  handwritingRealism: HandwritingRealismLevel
  /** Unsigned 32-bit seed used to keep natural glyph variation stable. */
  randomSeed: number
  handwritingMode: HandwritingMode
  characterSpacing: number
  wordSpacing: number
  baselineOffset: number
  margins: PageMargins
  paperDimensions: PaperDimensions
  textAlignment: TextAlignment
  showDate: boolean
  dateFormat: DateFormat
  showPageNumbers: boolean
  pageNumberPosition: PageNumberPosition
  notebookLineSpacing: number
  notebookLineColor: string
  showMarginLine: boolean
  /** Text's additional vertical offset from the top margin, in millimeters. */
  verticalOffset: number
  createdAt: string
  updatedAt: string
}

/** A reference sheet imported from the user's device. Its image bytes stay in IndexedDB. */
export interface HandwritingSample {
  id: string
  name: string
  mimeType: 'image/png' | 'image/jpeg'
  image: Blob
  width: number
  height: number
  createdAt: string
}

/** A manually mapped crop. `advance` and `baseline` are measured in source image pixels. */
export interface PersonalGlyph {
  id: string
  character: string
  image: Blob
  width: number
  height: number
  baseline: number
  advance: number
  sourceSampleId: string
  createdAt: string
}

export interface HandwritingFont {
  id: string
  /** App-bundled fonts are available locally but are not user-owned IndexedDB records. */
  builtIn?: boolean
  name: string
  /** Metadata read from the font's SFNT name and OS/2 tables when available. */
  family?: string
  style?: string
  weight?: number
  /** Original filename, including .ttf or .otf. Older locally saved fonts may not have this field. */
  fileName?: string
  /** SHA-256 of the original font bytes; optional for fonts saved by older InkFlow versions. */
  checksum?: string
  /** The original TTF or OTF bytes are kept as a Blob in IndexedDB. */
  file: Blob
  preview: string
  createdAt: string
}

export const DEFAULT_DOCUMENT_SETTINGS: DocumentSettings = {
  paperDimensions: { width: 210, height: 297, unit: 'mm' },
  paperBackground: '#fffefa',
  lineSpacing: 1.7,
  margins: { top: 18, right: 18, bottom: 18, left: 22 },
  textAlignment: 'left',
  fontSize: 18,
  showDate: false,
  dateFormat: 'locale',
  showPageNumbers: false,
  pageNumberPosition: 'bottom-right',
  notebookLineSpacing: 8,
  notebookLineColor: '#85a4ca',
  showMarginLine: true,
  verticalOffset: 0,
}
