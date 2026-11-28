import { useEffect, useState } from 'react'
import { ArrowDownToLine, Check, Image as ImageIcon, RefreshCw, Trash2 } from 'lucide-react'
import { downloadGeneratedImage } from '../export/imageGenerator'
import type { GeneratedImagePage } from '../export/imageGenerator'

interface GeneratedImagesGalleryProps {
  pages: GeneratedImagePage[]
  selectedPageNumbers: Set<number>
  onSelectionChange: (selected: Set<number>) => void
  onClear: () => void
  onRegenerate: () => void
}

function PageThumbnail({ page }: { page: GeneratedImagePage }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const objectUrl = URL.createObjectURL(page.thumbnail)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [page.thumbnail])
  return url ? <img src={url} alt={`Preview of page ${page.pageNumber}`} loading="lazy" /> : <span className="generated-image-placeholder"><ImageIcon size={20} /></span>
}

export function GeneratedImagesGallery({ pages, selectedPageNumbers, onSelectionChange, onClear, onRegenerate }: GeneratedImagesGalleryProps) {
  const allSelected = pages.length > 0 && selectedPageNumbers.size === pages.length
  const selectedCount = pages.filter((page) => selectedPageNumbers.has(page.pageNumber)).length
  const setAllSelected = (selected: boolean) => onSelectionChange(selected ? new Set(pages.map((page) => page.pageNumber)) : new Set())

  if (!pages.length) return null
  return (
    <section className="generated-images-gallery" aria-label="Generated page images">
      <header className="gallery-heading">
        <div><p className="gallery-kicker">IMAGE OUTPUT</p><h2>Generated pages <span>{pages.length}</span></h2><p>High Quality · {pages[0].format.toUpperCase()} · {pages[0].width} × {pages[0].height}px</p></div>
        <div className="gallery-actions">
          <label className="gallery-select-all"><input type="checkbox" checked={allSelected} onChange={(event) => setAllSelected(event.target.checked)} /> Select all</label>
          <span className="gallery-selected-count">{selectedCount} selected</span>
          <button className="gallery-clear-button" type="button" onClick={onClear} aria-label="Clear generated images" title="Clear generated images"><Trash2 size={15} /></button>
        </div>
      </header>
      <div className="generated-image-grid">
        {pages.map((page) => {
          const checked = selectedPageNumbers.has(page.pageNumber)
          return <article className="generated-image-card" key={`${page.pageNumber}-${page.filename}`}>
            <label className="generated-image-select" aria-label={`Select page ${page.pageNumber}`}><input type="checkbox" checked={checked} onChange={(event) => {
              const next = new Set(selectedPageNumbers)
              if (event.target.checked) next.add(page.pageNumber); else next.delete(page.pageNumber)
              onSelectionChange(next)
            }} /><span>{checked && <Check size={11} />}</span></label>
            <div className="generated-image-thumb"><PageThumbnail page={page} /></div>
            <div className="generated-image-card-footer"><div><strong>Page {page.pageNumber}</strong><span>{page.width} × {page.height}px</span></div><button type="button" className="gallery-download-button" aria-label={`Download page ${page.pageNumber}`} title={`Download ${page.filename}`} onClick={() => downloadGeneratedImage(page)}><ArrowDownToLine size={15} /></button></div>
          </article>
        })}
      </div>
      <footer className="generated-gallery-footer">
        <span>{selectedCount} page{selectedCount === 1 ? '' : 's'} selected</span>
        <div><button className="secondary-button" type="button" onClick={onRegenerate}><RefreshCw size={13} /> Regenerate</button><button className="secondary-button" type="button" onClick={onClear}><Trash2 size={13} /> Remove preview</button></div>
      </footer>
    </section>
  )
}
