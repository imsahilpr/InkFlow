import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { Dashboard } from './components/Dashboard'
import { FontLibrary } from './components/FontLibrary'
import { LocalPages } from './components/LocalPages'
import { Sidebar, type AppView } from './components/Sidebar'
import { Studio } from './components/Studio'
import { MyHandwriting } from './components/MyHandwriting'
import { prepareHandwritingSample, reassignPersonalGlyph } from './rendering/handwritingSamples'
import { forgetRenderableGlyph } from './rendering/personalGlyphs'
import { createWorkspaceBackup, readWorkspaceBackup } from './storage/backup'
import { assignmentStorage, fontStorage, handwritingStorage, workspaceStorage } from './storage/indexedDb'
import { inspectFontFile, loadFontFace, sha256, unloadFontFace } from './fonts/fontFace'
import { BUNDLED_HANDWRITING_FONT_ID, getBundledHandwritingFont } from './fonts/bundledFont'
import { DEFAULT_DOCUMENT_SETTINGS, type Assignment, type HandwritingFont, type HandwritingSample, type PersonalGlyph } from './types'
import cigaretteImage from './assets/cigarette.png'

function newAssignment(): Assignment {
  const now = new Date().toISOString()
  const id = crypto.randomUUID()
  return {
    id,
    title: '',
    content: '',
    handwritingFontId: BUNDLED_HANDWRITING_FONT_ID,
    paperStyle: 'ruled',
    paperType: 'classic-ruled',
    fontSize: DEFAULT_DOCUMENT_SETTINGS.fontSize,
    lineSpacing: DEFAULT_DOCUMENT_SETTINGS.lineSpacing,
    handwritingRealism: 'natural',
    randomSeed: seedFromId(id),
    handwritingMode: 'font',
    characterSpacing: 0,
    wordSpacing: 0,
    baselineOffset: 0,
    margins: { ...DEFAULT_DOCUMENT_SETTINGS.margins },
    paperDimensions: { ...DEFAULT_DOCUMENT_SETTINGS.paperDimensions },
    textAlignment: DEFAULT_DOCUMENT_SETTINGS.textAlignment,
    showDate: DEFAULT_DOCUMENT_SETTINGS.showDate,
    dateFormat: DEFAULT_DOCUMENT_SETTINGS.dateFormat,
    showPageNumbers: DEFAULT_DOCUMENT_SETTINGS.showPageNumbers,
    pageNumberPosition: DEFAULT_DOCUMENT_SETTINGS.pageNumberPosition,
    notebookLineSpacing: DEFAULT_DOCUMENT_SETTINGS.notebookLineSpacing,
    notebookLineColor: DEFAULT_DOCUMENT_SETTINGS.notebookLineColor,
    showMarginLine: DEFAULT_DOCUMENT_SETTINGS.showMarginLine,
    verticalOffset: DEFAULT_DOCUMENT_SETTINGS.verticalOffset,
    createdAt: now,
    updatedAt: now,
  }
}

function seedFromId(value: string) {
  let seed = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    seed ^= value.charCodeAt(index)
    seed = Math.imul(seed, 16777619)
  }
  return seed >>> 0
}

function assignmentForEditor(assignment: Assignment, fonts: HandwritingFont[]): Assignment {
  return {
    ...assignment,
    handwritingFontId: fonts.some((font) => font.id === assignment.handwritingFontId) ? assignment.handwritingFontId : null,
    handwritingRealism: ['minimal', 'natural', 'high'].includes(assignment.handwritingRealism) ? assignment.handwritingRealism : 'natural',
    randomSeed: Number.isInteger(assignment.randomSeed) ? assignment.randomSeed >>> 0 : seedFromId(assignment.id),
    handwritingMode: assignment.handwritingMode === 'personal' ? 'personal' : 'font',
    characterSpacing: Number.isFinite(assignment.characterSpacing) ? assignment.characterSpacing : 0,
    wordSpacing: Number.isFinite(assignment.wordSpacing) ? assignment.wordSpacing : 0,
    baselineOffset: Number.isFinite(assignment.baselineOffset) ? assignment.baselineOffset : 0,
    margins: { ...DEFAULT_DOCUMENT_SETTINGS.margins, ...assignment.margins },
  }
}

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

