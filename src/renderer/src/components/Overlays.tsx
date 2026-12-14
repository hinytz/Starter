import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { isBuiltin } from '../../../shared/clis'
import type { Cli, Command, FolderInfo, IconSpec, Project } from '../../../shared/types'
import { api } from '../api'
import { attempt, openDialog, openView, saveCli, useStore } from '../store'
import { COLORS, ProjectIcon } from './ProjectIcon'

function Modal({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="modal" onCancel={() => openDialog(null)}>
      <h2>{title}</h2>
      {children}
    </dialog>
  )
}

function Actions({ submit, danger }: { submit: string; danger?: boolean }) {
  return (
    <div className="actions">
      <button type="button" className="button" onClick={() => openDialog(null)}>
        Cancel
      </button>
      <button type="submit" className={`button ${danger ? 'danger' : 'primary'}`}>
        {submit}
      </button>
    </div>
  )
}

const EMOJI = ['🚀', '🎮', '🛒', '💬', '📱', '🌐', '🧪', '📊', '🎨', '🤖', '🔧', '📚']

function ProjectForm({ project, folder }: { project?: Project; folder?: FolderInfo }) {
  const suggestion = folder?.iconSrc
  const [name, setName] = useState(project?.name ?? folder?.name ?? '')
  const [path, setPath] = useState(project?.path ?? folder?.path ?? '')
  const [icon, setIcon] = useState<IconSpec>(
    () => project?.icon ?? (suggestion ? { kind: 'image', src: suggestion } : { kind: 'initials', color: COLORS[Math.floor(Math.random() * COLORS.length)] })
  )
  const color = icon.kind === 'image' ? COLORS[0] : icon.color
  const image = icon.kind === 'image' ? icon.src : suggestion

  const save = (event: FormEvent) => {
    event.preventDefault()
    const draft = { name: name.trim(), path, icon }
    if (!draft.name) return
    openDialog(null)
    attempt(project ? api.updateProject(project.id, draft) : api.addProject(draft).then(openView))
  }

  return (
    <Modal title={project ? 'Edit project' : 'Add project'}>
      <form onSubmit={save}>
        <div className="preview">
          <ProjectIcon icon={icon} name={name} />
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </label>
        </div>
        <label>
          Folder
          <span className="field-row">
            <input value={path} readOnly />
            <button type="button" className="button" onClick={() => attempt(api.pickFolder().then((f) => f && setPath(f.path)))}>
              Change
            </button>
          </span>
        </label>
        <fieldset>
          <legend>Icon</legend>
          <div className="choices">
            <button type="button" className={`button ${icon.kind === 'initials' ? 'on' : ''}`} onClick={() => setIcon({ kind: 'initials', color })}>
              Initials
            </button>
            {image && (
              <button type="button" className={`button ${icon.kind === 'image' ? 'on' : ''}`} onClick={() => setIcon({ kind: 'image', src: image })}>
                {suggestion === image ? 'Project icon' : 'Image'}
              </button>
            )}
            <button type="button" className="button" onClick={() => attempt(api.pickImage().then((src) => src && setIcon({ kind: 'image', src })))}>
              Choose image
            </button>
            <input
              className="emoji-input"
              aria-label="Any emoji"
              placeholder="Emoji"
              value={icon.kind === 'emoji' ? icon.emoji : ''}
              onChange={(e) => {
                const last = [...new Intl.Segmenter().segment(e.target.value)].at(-1)?.segment
                setIcon(last ? { kind: 'emoji', emoji: last, color } : { kind: 'initials', color })
              }}
            />
          </div>
          <div className="choices">
            {EMOJI.map((emoji) => (
              <button type="button" key={emoji} className="swatch emoji" aria-label={emoji} onClick={() => setIcon({ kind: 'emoji', emoji, color })}>
                {emoji}
              </button>
            ))}
          </div>
          {icon.kind !== 'image' && (
            <div className="choices">
              {COLORS.map((c) => (
                <button type="button" key={c} className={`swatch ${c === color ? 'on' : ''}`} style={{ background: c }} aria-label={`Color ${c}`} onClick={() => setIcon({ ...icon, color: c })} />
              ))}
            </div>
          )}
        </fieldset>
        {folder && !project && (
          <p className="hint">
            {folder.commands.length
              ? `Found ${folder.commands.length} ${folder.commands.length === 1 ? 'command' : 'commands'}: ${folder.commands.map((c) => c.name).join(', ')}`
              : 'No commands recognised. You can add your own after saving.'}
          </p>
        )}
        <Actions submit={project ? 'Save project' : 'Add project'} />
      </form>
    </Modal>
  )
}

function parseEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const at = line.indexOf('=')
    if (at > 0) env[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return env
}

function ColorField({ value, onChange }: { value?: string; onChange(color?: string): void }) {
  return (
    <fieldset>
      <legend>Button colour</legend>
      <div className="choices">
        <button type="button" className={`button ${value ? '' : 'on'}`} onClick={() => onChange(undefined)}>
          Default
        </button>
        {COLORS.map((c) => (
          <button type="button" key={c} className={`swatch ${c === value ? 'on' : ''}`} style={{ background: c }} aria-label={`Color ${c}`} onClick={() => onChange(c)} />
        ))}
        <input type="color" className={`color-input ${value && !COLORS.includes(value) ? 'on' : ''}`} title="Any colour" aria-label="Any colour" value={value ?? COLORS[0]} onChange={(e) => onChange(e.target.value)} />
      </div>
    </fieldset>
  )
}

