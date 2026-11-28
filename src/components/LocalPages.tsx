import { ArrowDownToLine, ArrowLeft, FileText, HardDrive, Moon, ShieldCheck, Type, Upload } from 'lucide-react'
import type { Assignment, HandwritingFont } from '../types'
import type { AppView } from './Sidebar'

interface LocalPagesProps {
  view: Exclude<AppView, 'dashboard' | 'studio'>
  fonts: HandwritingFont[]
  assignments: Assignment[]
  darkMode: boolean
  backupBusy: boolean
  onExportBackup: () => void
  onImportBackup: (file: File) => void
  onBack: () => void
  onDeleteFont: (font: HandwritingFont) => void
}

export function LocalPages({ view, fonts, assignments, darkMode, backupBusy, onExportBackup, onImportBackup, onBack, onDeleteFont }: LocalPagesProps) {
  if (view === 'settings') {
    return <div className="page-wrap simple-page"><button className="back-button simple-back" onClick={onBack}><ArrowLeft size={16} /> Workspace</button><p className="overline">PREFERENCES</p><h1>Settings</h1><p className="page-subtitle">A few details about how InkFlow works on this device.</p><section className="surface preference-card"><div className="preference-icon"><ShieldCheck size={18} /></div><div><h2>Your work is private by design</h2><p>Assignments, uploaded font files, and their settings are stored in this browser’s IndexedDB. Nothing is sent to a server.</p></div></section><section className="surface preference-card"><div className="preference-icon"><Moon size={18} /></div><div><h2>Appearance</h2><p>{darkMode ? 'Dark appearance is active.' : 'Light appearance is active.'} Use the appearance control at the bottom of the sidebar to change it.</p></div></section><section className="surface preference-card"><div className="preference-icon"><HardDrive size={18} /></div><div className="preference-content"><h2>Local storage and backup</h2><p>Browser data can be removed by clearing site data. Download a backup to keep a copy of assignments, fonts, handwriting sheets, and glyphs. Restoring merges records by ID and keeps other local data.</p><div className="backup-actions"><button className="secondary-button" type="button" onClick={onExportBackup} disabled={backupBusy}><ArrowDownToLine size={15} /> Download backup</button><label className={backupBusy ? 'secondary-button backup-import disabled' : 'secondary-button backup-import'}><Upload size={15} /> Restore backup<input type="file" accept=".json,application/json" disabled={backupBusy} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) onImportBackup(file); event.currentTarget.value = '' }} /></label>{backupBusy && <span className="backup-status" role="status">Processing backup…</span>}</div><small className="backup-footnote">Backup files can contain your private writing and font files. Keep them somewhere secure.</small></div></section></div>
  }

  return <div className="page-wrap simple-page"><button className="back-button simple-back" onClick={onBack}><ArrowLeft size={16} /> Workspace</button><p className="overline">PERSONAL LIBRARY</p><h1>My handwriting</h1><p className="page-subtitle">Font files are stored as binary data on this device.</p><div className="library-summary"><div className="stat-icon green"><Type size={17} /></div><span><strong>{fonts.length}</strong> {fonts.length === 1 ? 'font' : 'fonts'} saved · <strong>{assignments.length}</strong> {assignments.length === 1 ? 'assignment' : 'assignments'}</span></div>{fonts.length ? <div className="library-fonts">{fonts.map((font) => { const created = new Date(font.createdAt); const date = Number.isFinite(created.getTime()) ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(created) : 'unknown date'; const size = font.file && Number.isFinite(font.file.size) ? `${(font.file.size / 1024).toFixed(1)} KB` : 'file unavailable'; return <article className="surface library-font-card" key={font.id}><span className="font-avatar large">Aa</span><div><h2>{font.name}</h2><p>{size} · Added {date}</p><span className="local-tag"><ShieldCheck size={12} /> Stored locally</span></div><button className="secondary-button danger-button" onClick={() => onDeleteFont(font)}>Remove font</button></article> })}</div> : <section className="surface library-empty"><span className="font-avatar large">Aa</span><h2>No fonts yet</h2><p>Upload a TTF or OTF file through the Font library. It will stay on this device and can be selected in Studio.</p><FileText size={16} className="empty-mark" /></section>}</div>
}