export default function App() {
  const [view, setView] = useState<AppView>('dashboard')
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [fonts, setFonts] = useState<HandwritingFont[]>([])
  const [bundledFont, setBundledFont] = useState<HandwritingFont | null>(null)
  const [samples, setSamples] = useState<HandwritingSample[]>([])
  const [personalGlyphs, setPersonalGlyphs] = useState<PersonalGlyph[]>([])
  const [activeAssignment, setActiveAssignment] = useState<Assignment | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [backupBusy, setBackupBusy] = useState(false)
  const pendingFontChecksums = useRef(new Set<string>())
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const [darkMode, setDarkMode] = useState(() => {
    try { return localStorage.getItem('inkflow-theme') !== 'light' } catch { return true }
  })
  const availableFonts = bundledFont ? [bundledFont, ...fonts] : fonts

  const refreshData = useCallback(async () => {
    const [savedAssignments, savedFonts, savedSamples, savedGlyphs] = await Promise.all([assignmentStorage.getAll(), fontStorage.getAll(), handwritingStorage.getSamples(), handwritingStorage.getGlyphs()])
    setAssignments(savedAssignments)
    setFonts(savedFonts)
    setSamples(savedSamples)
    setPersonalGlyphs(savedGlyphs)
  }, [])

  useEffect(() => {
    let mounted = true
    Promise.allSettled([assignmentStorage.getAll(), fontStorage.getAll(), handwritingStorage.getSamples(), handwritingStorage.getGlyphs(), getBundledHandwritingFont()])
      .then(([assignmentsResult, fontsResult, samplesResult, glyphsResult, bundledFontResult]) => {
        if (!mounted) return
        const errors: string[] = []
        if (assignmentsResult.status === 'fulfilled') setAssignments(assignmentsResult.value); else errors.push('assignments')
        if (fontsResult.status === 'fulfilled') setFonts(fontsResult.value); else errors.push('fonts')
        if (samplesResult.status === 'fulfilled') setSamples(samplesResult.value); else errors.push('handwriting sheets')
        if (glyphsResult.status === 'fulfilled') setPersonalGlyphs(glyphsResult.value); else errors.push('glyphs')
        if (bundledFontResult.status === 'fulfilled') setBundledFont(bundledFontResult.value); else errors.push('bundled font')
        const failed = [assignmentsResult, fontsResult, samplesResult, glyphsResult, bundledFontResult].find((result) => result.status === 'rejected')
        if (errors.length) setNotice({ text: `Could not open saved ${errors.join(', ')}. Other local data is available. ${messageFrom(failed?.status === 'rejected' ? failed.reason : undefined)}`, error: true })
      })
      .finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'n') return
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      event.preventDefault()
      setActiveAssignment(newAssignment())
      setView('studio')
      setNotice(null)
    }
    window.addEventListener('keydown', onShortcut)
    return () => window.removeEventListener('keydown', onShortcut)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light'
    try { localStorage.setItem('inkflow-theme', darkMode ? 'dark' : 'light') } catch { /* Appearance still works for this session. */ }
  }, [darkMode])

  const beginNew = () => { setActiveAssignment(newAssignment()); setView('studio'); setNotice(null) }
  const openAssignment = (assignment: Assignment) => {
    setActiveAssignment(assignmentForEditor(assignment, availableFonts))
    setView('studio')
    setNotice(null)
  }

  const navigate = (nextView: AppView) => {
    if (nextView === 'studio' && !activeAssignment) { beginNew(); return }
    setView(nextView)
  }

  const saveAssignment = async () => {
    if (!activeAssignment) return
    const saved: Assignment = {
      ...activeAssignment,
      title: activeAssignment.title.trim() || 'Untitled assignment',
      updatedAt: new Date().toISOString(),
    }
    setSaving(true)
    try {
      await assignmentStorage.save(saved)
      setActiveAssignment(saved)
      await refreshData()
      setNotice({ text: 'Assignment saved on this device.', error: false })
    } catch (error) {
      setNotice({ text: messageFrom(error), error: true })
    } finally { setSaving(false) }
  }

  const deleteAssignment = async (assignment: Assignment) => {
    if (!window.confirm(`Delete “${assignment.title || 'Untitled assignment'}” from this device?`)) return
    try {
      await assignmentStorage.delete(assignment.id)
      if (activeAssignment?.id === assignment.id) setActiveAssignment(null)
      await refreshData()
      setNotice({ text: 'Assignment deleted from this device.', error: false })
    } catch (error) { setNotice({ text: messageFrom(error), error: true }) }
  }

  const addFont = async (file: File) => {
    let checksum = ''
    let ownsChecksumLock = false
    let registeredFontId: string | undefined
    try {
      const inspectedFont = await inspectFontFile(file)
      checksum = inspectedFont.checksum
      if (pendingFontChecksums.current.has(checksum)) {
        setNotice({ text: 'This font upload is already being processed.', error: false })
        return
      }
      pendingFontChecksums.current.add(checksum)
      ownsChecksumLock = true
      for (const savedFont of availableFonts) {
        let savedChecksum = savedFont.checksum || ''
        if (!savedChecksum && savedFont.file && typeof savedFont.file.arrayBuffer === 'function') {
          try { savedChecksum = await sha256(savedFont.file) } catch { /* Keep a damaged old record removable without blocking other uploads. */ }
        }
        if (savedChecksum === checksum) {
          setNotice({ text: `“${savedFont.name}” is already in your font library.`, error: false })
          return
        }
      }

      const extension = file.name.toLowerCase().endsWith('.otf') ? '.otf' : '.ttf'
      const localFile = new Blob([file], { type: extension === '.otf' ? 'font/otf' : 'font/ttf' })
      const metadata = inspectedFont.metadata
      const font: HandwritingFont = {
        id: crypto.randomUUID(),
        name: metadata.name || metadata.family || file.name.replace(/\.(ttf|otf)$/i, '').replace(/[-_]+/g, ' ').trim() || 'Handwriting font',
        family: metadata.family,
        style: metadata.style,
        weight: metadata.weight,
        fileName: file.name,
        checksum,
        file: localFile,
        preview: 'The quick brown fox jumps over the lazy dog.',
        createdAt: new Date().toISOString(),
      }

      // Parse and register before saving so a damaged font never appears as a working preview.
      await loadFontFace(font)
      registeredFontId = font.id
      await fontStorage.save(font)
      await refreshData()
      setNotice({ text: `${font.name} uploaded and saved on this device.`, error: false })
    } catch (error) {
      if (registeredFontId) unloadFontFace(registeredFontId)
      setNotice({ text: messageFrom(error), error: true })
    } finally {
      if (ownsChecksumLock) pendingFontChecksums.current.delete(checksum)
    }
  }

  const deleteFont = async (font: HandwritingFont) => {
    if (font.builtIn) return
    if (!window.confirm(`Remove “${font.name}” from this device?`)) return
    try {
      await fontStorage.delete(font.id)
      unloadFontFace(font.id)
      if (activeAssignment?.handwritingFontId === font.id) setActiveAssignment({ ...activeAssignment, handwritingFontId: null })
      await refreshData()
      setNotice({ text: 'Font removed from this device.', error: false })
    } catch (error) { setNotice({ text: messageFrom(error), error: true }) }
  }

  const addSample = async (file: File) => {
    try {
      const sample = await prepareHandwritingSample(file)
      await handwritingStorage.saveSample(sample)
      await refreshData()
      setNotice({ text: 'Handwriting reference saved on this device.', error: false })
    } catch (error) { setNotice({ text: messageFrom(error), error: true }) }
  }

  const deleteSample = async (sample: HandwritingSample) => {
    if (!window.confirm(`Remove “${sample.name}” and its extracted glyphs from this device?`)) return
    try { await handwritingStorage.deleteSample(sample.id); personalGlyphs.filter((glyph) => glyph.sourceSampleId === sample.id).forEach((glyph) => forgetRenderableGlyph(glyph.id)); await refreshData(); setNotice({ text: 'Reference sheet and its glyphs removed.', error: false }) }
    catch (error) { setNotice({ text: messageFrom(error), error: true }) }
  }

  const saveGlyph = async (glyph: PersonalGlyph) => {
    try { await handwritingStorage.saveGlyph(glyph); await refreshData(); setNotice({ text: `Saved a handwritten “${glyph.character}” glyph locally.`, error: false }) }
    catch (error) { setNotice({ text: messageFrom(error), error: true }) }
  }

  const deleteGlyph = async (glyph: PersonalGlyph) => {
    try { await handwritingStorage.deleteGlyph(glyph.id); forgetRenderableGlyph(glyph.id); await refreshData(); setNotice({ text: 'Glyph sample removed.', error: false }) }
    catch (error) { setNotice({ text: messageFrom(error), error: true }) }
  }

  const updateGlyph = async (glyph: PersonalGlyph, character: string) => {
    try { await handwritingStorage.saveGlyph({ ...reassignPersonalGlyph(glyph, character), createdAt: new Date().toISOString() }); await refreshData(); setNotice({ text: 'Glyph character mapping updated.', error: false }) }
    catch (error) { setNotice({ text: messageFrom(error), error: true }) }
  }

  const exportBackup = async () => {
    setBackupBusy(true)
    try {
      const blob = await createWorkspaceBackup(assignments, fonts, samples, personalGlyphs)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `inkflow-backup-${new Date().toISOString().slice(0, 10)}.json`
      link.style.display = 'none'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
      setNotice({ text: 'Your InkFlow backup has been downloaded.', error: false })
    } catch (error) { setNotice({ text: messageFrom(error), error: true }) }
    finally { setBackupBusy(false) }
  }

  const importBackup = async (file: File) => {
    setBackupBusy(true)
    const loadedFontIds: string[] = []
    let workspaceCommitted = false
    try {
      const backup = await readWorkspaceBackup(file)
      for (const font of backup.fonts) {
        const filename = font.fileName || `${font.name}.ttf`
        const inspectedFont = await inspectFontFile(new File([font.file], filename))
        const metadata = inspectedFont.metadata
        font.family ??= metadata.family
        font.name ||= metadata.name || metadata.family || font.name
        font.style ??= metadata.style
        font.weight ??= metadata.weight
        const incomingChecksum = inspectedFont.checksum
        const existing = fonts.find((savedFont) => savedFont.id === font.id)
        const existingChecksum = existing?.checksum || (existing?.file ? await sha256(existing.file).catch(() => '') : '')
        if (existingChecksum !== incomingChecksum) unloadFontFace(font.id)
        await loadFontFace(font)
        if (existingChecksum !== incomingChecksum) loadedFontIds.push(font.id)
        font.checksum = incomingChecksum
      }
      await workspaceStorage.merge(backup)
      workspaceCommitted = true
      backup.glyphs.forEach((glyph) => forgetRenderableGlyph(glyph.id))
      setActiveAssignment((current) => {
        const restored = backup.assignments.find((assignment) => assignment.id === current?.id)
        return current && restored ? assignmentForEditor(restored, [...availableFonts, ...backup.fonts]) : current
      })
      await refreshData()
      setNotice({ text: 'Backup restored. Matching records were updated and other local data was kept.', error: false })
    } catch (error) {
      if (!workspaceCommitted) loadedFontIds.forEach(unloadFontFace)
      setNotice({ text: workspaceCommitted ? `Backup restored, but the workspace could not refresh. ${messageFrom(error)}` : messageFrom(error), error: true })
    } finally { setBackupBusy(false) }
  }

  return (
    <div className="app-shell">
      {view !== 'studio' && <Sidebar view={view} darkMode={darkMode} onNavigate={navigate} onNewAssignment={beginNew} onToggleTheme={() => setDarkMode((current) => !current)} />}
      <main className={view === 'studio' ? 'main-area studio-main' : 'main-area'}>
        {loading ? <div className="loading-state"><span className="spinner" /> Opening your local workspace…</div> : view === 'dashboard' ? (
          <Dashboard assignments={assignments} fonts={fonts} onNew={beginNew} onOpen={openAssignment} onDelete={deleteAssignment} onAddFont={addFont} onDeleteFont={deleteFont} onViewFonts={() => setView('fonts')} />
        ) : view === 'studio' && activeAssignment ? (
          <Studio assignment={activeAssignment} fonts={availableFonts} personalGlyphs={personalGlyphs} saving={saving} darkMode={darkMode} onChange={setActiveAssignment} onSave={saveAssignment} onBack={() => { setView('dashboard'); setNotice(null) }} onOpenFonts={() => navigate('fonts')} onOpenHandwriting={() => navigate('handwriting')} onOpenSettings={() => navigate('settings')} onToggleTheme={() => setDarkMode((current) => !current)} onNotify={(text, error) => setNotice({ text, error })} />
        ) : view === 'fonts' ? (
          <FontLibrary fonts={availableFonts} onUpload={(file) => { void addFont(file) }} onDelete={deleteFont} />
        ) : view === 'handwriting' ? (
          <MyHandwriting samples={samples} glyphs={personalGlyphs} onAddSample={addSample} onDeleteSample={deleteSample} onSaveGlyph={saveGlyph} onDeleteGlyph={deleteGlyph} onUpdateGlyph={updateGlyph} onNotify={(text, error) => setNotice({ text, error })} />
        ) : (
          <LocalPages view="settings" fonts={fonts} assignments={assignments} darkMode={darkMode} backupBusy={backupBusy} onExportBackup={exportBackup} onImportBackup={importBackup} onBack={() => setView('dashboard')} onDeleteFont={deleteFont} />
        )}
      </main>
      <footer className={view === 'studio' ? 'app-footer studio-footer' : 'app-footer'}>
        <a className="app-footer-link" href="upi://pay?pa=sahil.prajapati@axisb&amp;pn=Sahil%20Prajapati&amp;cu=INR" aria-label="Support InkFlow with a UPI payment to Sahil Prajapati">
          <span className="app-footer-content"><img src={cigaretteImage} alt="" aria-hidden="true" /><span>Like my work? Buy me a cigarette 🚬</span></span>
        </a>
      </footer>
      {notice && <div className={notice.error ? 'toast error-toast' : 'toast'} role={notice.error ? 'alert' : 'status'}>{notice.error ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}<span>{notice.text}</span><button className="toast-close" aria-label="Dismiss notification" onClick={() => setNotice(null)}><X size={15} /></button></div>}
    </div>
  )
}