function CliForm({ cli }: { cli?: Cli }) {
  const [name, setName] = useState(cli?.name ?? '')
  const [line, setLine] = useState(cli?.command ?? '')
  const [color, setColor] = useState(cli?.color)
  const builtin = cli !== undefined && isBuiltin(cli.id)

  const save = (event: FormEvent) => {
    event.preventDefault()
    openDialog(null)
    saveCli({ id: cli?.id ?? '', name, command: line, color })
  }

  return (
    <Modal title={builtin ? `${cli.name} colour` : cli ? 'Edit CLI' : 'Add custom CLI'}>
      <form onSubmit={save}>
        {!builtin && (
          <>
            <label>
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Aider" required autoFocus />
            </label>
            <label>
              Command
              <input className="mono" value={line} onChange={(e) => setLine(e.target.value)} placeholder="aider" required />
            </label>
            <p>Available in every project. It opens in the project folder.</p>
          </>
        )}
        <ColorField value={color} onChange={setColor} />
        <Actions submit={cli ? 'Save' : 'Add CLI'} />
      </form>
    </Modal>
  )
}

function CommandForm({ projectId, command }: { projectId: string; command?: Command }) {
  const [name, setName] = useState(command?.name ?? '')
  const [line, setLine] = useState(command?.command ?? '')
  const [cwd, setCwd] = useState(command?.cwd ?? '')
  const [env, setEnv] = useState(Object.entries(command?.env ?? {}).map(([k, v]) => `${k}=${v}`).join('\n'))

  const [color, setColor] = useState(command?.color)

  const save = (event: FormEvent) => {
    event.preventDefault()
    openDialog(null)
    const next = {
      name: name.trim(),
      command: line.trim(),
      cwd: cwd.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''),
      env: parseEnv(env)
    }
    // A new colour alone leaves a suggestion where it is. Any other edit makes it
    // the user's own, so a rescan leaves it alone.
    const same = command && JSON.stringify(next) === JSON.stringify({ name: command.name, command: command.command, cwd: command.cwd, env: command.env })
    attempt(api.saveCommand(projectId, { ...command, ...next, id: command?.id ?? '', source: same ? command.source : 'custom', color }))
  }

  return (
    <Modal title={command ? 'Edit command' : 'Add custom command'}>
      <form onSubmit={save}>
        <label>
          Button name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="API server" required autoFocus />
        </label>
        <label>
          Command
          <input className="mono" value={line} onChange={(e) => setLine(e.target.value)} placeholder="npm run dev -- --port 4000" required />
        </label>
        <label>
          Subfolder (leave empty for the project root)
          <input className="mono" value={cwd} onChange={(e) => setCwd(e.target.value)} placeholder="apps/api" />
        </label>
        <label>
          Environment variables, one NAME=value per line
          <textarea className="mono" rows={3} value={env} onChange={(e) => setEnv(e.target.value)} />
        </label>
        <ColorField value={color} onChange={setColor} />
        <Actions submit={command ? 'Save command' : 'Add command'} />
      </form>
    </Modal>
  )
}

function ContextMenu() {
  const menu = useStore((s) => s.menu)
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = ref.current
    if (!menu || !element) return
    element.style.left = `${Math.min(menu.x, window.innerWidth - element.offsetWidth - 8)}px`
    element.style.top = `${Math.min(menu.y, window.innerHeight - element.offsetHeight - 8)}px`
    element.querySelector('button')?.focus()
  }, [menu])

  useEffect(() => {
    if (!menu) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) useStore.setState({ menu: null })
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', close)
    }
  }, [menu])

  if (!menu) return null
  return (
    <div ref={ref} className="menu" role="menu">
      {menu.items.map((item) => (
        <button
          key={item.label}
          role="menuitem"
          className={item.danger ? 'danger' : ''}
          onClick={() => {
            useStore.setState({ menu: null })
            item.run()
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

export function Overlays() {
  const dialog = useStore((s) => s.dialog)
  const error = useStore((s) => s.error)
  const notice = useStore((s) => s.notice)
  return (
    <>
      {dialog?.type === 'project' && <ProjectForm project={dialog.project} folder={dialog.folder} />}
      {dialog?.type === 'command' && <CommandForm projectId={dialog.projectId} command={dialog.command} />}
      {dialog?.type === 'cli' && <CliForm cli={dialog.cli} />}
      {dialog?.type === 'confirm' && (
        <Modal title={dialog.title}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              openDialog(null)
              dialog.run()
            }}
          >
            <p>{dialog.body}</p>
            <Actions submit={dialog.action} danger />
          </form>
        </Modal>
      )}
      <ContextMenu />
      {(error || notice) && (
        <div className={`toast ${error ? '' : 'info'}`} role={error ? 'alert' : 'status'}>
          <span>{error ?? notice}</span>
          <button className="button" onClick={() => useStore.setState({ error: null, notice: null })}>
            Dismiss
          </button>
        </div>
      )}
    </>
  )
}
