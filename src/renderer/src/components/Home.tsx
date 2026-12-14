import { api } from '../api'
import { addProject, attempt, isLive, kill, openTab, openView, useStore } from '../store'
import { bytes, percent, since } from './format'
import { Gauge } from './Gauge'
import { Icon } from './Icon'
import { ProjectIcon } from './ProjectIcon'

export function Home() {
  const projects = useStore((s) => s.projects)
  const sessions = useStore((s) => s.sessions).filter(isLive)
  const metrics = useStore((s) => s.metrics)
  const system = metrics?.system
  const now = Date.now()

  if (projects.length === 0) {
    return (
      <main className="home empty">
        <h1>Add your first project</h1>
        <p>Pick a folder and Starter finds the commands that run it.</p>
        <button className="button primary large" onClick={addProject}>
          <Icon name="plus" /> Add project
        </button>
      </main>
    )
  }

  return (
    <main className="home">
      <header>
        <h1>{sessions.length ? `${sessions.length} running` : 'Nothing running'}</h1>
        <button className="button danger" disabled={!sessions.length} onClick={() => attempt(api.stopAll())}>
          <Icon name="stop" /> Kill all
        </button>
      </header>
      <div className="home-gauges">
        <Gauge label="PC CPU" value={(system?.cpu ?? 0) / 100} display={percent(system?.cpu ?? 0)} detail="all programs" />
        <Gauge
          label="PC memory"
          value={system ? system.memUsed / system.memTotal : 0}
          display={bytes(system?.memUsed ?? 0)}
          detail={system ? `of ${bytes(system.memTotal)}` : 'all programs'}
        />
      </div>
      <div className="home-list">
        {sessions.length === 0
          ? projects.map((project) => (
              <button key={project.id} className="home-row clickable" onClick={() => openView(project.id)}>
                <ProjectIcon icon={project.icon} name={project.name} />
                <span className="home-name">
                  <strong>{project.name}</strong>
                  <small>{project.path}</small>
                </span>
              </button>
            ))
          : sessions.map((session) => {
              const project = projects.find((p) => p.id === session.projectId)
              if (!project) return null
              const usage = metrics?.sessions[session.id]
              return (
                <div key={session.id} className="home-row">
                  <ProjectIcon icon={project.icon} name={project.name} />
                  <button className="home-name" onClick={() => openTab(project.id, session.id)}>
                    <strong>{project.name}</strong>
                    <small>{session.title}</small>
                  </button>
                  <span className="number">{usage ? percent(usage.cpu) : '…'} CPU</span>
                  <span className="number">{usage ? bytes(usage.memory) : '…'}</span>
                  <span className="number">{since(session.startedAt, now)}</span>
                  <button className="button danger" onClick={() => kill(session.id)}>
                    <Icon name="stop" /> Kill
                  </button>
                </div>
              )
            })}
      </div>
    </main>
  )
}
