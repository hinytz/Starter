import { useState } from 'react'
import { api } from '../api'
import { addProject, attempt, isLive, openMenu, openView, projectMenu, useStore } from '../store'
import { Icon } from './Icon'
import { ProjectIcon } from './ProjectIcon'

export function Rail() {
  const projects = useStore((s) => s.projects)
  const sessions = useStore((s) => s.sessions)
  const view = useStore((s) => s.view)
  const [dragged, setDragged] = useState<string | null>(null)

  const drop = (target: string) => {
    if (!dragged || dragged === target) return
    const ids = projects.map((p) => p.id)
    const to = ids.indexOf(target)
    ids.splice(ids.indexOf(dragged), 1)
    ids.splice(to, 0, dragged)
    attempt(api.reorderProjects(ids))
  }

  return (
    <nav className="rail" aria-label="Projects">
      <div className={`rail-item ${view === 'home' ? 'active' : ''}`}>
        <button className="rail-button utility" title="All running" aria-label="All running" onClick={() => openView('home')}>
          <Icon name="home" size={22} />
        </button>
      </div>
      <div className={`rail-item ${view === 'library' ? 'active' : ''}`}>
        <button className="rail-button utility" title="Prompt library" aria-label="Prompt library" onClick={() => openView('library')}>
          <Icon name="prompt" size={22} />
        </button>
      </div>
      <hr />
      {projects.map((project, index) => {
        const mine = sessions.filter((s) => s.projectId === project.id)
        const running = mine.filter((s) => isLive(s) && s.kind === 'command').length
        const crashed = mine.some((s) => s.status === 'crashed')
        return (
          <div
            key={project.id}
            className={`rail-item ${view === project.id ? 'active' : ''}`}
            draggable
            onDragStart={() => setDragged(project.id)}
            onDragEnd={() => setDragged(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => drop(project.id)}
          >
            <button
              className="rail-button"
              title={`${project.name}${running ? `, ${running} running` : ''}${index < 9 ? ` (Ctrl+${index + 1})` : ''}`}
              aria-label={project.name}
              onClick={() => openView(project.id)}
              onContextMenu={(e) => openMenu(e, projectMenu(project))}
            >
              <ProjectIcon icon={project.icon} name={project.name} />
            </button>
            {(running > 0 || crashed) && <span className={`rail-badge ${running ? 'running' : 'crashed'}`} />}
          </div>
        )
      })}
      <div className="rail-item">
        <button className="rail-button utility add" title="Add project" aria-label="Add project" onClick={addProject}>
          <Icon name="plus" size={22} />
        </button>
      </div>
    </nav>
  )
}
