import { FileText, FolderOpen, Moon, PenLine, Plus, Settings, Sun, Type } from 'lucide-react'

export type AppView = 'dashboard' | 'studio' | 'fonts' | 'handwriting' | 'settings'

interface SidebarProps {
  view: AppView
  darkMode: boolean
  onNavigate: (view: AppView) => void
  onNewAssignment: () => void
  onToggleTheme: () => void
}

export function Sidebar({ view, darkMode, onNavigate, onNewAssignment, onToggleTheme }: SidebarProps) {
  return (
    <aside className="sidebar">
      <button className="brand" type="button" onClick={() => onNavigate('dashboard')} aria-label="InkFlow home">
        <span className="brand-mark"><PenLine size={18} /></span>
        <span>inkflow<span className="brand-period">.</span></span>
      </button>

      <button className="primary-button sidebar-new" type="button" onClick={onNewAssignment}>
        <Plus size={16} /> New assignment <span className="shortcut">⌘/Ctrl N</span>
      </button>

      <p className="nav-label">WORKSPACE</p>
      <nav className="sidebar-nav" aria-label="Main navigation">
        <button className={view === 'dashboard' ? 'nav-item active' : 'nav-item'} title="Overview" aria-current={view === 'dashboard' ? 'page' : undefined} onClick={() => onNavigate('dashboard')}>
          <FolderOpen size={17} /> Overview
        </button>
        <button className={view === 'studio' ? 'nav-item active' : 'nav-item'} title="Studio" aria-current={view === 'studio' ? 'page' : undefined} onClick={() => onNavigate('studio')}>
          <FileText size={17} /> Studio
        </button>
        <button className={view === 'fonts' ? 'nav-item active' : 'nav-item'} title="Font library" aria-current={view === 'fonts' ? 'page' : undefined} onClick={() => onNavigate('fonts')}>
          <Type size={17} /> Font library
        </button>
        <button className={view === 'handwriting' ? 'nav-item active' : 'nav-item'} title="My Handwriting" aria-current={view === 'handwriting' ? 'page' : undefined} onClick={() => onNavigate('handwriting')}>
          <PenLine size={17} /> My Handwriting
        </button>
      </nav>

      <div className="sidebar-bottom">
        <button className={view === 'settings' ? 'nav-item active' : 'nav-item'} title="Settings" aria-current={view === 'settings' ? 'page' : undefined} onClick={() => onNavigate('settings')}>
          <Settings size={17} /> Settings
        </button>
        <button className="nav-item theme-toggle" onClick={onToggleTheme}>
          {darkMode ? <Sun size={17} /> : <Moon size={17} />}
          {darkMode ? 'Light appearance' : 'Dark appearance'}
        </button>
        <div className="local-note"><span className="local-dot" /> Your work stays on this device</div>
      </div>
    </aside>
  )
}
