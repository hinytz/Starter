import type { Project } from '../../../shared/types'
import { api } from '../api'
import { attempt, isLive, openTab, useStore } from '../store'
import { bytes, percent, since } from './format'
import { Gauge } from './Gauge'

export function MetricsPanel({ project }: { project: Project }) {
  const metrics = useStore((s) => s.metrics)
  const sessions = useStore((s) => s.sessions).filter((s) => s.projectId === project.id && isLive(s))
  const usage = metrics?.projects[project.id]
  const total = metrics?.system.memTotal ?? 0
  const now = Date.now()

  return (
    <aside className="metrics" aria-label="Project usage">
      <h2>This project</h2>
      <Gauge label="CPU" value={(usage?.cpu ?? 0) / 100} display={percent(usage?.cpu ?? 0)} detail="of this PC" />
      <Gauge
        label="Memory"
        value={total ? (usage?.memory ?? 0) / total : 0}
        display={bytes(usage?.memory ?? 0)}
        detail={total ? `of ${bytes(total)}` : 'of this PC'}
      />
      {sessions.length === 0 ? (
        <p className="hint">Start something to see what it uses.</p>
      ) : (
        <ul className="processes">
          {sessions.map((session) => {
            const own = metrics?.sessions[session.id]
            return (
              <li key={session.id}>
                <button className="link strong" onClick={() => openTab(project.id, session.id)}>
                  {session.title}
                </button>
                <span>{own ? `${percent(own.cpu)} CPU, ${bytes(own.memory)}` : 'Measuring…'}</span>
                <span>
                  Up {since(session.startedAt, now)}
                  {own ? `, ${own.processes} ${own.processes === 1 ? 'process' : 'processes'}` : ''}
                </span>
                {session.url && (
                  <button className="link" onClick={() => attempt(api.openUrl(session.url!))}>
                    {session.url}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </aside>
  )
}
