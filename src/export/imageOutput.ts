import type { Assignment, HandwritingFont, PersonalGlyph } from '../types'
import type { GeneratedImagePage, ImageExportSettings } from './imageGenerator'

export interface ImageOutputState {
  pages: GeneratedImagePage[]
  selectedPageNumbers: Set<number>
  busy: boolean
  error: string | null
  generationKey: string | null
}

export type ImageOutputAction =
  | { type: 'start' }
  | { type: 'success'; pages: GeneratedImagePage[]; generationKey: string }
  | { type: 'failure'; error: string }
  | { type: 'error'; error: string }
  | { type: 'selection'; selectedPageNumbers: Set<number> }
  | { type: 'remove' }

export const initialImageOutputState: ImageOutputState = {
  pages: [], selectedPageNumbers: new Set(), busy: false, error: null, generationKey: null,
}

export function imageOutputReducer(state: ImageOutputState, action: ImageOutputAction): ImageOutputState {
  switch (action.type) {
    case 'start': return { ...state, pages: [], selectedPageNumbers: new Set(), busy: true, error: null }
    case 'success': return { pages: action.pages, selectedPageNumbers: new Set(action.pages.map((page) => page.pageNumber)), busy: false, error: null, generationKey: action.generationKey }
    case 'failure': return { ...initialImageOutputState, error: action.error }
    case 'error': return { ...state, busy: false, error: action.error }
    case 'selection': return { ...state, selectedPageNumbers: action.selectedPageNumbers }
    case 'remove': return initialImageOutputState
  }
}

export function imageGenerationKey(assignment: Assignment, font: HandwritingFont | undefined, settings: ImageExportSettings, glyphs: PersonalGlyph[]) {
  return JSON.stringify({
    assignment,
    font: font ? [font.id, font.checksum, font.weight, font.style] : null,
    settings,
    glyphs: assignment.handwritingMode === 'personal' ? glyphs.map((glyph) => [glyph.id, glyph.createdAt, glyph.character]) : [],
  })
}

export function hasCurrentImagePreview(state: ImageOutputState, key: string) {
  return state.pages.length > 0 && state.generationKey === key
}
