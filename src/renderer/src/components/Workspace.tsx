import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { isBuiltin } from '../../../shared/clis'
import type { Command, Project, Session } from '../../../shared/types'
import { api } from '../api'
import { attempt, cliMenu, closePrompt, closeTab, commandMenu, isLive, kill, launch, newPrompt, openDialog, openMenu, openPrompt, openTab, restart, toggleMetrics, useStore, type MenuItem } from '../store'
import { attachTerminal, clearTerminal, copyTerminal, findInTerminal } from '../terminals'
import { Icon } from './Icon'
import { PromptEditor } from './PromptEditor'

function TerminalView({ sessionId }: { sessionId: string }) {
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => attachTerminal(sessionId, container.current!), [sessionId])
  return (
    <div className="terminal-box">
      <div ref={container} />
    </div>
  )
}

function Tile({ label, detail, color, onRun, menu }: { label: string; detail: string; color?: string; onRun(): void; menu(): MenuItem[] }) {
  const open = (e: MouseEvent) => openMenu(e, menu())
  return (
    <div className="tile-box" onContextMenu={open}>
      <button className={`tile ${color ? 'tinted' : ''}`} style={color ? ({ '--button-color': color } as CSSProperties) : undefined} onClick={onRun}>
        <Icon name="terminal" size={18} />
        <span>{label}</span>
        <code>{detail}</code>
      </button>
      <button className="icon-button" title="Options" aria-label={`Options for ${label}`} onClick={open}>
        <Icon name="more" />
      </button>
    </div>
  )
}

/** What a project shows before anything has been started: its buttons, large. */
function Launchpad({ project }: { project: Project }) {
  const clis = useStore((s) => s.clis)
  const installed = useStore((s) => s.installed)
  const prompts = useStore((s) => s.prompts).filter((p) => p.projectId === project.id)
  const tiles = (source: Command['source']) =>
    project.commands
      .filter((c) => c.source === source && !c.hidden)
      .map((c) => (
        <Tile key={c.id} label={c.name} detail={c.cwd ? `${c.cwd}: ${c.command}` : c.command} color={c.color} onRun={() => launch(project.id, c)} menu={() => commandMenu(project.id, c)} />
      ))
  const detected = tiles('detected')

  return (
    <div className="launchpad">
      <h1>{project.name}</h1>
      <p className="path">{project.path}</p>
      {detected.length > 0 && (
        <section className="launch-group">
          <h2>Detected</h2>
          <div className="tiles">{detected}</div>
        </section>
      )}
      <section className="launch-group">
        <h2>Custom</h2>
        <div className="tiles">
          {tiles('custom')}
          <button className="tile dashed" onClick={() => openDialog({ type: 'command', projectId: project.id })}>
            <Icon name="plus" size={18} />
            <span>Add custom command</span>
          </button>
        </div>
      </section>
      <section className="launch-group">
        <h2>AI terminals</h2>
        <div className="tiles">
          {clis.map((cli) => (
            <Tile
              key={cli.id}
              label={isBuiltin(cli.id) ? `${cli.name} CLI` : cli.name}
              detail={installed?.[cli.id] === false ? 'Not found on this PC' : cli.command}
              color={cli.color}
              onRun={() => launch(project.id, cli.id)}
              menu={() => cliMenu(cli)}
            />
          ))}
          <button className="tile dashed" onClick={() => openDialog({ type: 'cli' })}>
            <Icon name="plus" size={18} />
            <span>Add custom CLI</span>
          </button>
        </div>
      </section>
      <section className="launch-group">
        <h2>Prompts</h2>
        <div className="tiles">
          {prompts.map((prompt) => (
            <button key={prompt.id} className="tile" onClick={() => openPrompt(project.id, prompt.id)}>
              <Icon name="prompt" size={18} />
              <span>{prompt.title || 'Untitled prompt'}</span>
            </button>
          ))}
          <button className="tile dashed" onClick={() => newPrompt(project.id)}>
            <Icon name="plus" size={18} />
            <span>New prompt</span>
          </button>
        </div>
      </section>
    </div>
  )
}

const STATUS = { running: 'Running', stopping: 'Stopping…', stopped: 'Stopped', crashed: 'Crashed' }

