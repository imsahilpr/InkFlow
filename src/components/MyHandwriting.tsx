import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent } from 'react'
import { Check, Crop, ImagePlus, PenLine, Trash2, Upload, X } from 'lucide-react'
import { createPersonalGlyph, decodeHandwritingImage } from '../rendering/handwritingSamples'
import type { HandwritingSample, PersonalGlyph } from '../types'

const CHARACTER_SET = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,!?;:\'"()-[]{}@#$%&+/=€£¥©®™°…—“”‘’éèáüñ')
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function useObjectUrl(blob: Blob | null) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!blob) { setUrl(''); return }
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url
}

interface MyHandwritingProps {
  samples: HandwritingSample[]
  glyphs: PersonalGlyph[]
  onAddSample: (file: File) => Promise<void>
  onDeleteSample: (sample: HandwritingSample) => void
  onSaveGlyph: (glyph: PersonalGlyph) => void | Promise<void>
  onDeleteGlyph: (glyph: PersonalGlyph) => void
  onUpdateGlyph: (glyph: PersonalGlyph, character: string) => void
  onNotify: (message: string, error: boolean) => void
}

function SampleCard({ sample, glyphCount, onDelete }: { sample: HandwritingSample; glyphCount: number; onDelete: () => void }) {
  const url = useObjectUrl(sample.image)
  return <article className="handwriting-sample-card">
    <img src={url} alt={`Reference sheet ${sample.name}`} />
    <div className="handwriting-sample-info"><strong title={sample.name}>{sample.name}</strong><small>{sample.width} × {sample.height} px · {glyphCount} glyph{glyphCount === 1 ? '' : 's'}</small></div>
    <button className="icon-button danger-button" aria-label={`Remove ${sample.name}`} title="Remove reference sheet and its glyphs" onClick={onDelete}><Trash2 size={15} /></button>
  </article>
}

function GlyphCard({ glyph, onDelete, onUpdate }: { glyph: PersonalGlyph; onDelete: () => void; onUpdate: (character: string) => void }) {
  const url = useObjectUrl(glyph.image)
  const [mapping, setMapping] = useState(glyph.character)
  return <article className="personal-glyph-card">
    <div className="personal-glyph-preview"><img src={url} alt={`Extracted glyph ${glyph.character}`} /></div>
    <div className="glyph-mapping"><label>Mapped as<input aria-label="Glyph character mapping" value={mapping} maxLength={2} onChange={(event) => setMapping(event.target.value)} /></label><small>{glyph.width} × {glyph.height} px</small></div>
    <button className="icon-button" title="Save character mapping" aria-label="Save character mapping" disabled={!mapping || Array.from(mapping).length !== 1} onClick={() => onUpdate(mapping)}><Check size={15} /></button>
    <button className="icon-button danger-button" title="Remove glyph" aria-label={`Remove glyph ${glyph.character}`} onClick={onDelete}><X size={15} /></button>
  </article>
}

