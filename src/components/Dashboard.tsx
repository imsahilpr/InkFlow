import { ArrowDownRight, ArrowUpRight, FileText, MoreHorizontal, Plus, Sparkles, Type } from 'lucide-react'
import { FontCard, FontUploader } from './FontLibrary'
import type { Assignment, HandwritingFont } from '../types'

interface DashboardProps {
  assignments: Assignment[]
  fonts: HandwritingFont[]
  onNew: () => void
  onOpen: (assignment: Assignment) => void
  onDelete: (assignment: Assignment) => void
  onAddFont: (file: File) => void
  onDeleteFont: (font: HandwritingFont) => void
  onViewFonts: () => void
}

function dateLabel(date: string) {
  const parsed = new Date(date)
  return Number.isFinite(parsed.getTime()) ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(parsed) : 'an unknown date'
}

export function Dashboard({ assignments, fonts, onNew, onOpen, onDelete, onAddFont, onDeleteFont, onViewFonts }: DashboardProps) {
  const wordCount = assignments.reduce((sum, assignment) => sum + assignment.content.trim().split(/\s+/).filter(Boolean).length, 0)

  return (
    <div className="page-wrap">
      <header className="page-header dashboard-header">
        <div><p className="overline">YOUR WORKSPACE</p><h1>Good work starts here.</h1><p className="page-subtitle">A quiet place to turn your words into something personal.</p></div>
        <button className="primary-button header-new" onClick={onNew}><Plus size={16} /> New assignment</button>
      </header>

      <section className="stats-grid" aria-label="Workspace statistics">
        <div className="stat-card"><span className="stat-icon violet"><FileText size={17} /></span><span className="stat-label">Assignments</span><strong>{assignments.length}</strong><span className="stat-foot">saved on this device</span></div>
        <div className="stat-card"><span className="stat-icon green"><Type size={17} /></span><span className="stat-label">Handwriting styles</span><strong>{fonts.length}</strong><span className="stat-foot">personal fonts added</span></div>
        <div className="stat-card"><span className="stat-icon amber"><Sparkles size={17} /></span><span className="stat-label">Words collected</span><strong>{wordCount.toLocaleString()}</strong><span className="stat-foot">across your assignments</span></div>
      </section>

      <div className="dashboard-columns">
        <section className="surface recent-section">
          <div className="section-heading"><div><h2>Recent assignments</h2><p>Pick up where you left off.</p></div><span className="section-count">{assignments.length}</span></div>
          {assignments.length === 0 ? (
            <div className="empty-state">
              <div className="empty-illustration"><FileText size={24} /><span><Plus size={12} /></span></div>
              <h3>Your first page is waiting.</h3>
              <p>Create an assignment and your saved work will show up here.</p>
              <button className="text-button" onClick={onNew}>Create an assignment <ArrowUpRight size={14} /></button>
            </div>
          ) : (
            <div className="assignment-list">
              {assignments.slice(0, 6).map((assignment) => (
                <article className="assignment-row" key={assignment.id}>
                  <button className={`paper-thumb ${assignment.paperStyle}`} aria-label="Open assignment" onClick={() => onOpen(assignment)}><span /><span /><span /><span /></button>
                  <button className="assignment-info" onClick={() => onOpen(assignment)}><strong>{assignment.title || 'Untitled assignment'}</strong><span>{assignment.content.trim() ? `${assignment.content.trim().split(/\s+/).length} words` : 'No content yet'} <i>·</i> Edited {dateLabel(assignment.updatedAt)}</span></button>
                  <button className="icon-button row-menu" title="Delete assignment" aria-label={`Delete ${assignment.title || 'untitled assignment'}`} onClick={() => onDelete(assignment)}><MoreHorizontal size={18} /></button>
                </article>
              ))}
            </div>
          )}
        </section>

        <div className="right-column">
          <section className="surface fonts-card">
            <div className="section-heading compact"><div><h2>Your handwriting</h2><p>Private and stored on this device.</p></div><button className="icon-button" aria-label="View all handwriting fonts" onClick={onViewFonts}><ArrowUpRight size={17} /></button></div>
            {fonts.length ? <div className="dashboard-fonts">{fonts.slice(0, 2).map((font) => <FontCard key={font.id} font={font} onDelete={onDeleteFont} compact />)}</div> : <div className="font-empty"><span className="font-avatar large">Aa</span><p>Upload your own TTF or OTF file to preview it in the assignment editor.</p></div>}
            <FontUploader onUpload={onAddFont} compact />
          </section>

          <section className="tip-card"><div className="tip-icon"><Sparkles size={16} /></div><p className="tip-label">A NOTE FROM INKFLOW</p><h3>Made for the way you think.</h3><p>Your assignments and font files stay right here on your device. No account, no upload, no cloud.</p><div className="tip-decoration"><ArrowDownRight size={18} /></div></section>
          <button className="quiet-create" onClick={onNew}><Plus size={15} /> Start a fresh page</button>
        </div>
      </div>
    </div>
  )
}