function Toolbar({ session }: { session: Session }) {
  const [query, setQuery] = useState('')
  return (
    <div className="toolbar">
      <span className="status">
        <span className={`dot ${session.status}`} />
        {STATUS[session.status]}
        {session.status === 'crashed' && session.exitCode !== undefined && ` (code ${session.exitCode})`}
      </span>
      {isLive(session) ? (
        <>
          <button className="button" onClick={() => restart(session.id)} disabled={session.status === 'stopping'}>
            <Icon name="restart" /> Restart
          </button>
          <button className="button danger" onClick={() => kill(session.id)} disabled={session.status === 'stopping'}>
            <Icon name="stop" /> Kill
          </button>
        </>
      ) : (
        <button className="button primary" onClick={() => restart(session.id)}>
          <Icon name="play" /> Start
        </button>
      )}
      {session.url && (
        <button className="button" onClick={() => attempt(api.openUrl(session.url!))} title={session.url}>
          <Icon name="external" /> Open in browser
        </button>
      )}
      <span className="spacer" />
      <label className="search">
        <Icon name="search" />
        <input
          value={query}
          placeholder="Search output"
          onChange={(e) => {
            setQuery(e.target.value)
            findInTerminal(session.id, e.target.value)
          }}
          onKeyDown={(e) => e.key === 'Enter' && findInTerminal(session.id, query, e.shiftKey)}
        />
      </label>
      <button className="icon-button" title="Copy output" aria-label="Copy output" onClick={() => copyTerminal(session.id)}>
        <Icon name="copy" />
      </button>
      <button className="icon-button" title="Clear output" aria-label="Clear output" onClick={() => clearTerminal(session.id)}>
        <Icon name="clear" />
      </button>
    </div>
  )
}

export function Workspace({ project }: { project: Project }) {
  const all = useStore((s) => s.sessions)
  const chosen = useStore((s) => s.tabs[project.id])
  const metricsOpen = useStore((s) => s.metricsOpen)
  const sessions = all.filter((s) => s.projectId === project.id)
  const prompts = useStore((s) => s.prompts)
  const openIds = useStore((s) => s.openPrompts[project.id]) ?? []
  const openTabs = openIds.flatMap((id) => prompts.find((p) => p.id === id && p.projectId === project.id) ?? [])
  const prompt = openTabs.find((p) => `prompt:${p.id}` === chosen)
  const active = chosen === null || prompt ? undefined : (sessions.find((s) => s.id === chosen) ?? sessions[0])

  return (
    <main className="workspace">
      <div className="tabs">
        <button className={`tab ${active || prompt ? '' : 'selected'}`} onClick={() => openTab(project.id, null)}>
          Buttons
        </button>
        {sessions.map((session) => (
          <div key={session.id} className={`tab ${active?.id === session.id ? 'selected' : ''}`}>
            <button onClick={() => openTab(project.id, session.id)} onAuxClick={(e) => e.button === 1 && closeTab(session)}>
              <span className={`dot ${session.status}`} />
              {session.title}
            </button>
            <button className="tab-close" title="Close tab" aria-label={`Close ${session.title}`} onClick={() => closeTab(session)}>
              <Icon name="close" size={12} />
            </button>
          </div>
        ))}
        {openTabs.map((p) => (
          <div key={p.id} className={`tab ${prompt?.id === p.id ? 'selected' : ''}`}>
            <button onClick={() => openPrompt(project.id, p.id)} onAuxClick={(e) => e.button === 1 && closePrompt(project.id, p.id)}>
              <Icon name="prompt" size={14} />
              <span className="tab-title">{p.title || 'Untitled prompt'}</span>
            </button>
            <button className="tab-close" title="Close tab" aria-label={`Close ${p.title || 'Untitled prompt'}`} onClick={() => closePrompt(project.id, p.id)}>
              <Icon name="close" size={12} />
            </button>
          </div>
        ))}
        <span className="spacer" />
        <button className={`icon-button ${metricsOpen ? 'on' : ''}`} title="Show or hide usage" aria-label="Show or hide usage" aria-pressed={metricsOpen} onClick={toggleMetrics}>
          <Icon name="gauge" size={18} />
        </button>
      </div>
      {prompt ? (
        <PromptEditor key={prompt.id} prompt={prompt} />
      ) : active ? (
        <>
          <Toolbar key={`bar-${active.id}`} session={active} />
          <TerminalView key={active.id} sessionId={active.id} />
        </>
      ) : (
        <Launchpad project={project} />
      )}
    </main>
  )
}
