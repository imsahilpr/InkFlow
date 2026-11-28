import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CheckCircle2, FileType2, LoaderCircle, Trash2, UploadCloud } from 'lucide-react'
import { fontFamilyFor, loadFontFace } from '../fonts/fontFace'
import type { HandwritingFont } from '../types'

const PREVIEW_TEXT = 'The quick brown fox jumps over the lazy dog.'

interface FontPreviewProps {
  font: HandwritingFont
  className?: string
  text?: string
  children?: ReactNode
}

export function FontPreview({ font, className = '', text = PREVIEW_TEXT, children }: FontPreviewProps) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    let current = true
    setState('loading')
    loadFontFace(font).then(
      () => { if (current) setState('ready') },
      () => { if (current) setState('error') },
    )
    return () => { current = false }
  }, [font])

  return (
    <div className={`font-sample ${className}`}>
      {state === 'loading' ? <span className="font-sample-state"><LoaderCircle size={14} className="spin-icon" /> Loading font preview…</span> :
        state === 'error' ? <span className="font-sample-state font-sample-error">Preview unavailable. This font file may be damaged.</span> :
          <div style={{ fontFamily: `"${fontFamilyFor(font.id)}", sans-serif` }}>{children ?? text}</div>}
    </div>
  )
}

interface FontCardProps {
  font: HandwritingFont
  onDelete: (font: HandwritingFont) => void
  compact?: boolean
}

export function FontCard({ font, onDelete, compact = false }: FontCardProps) {
  const [previewText, setPreviewText] = useState('The quick brown fox jumps over the lazy dog.')
  const fileName = font.fileName || `${font.name}.ttf`
  const extension = fileName.toLowerCase().endsWith('.otf') ? 'OTF' : 'TTF'
  const fileSize = font.file && typeof font.file.size === 'number' ? `${(font.file.size / 1024).toFixed(1)} KB` : 'File unavailable'
  const hasFontData = Boolean(font.file && typeof font.file.arrayBuffer === 'function' && font.file.size > 0)

  return (
    <article className={compact ? 'font-library-card compact-font-card' : 'font-library-card'}>
      <div className="font-card-top"><span className="font-card-icon"><FileType2 size={18} /></span><span className="font-file-type">{extension}</span></div>
      <h3 title={font.name}>{font.name}</h3>
      <p className="font-file-meta">{fileName} <i>·</i> {fileSize}</p>
      {font.family && <p className="font-meta-details">{font.family} · {font.style || 'normal'} · {font.weight || 400}</p>}
      {!compact && <label className="font-preview-input-label">Preview text<input aria-label={`Custom preview text for ${font.name}`} value={previewText} maxLength={180} onChange={(event) => setPreviewText(event.target.value)} placeholder="Type text to preview this font" /></label>}
      <FontPreview font={font} text={previewText} />
      <div className="font-card-bottom"><span className={hasFontData ? 'font-ready' : 'font-data-missing'}>{hasFontData && <CheckCircle2 size={12} />}{font.builtIn ? 'Included with InkFlow' : hasFontData ? 'Stored on this device' : 'Font data unavailable'}</span>{!font.builtIn && <button type="button" className="font-delete-button" title={`Delete ${font.name}`} aria-label={`Delete ${font.name}`} onClick={() => onDelete(font)}><Trash2 size={14} /></button>}</div>
    </article>
  )
}

interface FontUploaderProps {
  onUpload: (file: File) => void
  compact?: boolean
}

export function FontUploader({ onUpload, compact = false }: FontUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const acceptFile = (file?: File) => { if (file) onUpload(file) }

  return (
    <div className={dragging ? 'font-uploader dragging' : compact ? 'font-uploader compact-uploader' : 'font-uploader'}
      onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={(event) => { event.preventDefault(); setDragging(false); acceptFile(event.dataTransfer.files[0]) }}>
      <input ref={inputRef} type="file" accept=".ttf,.otf,font/ttf,font/otf,application/vnd.ms-opentype" onChange={(event) => { acceptFile(event.currentTarget.files?.[0]); event.currentTarget.value = '' }} />
      {!compact && <span className="upload-cloud-icon"><UploadCloud size={20} /></span>}
      <div className="uploader-copy"><strong>{compact ? 'Add your handwriting font' : 'Bring your handwriting to InkFlow'}</strong><span>{compact ? 'TTF and OTF · up to 50 MB · stored locally.' : 'Choose a TTF or OTF font, or drag a file here. Files up to 50 MB stay on this device.'}</span></div>
      <button className={compact ? 'secondary-button font-upload-button compact-upload-button' : 'primary-button font-upload-button'} type="button" onClick={() => inputRef.current?.click()}><UploadCloud size={15} /> Upload Font</button>
      {!compact && <span className="uploader-supported">Supported formats: .TTF · .OTF · Maximum 50 MB</span>}
    </div>
  )
}

interface FontLibraryProps {
  fonts: HandwritingFont[]
  onUpload: (file: File) => void
  onDelete: (font: HandwritingFont) => void
}

export function FontLibrary({ fonts, onUpload, onDelete }: FontLibraryProps) {
  return (
    <div className="page-wrap font-library-page">
      <header className="page-header"><div><p className="overline">PERSONAL LIBRARY</p><h1>My handwriting</h1><p className="page-subtitle">Your font files are saved privately in this browser.</p></div><span className="font-count-pill">{fonts.length} {fonts.length === 1 ? 'font' : 'fonts'}</span></header>
      <FontUploader onUpload={onUpload} />
      {fonts.length ? <section className="font-library-grid" aria-label="Uploaded handwriting fonts">{fonts.map((font) => <FontCard key={font.id} font={font} onDelete={onDelete} />)}</section> : <section className="surface font-library-empty"><span className="font-empty-art"><FileType2 size={24} /></span><h2>Your handwriting library starts here.</h2><p>Import an existing TTF or OTF file from your computer. InkFlow validates it, reads font metadata when available, and stores it locally.</p></section>}
    </div>
  )
}
