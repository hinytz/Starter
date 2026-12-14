import { useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { isBuiltin } from '../../../shared/clis'
import type { Command, Project, Session } from '../../../shared/types'
import { cliMenu, commandMenu, isLive, kill, launch, newPrompt, openDialog, openMenu, openPrompt, projectMenu, toggleSection, useStore } from '../store'
import { percent } from './format'
import { Icon } from './Icon'

function Row({ label, detail, color, session, selected, onRun, onMenu }: {
  label: string
  detail: string
  color?: string
  session?: Session
  selected: boolean
  onRun(): void
  onMenu: (e: MouseEvent) => void
}) {
  return (
    <div className={`row ${selected ? 'selected' : ''} ${color ? 'tinted' : ''}`} style={color ? ({ '--button-color': color } as CSSProperties) : undefined} onContextMenu={onMenu}>
      <button className="row-main" onClick={onRun} title={detail}>
        <span className={`dot ${session?.status ?? ''}`} />
        <span className="row-text">
          <span>{label}</span>
          <small>{detail}</small>
        </span>
      </button>
      <button className="icon-button quiet" title="Options" aria-label={`Options for ${label}`} onClick={onMenu}>
        <Icon name="more" />
      </button>
      {session && isLive(session) ? (
        <button className="icon-button danger" title="Kill" aria-label={`Kill ${label}`} onClick={() => kill(session.id)}>
          <Icon name="stop" />
        </button>
      ) : (
        <button className="icon-button go" title="Start" aria-label={`Start ${label}`} onClick={onRun}>
          <Icon name="play" />
        </button>
      )}
    </div>
  )
}

/** A heading that folds its rows. Folded, it still shows the rows marked `keep`. */
function Section({ id, title, add, items, children }: {
  id: string
  title: string
  add?: { label: string; run(): void }
  items: { keep: boolean; node: ReactNode }[]
  children?: ReactNode
}) {
  const folded = useStore((s) => s.collapsed[id] ?? false)
  return (
    <section>
      <div className="section-head">
        <h2>
          <button className="section-toggle" aria-expanded={!folded} onClick={() => toggleSection(id)}>
            <Icon name="chevron" size={12} />
            {title}
          </button>
        </h2>
        {add && (
          <button className="icon-button" title={add.label} aria-label={add.label} onClick={add.run}>
            <Icon name="plus" />
          </button>
        )}
      </div>
      {items.filter((item) => !folded || item.keep).map((item) => item.node)}
      {!folded && children}
    </section>
  )
}

export function Sidebar({ project }: { project: Project }) {
  const sessions = useStore((s) => s.sessions)
  const selected = useStore((s) => s.tabs[project.id])
  const clis = useStore((s) => s.clis)
  const installed = useStore((s) => s.installed)
  const openPrompts = useStore((s) => s.openPrompts[project.id])
  const prompts = useStore((s) => s.prompts).filter((p) => p.projectId === project.id)
  const [showHidden, setShowHidden] = useState(false)

  const hidden = project.commands.filter((c) => c.hidden).length
  const visible = project.commands.filter((c) => showHidden || !c.hidden)

  /** A button with a terminal. It stays visible while running, crashed or on screen. */
  const item = (key: string, label: string, detail: string, color: string | undefined, onRun: () => void, menu: () => ReturnType<typeof cliMenu>) => {
    const id = `${project.id}:${key}`
    const session = sessions.find((s) => s.id === id)
    return {
      keep: selected === id || isLive(session) || session?.status === 'crashed',
      node: <Row key={key} label={label} detail={detail} color={color} session={session} selected={selected === id} onRun={onRun} onMenu={(e) => openMenu(e, menu())} />
    }
  }

  const commands = (source: Command['source']) =>
    visible
      .filter((c) => c.source === source)
      .map((c) => item(c.id, c.name, c.cwd ? `${c.cwd}: ${c.command}` : c.command, c.color, () => launch(project.id, c), () => commandMenu(project.id, c)))

  return (
    <aside className="sidebar">
      <button className="sidebar-header" onClick={(e) => openMenu(e, projectMenu(project))} title={project.path}>
        <span>{project.name}</span>
        <Icon name="more" />
      </button>
      <div className="sidebar-scroll">
        <Section id={`${project.id}:detected`} title="Detected" items={commands('detected')}>
          {!project.commands.some((c) => c.source === 'detected') && <p className="hint">Nothing recognised in this folder.</p>}
          {hidden > 0 && (
            <button className="link" onClick={() => setShowHidden(!showHidden)}>
              {showHidden ? 'Hide hidden commands' : `Show ${hidden} hidden`}
            </button>
          )}
        </Section>
        <Section id={`${project.id}:custom`} title="Custom" add={{ label: 'Add custom command', run: () => openDialog({ type: 'command', projectId: project.id }) }} items={commands('custom')} />
        <Section
          id={`${project.id}:ai`}
          title="AI terminals"
          add={{ label: 'Add custom CLI', run: () => openDialog({ type: 'cli' }) }}
          items={clis.map((cli) =>
            item(
              cli.id,
              isBuiltin(cli.id) ? `${cli.name} CLI` : cli.name,
              installed?.[cli.id] === false ? 'Not found on this PC' : 'Opens in the project folder',
              cli.color,
              () => launch(project.id, cli.id),
              () => cliMenu(cli)
            )
          )}
        />
        <Section
          id={`${project.id}:prompts`}
          title="Prompts"
          add={{ label: 'New prompt', run: () => newPrompt(project.id) }}
          items={prompts.map((prompt) => {
            const viewing = selected === `prompt:${prompt.id}`
            return {
              keep: viewing || (openPrompts?.includes(prompt.id) ?? false),
              node: (
                <div key={prompt.id} className={`row ${viewing ? 'selected' : ''}`}>
                  <button className="row-main" onClick={() => openPrompt(project.id, prompt.id)}>
                    <Icon name="prompt" />
                    <span className="row-text">
                      <span>{prompt.title || 'Untitled prompt'}</span>
                    </span>
                  </button>
                </div>
              )
            }
          })}
        />
      </div>
      <SystemFooter />
    </aside>
  )
}

function SystemFooter() {
  const system = useStore((s) => s.metrics?.system)
  const rows: [string, number][] = [
    ['PC CPU', system?.cpu ?? 0],
    ['PC memory', system ? (system.memUsed / system.memTotal) * 100 : 0]
  ]
  return (
    <div className="system">
      {rows.map(([label, value]) => (
        <div key={label} className="system-row">
          <span>{label}</span>
          <span className="bar">
            <span style={{ width: `${value}%` }} />
          </span>
          <span className="number">{system ? percent(value) : '…'}</span>
        </div>
      ))}
    </div>
  )
}
