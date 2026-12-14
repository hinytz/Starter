import { useEffect } from 'react'
import { Home } from './components/Home'
import { Library } from './components/Library'
import { MetricsPanel } from './components/MetricsPanel'
import { Overlays } from './components/Overlays'
import { Rail } from './components/Rail'
import { Sidebar } from './components/Sidebar'
import { Workspace } from './components/Workspace'
import { connect, openView, useStore } from './store'

export function App() {
  const ready = useStore((s) => s.ready)
  const project = useStore((s) => s.projects.find((p) => p.id === s.view))
  const library = useStore((s) => s.view === 'library')
  const metricsOpen = useStore((s) => s.metricsOpen)

  useEffect(connect, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || !/^[1-9]$/.test(e.key)) return
      const target = useStore.getState().projects[Number(e.key) - 1]
      if (!target) return
      e.preventDefault()
      openView(target.id)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  return (
    <div className="app">
      <div className="titlebar">{project?.name ?? (library ? 'Prompt library' : 'Starter')}</div>
      <Rail />
      {!ready ? null : project ? (
        <div className={`project ${metricsOpen ? '' : 'no-metrics'}`}>
          <Sidebar key={project.id} project={project} />
          <Workspace project={project} />
          {metricsOpen && <MetricsPanel project={project} />}
        </div>
      ) : library ? (
        <Library />
      ) : (
        <Home />
      )}
      <Overlays />
    </div>
  )
}