export function MyHandwriting({ samples, glyphs, onAddSample, onDeleteSample, onSaveGlyph, onDeleteGlyph, onUpdateGlyph, onNotify }: MyHandwritingProps) {
  const [selectedSampleId, setSelectedSampleId] = useState(samples[0]?.id ?? '')
  const [character, setCharacter] = useState('a')
  const [crop, setCrop] = useState({ x: 0, y: 0, width: 64, height: 80 })
  const [baselinePercent, setBaselinePercent] = useState(80)
  const [advancePercent, setAdvancePercent] = useState(100)
  const [dragging, setDragging] = useState(false)
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [uploadBusy, setUploadBusy] = useState(false)
  const [dropActive, setDropActive] = useState(false)
  const imageRef = useRef<HTMLImageElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const uploadingRef = useRef(false)
  const sample = samples.find((candidate) => candidate.id === selectedSampleId) ?? samples[0]
  const imageUrl = useObjectUrl(sample?.image ?? null)
  const cropLeft = sample ? clamp(crop.x, 0, Math.max(0, sample.width - 1)) : 0
  const cropTop = sample ? clamp(crop.y, 0, Math.max(0, sample.height - 1)) : 0
  const cropWidth = sample ? clamp(crop.width, 1, Math.max(1, sample.width - cropLeft)) : 1
  const cropHeight = sample ? clamp(crop.height, 1, Math.max(1, sample.height - cropTop)) : 1
  const cropTooLarge = cropWidth * cropHeight > 4_000_000
  const characterGlyphs = useMemo(() => glyphs.filter((glyph) => glyph.character === character), [glyphs, character])

  useEffect(() => {
    if (!samples.some((item) => item.id === selectedSampleId)) setSelectedSampleId(samples[0]?.id ?? '')
  }, [samples, selectedSampleId])
  useEffect(() => {
    if (sample) setCrop({ x: 0, y: 0, width: Math.min(64, sample.width), height: Math.min(80, sample.height) })
  }, [sample?.id])

  const acceptFiles = async (files: FileList | File[]) => {
    if (uploadingRef.current) return
    uploadingRef.current = true
    setUploadBusy(true)
    try { for (const file of Array.from(files)) await onAddSample(file) }
    finally { uploadingRef.current = false; setUploadBusy(false) }
  }
  const onDrop = (event: DragEvent) => { event.preventDefault(); setDropActive(false); void acceptFiles(event.dataTransfer.files) }
  const cropPoint = (event: PointerEvent<HTMLDivElement>) => {
    if (!sample || !imageRef.current) return null
    const bounds = imageRef.current.getBoundingClientRect()
    const x = clamp((event.clientX - bounds.left) / bounds.width * sample.width, 0, sample.width)
    const y = clamp((event.clientY - bounds.top) / bounds.height * sample.height, 0, sample.height)
    return { x: Math.round(x), y: Math.round(y) }
  }
  const beginCrop = (event: PointerEvent<HTMLDivElement>) => {
    const point = cropPoint(event)
    if (!point) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragStart(point)
    setCrop({ x: point.x, y: point.y, width: 1, height: 1 })
    setDragging(true)
  }
  const moveCrop = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStart || !sample) return
    const point = cropPoint(event)
    if (!point) return
    const x = Math.min(point.x, dragStart.x)
    const y = Math.min(point.y, dragStart.y)
    setCrop({ x, y, width: Math.max(1, Math.abs(point.x - dragStart.x)), height: Math.max(1, Math.abs(point.y - dragStart.y)) })
  }
  const endCrop = () => { setDragging(false); setDragStart(null) }

  const saveCrop = async () => {
    if (!sample || !character || Array.from(character).length !== 1 || cropWidth < 2 || cropHeight < 2 || cropTooLarge) return
    setBusy(true)
    try {
      const source = await decodeHandwritingImage(sample.image)
      try {
        const glyph = await createPersonalGlyph(source, { x: cropLeft, y: cropTop, width: cropWidth, height: cropHeight }, character, sample.id, baselinePercent, advancePercent)
        await onSaveGlyph(glyph)
      } finally { source.close?.() }
    } catch (error) { onNotify(error instanceof Error ? error.message : 'Could not extract this crop.', true) }
    finally { setBusy(false) }
  }

  return <div className="page-wrap handwriting-page">
    <header className="page-header"><div><p className="overline">PERSONAL PROFILE</p><h1>My Handwriting</h1><p>Build a local collection of your own handwritten characters, one careful crop at a time.</p></div></header>
    <section className="handwriting-privacy-note"><PenLine size={16} /><span><strong>Sahil Handwriting</strong> · Reference sheets and glyph images stay in this browser’s IndexedDB. Nothing is uploaded to a server.</span></section>

    <section className="handwriting-section">
      <div className="handwriting-section-heading"><div><p className="overline">01 · REFERENCE SHEETS</p><h2>Import your handwriting</h2><p>Upload clear PNG or JPEG photos or scans up to 15 MB and 24 megapixels each.</p></div><button className="primary-button" disabled={uploadBusy} onClick={() => fileInputRef.current?.click()}><ImagePlus size={15} /> {uploadBusy ? 'Importing…' : 'Upload sheets'}</button><input ref={fileInputRef} type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" multiple hidden onChange={(event) => { if (event.currentTarget.files) void acceptFiles(event.currentTarget.files); event.currentTarget.value = '' }} /></div>
      <button type="button" className={dropActive ? 'handwriting-dropzone active' : 'handwriting-dropzone'} disabled={uploadBusy} onClick={() => fileInputRef.current?.click()} onDragOver={(event) => { if (!uploadBusy) { event.preventDefault(); setDropActive(true) } }} onDragLeave={() => setDropActive(false)} onDrop={onDrop}><Upload size={18} /><strong>{uploadBusy ? 'Importing handwriting sheets…' : 'Drop image sheets here or browse'}</strong><span>Supports PNG and JPEG · stored only on this device</span></button>
      {samples.length ? <div className="handwriting-sample-list">{samples.map((item) => <SampleCard key={item.id} sample={item} glyphCount={glyphs.filter((glyph) => glyph.sourceSampleId === item.id).length} onDelete={() => onDeleteSample(item)} />)}</div> : <div className="handwriting-empty"><ImagePlus size={22} /><strong>No reference sheets yet</strong><span>Add a clear page of your handwriting to start extracting your own characters.</span></div>}
    </section>

    <section className="handwriting-section">
      <div className="handwriting-section-heading"><div><p className="overline">02 · GLYPH EXTRACTION</p><h2>Crop a character</h2><p>Select the character first, then drag around its ink. Fine-tune the crop using the pixel fields below.</p></div></div>
      {samples.length ? <div className="glyph-extraction-layout">
        <div className="glyph-source-panel"><label className="field-label" htmlFor="reference-select">Reference sheet</label><select id="reference-select" className="handwriting-select" value={sample?.id ?? ''} onChange={(event) => setSelectedSampleId(event.target.value)}>{samples.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          {sample && <div className="crop-image-wrap" onPointerDown={beginCrop} onPointerMove={moveCrop} onPointerUp={endCrop} onPointerCancel={endCrop}>
            <img ref={imageRef} src={imageUrl} alt="Select a handwritten character by dragging on the sheet" draggable={false} />
            <div className="crop-selection" style={{ left: `${cropLeft / sample.width * 100}%`, top: `${cropTop / sample.height * 100}%`, width: `${cropWidth / sample.width * 100}%`, height: `${cropHeight / sample.height * 100}%` }}><span>GLYPH</span></div>
          </div>}
          <p className="control-help">Drag over a single character. The saved crop preserves the original bitmap; InkFlow does not redraw or invent letter shapes.</p>
        </div>
        <div className="crop-settings-panel"><label className="field-label" htmlFor="glyph-character">Character mapping</label><input id="glyph-character" className="glyph-character-input" value={character} maxLength={2} onChange={(event) => setCharacter(event.target.value)} /><div className="character-picker" aria-label="Common characters">{CHARACTER_SET.map((item, index) => <button key={`${item}-${index}`} type="button" className={item === character ? 'character-chip selected' : 'character-chip'} title={`Select ${item}`} onClick={() => setCharacter(item)}>{item}</button>)}</div>
          <div className="crop-number-grid">{([['x', 'Left'], ['y', 'Top'], ['width', 'Width'], ['height', 'Height']] as const).map(([key, label]) => <label key={key}>{label} <small>(px)</small><input aria-label={`Crop ${label.toLowerCase()}`} type="number" min="0" max={key === 'x' || key === 'width' ? sample?.width : sample?.height} value={crop[key]} onChange={(event) => setCrop((current) => ({ ...current, [key]: Math.max(key === 'width' || key === 'height' ? 1 : 0, Number(event.target.value)) }))} /></label>)}</div>
          <div className="crop-tuning"><label>Baseline <output>{baselinePercent}%</output><input type="range" min="25" max="100" value={baselinePercent} onChange={(event) => setBaselinePercent(Number(event.target.value))} /></label><label>Advance width <output>{advancePercent}%</output><input type="range" min="50" max="160" value={advancePercent} onChange={(event) => setAdvancePercent(Number(event.target.value))} /></label></div>
          <div className="glyph-live-preview"><span className="field-label">Crop preview</span><div style={{ width: Math.min(180, Math.max(40, cropWidth * 1.5)), height: 92 }}><img src={imageUrl} alt="Current source preview" style={{ width: 'auto', height: 'auto', maxWidth: 'none', maxHeight: 'none', transformOrigin: 'top left', transform: `translate(${-cropLeft * Math.min(1.5, 180 / cropWidth)}px, ${-cropTop * Math.min(1.5, 180 / cropWidth)}px) scale(${Math.min(1.5, 180 / cropWidth)})` }} /></div></div>
          {cropTooLarge && <p className="control-help" role="alert">Tighten the crop to 4 megapixels or less to keep glyph rendering responsive.</p>}
          <button className="primary-button save-glyph-button" disabled={busy || !character || Array.from(character).length !== 1 || cropWidth < 2 || cropHeight < 2 || cropTooLarge} onClick={() => { void saveCrop() }}>{busy ? 'Saving crop…' : <><Crop size={15} /> Save “{character || '?'}” glyph</>}</button>
        </div>
      </div> : <div className="handwriting-empty"><Crop size={22} /><strong>Add a sheet before extracting</strong><span>Your chosen glyphs will be stored as local image samples and reused by the personal renderer.</span></div>}
    </section>

    <section className="handwriting-section">
      <div className="handwriting-section-heading"><div><p className="overline">03 · LOCAL GLYPH LIBRARY</p><h2>Your extracted characters <span className="count-pill">{glyphs.length}</span></h2><p>Save multiple versions for a character. The renderer selects only versions you have supplied.</p></div></div>
      {glyphs.length ? <div className="personal-glyph-library">{glyphs.map((glyph) => <GlyphCard key={glyph.id} glyph={glyph} onDelete={() => onDeleteGlyph(glyph)} onUpdate={(next) => onUpdateGlyph(glyph, next)} />)}</div> : <div className="handwriting-empty"><PenLine size={22} /><strong>Your glyph library is empty</strong><span>Extract an uppercase or lowercase letter, number, punctuation mark, or special character to begin.</span></div>}
      {characterGlyphs.length > 0 && <p className="control-help">Currently selected “{character}”: {characterGlyphs.length} saved sample{characterGlyphs.length === 1 ? '' : 's'}.</p>}
    </section>
  </div>
}
