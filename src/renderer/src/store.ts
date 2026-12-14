import { create } from 'zustand'
import { isBuiltin } from '../../shared/clis'
import type { AppState, Cli, CliKind, Command, FolderInfo, Metrics, Project, Prompt, Session } from '../../shared/types'
import { api } from './api'
import { disposeMissing, terminalSize } from './terminals'

export interface MenuItem {
  label: string
  danger?: boolean
  run(): void
}

export type Dialog =
  | { type: 'project'; project?: Project; folder?: FolderInfo }
  | { type: 'command'; projectId: string; command?: Command }
  | { type: 'cli'; cli?: Cli }
  | { type: 'confirm'; title: string; body: string; action: string; run(): void }

interface State {
  ready: boolean
  projects: Project[]
  sessions: Session[]
  prompts: Prompt[]
  /** The prompt open in the shared library. */
  libraryPrompt: string | null
  metrics: Metrics | null
  clis: Cli[]
  /** Which CLIs were found on this PC. Null until checked. */
  installed: Record<CliKind, boolean> | null
  /** Prompts open as tabs, per project. They stay until closed. */
  openPrompts: Record<string, string[]>
  /** Folded sidebar sections, keyed `projectId:section`. */
  collapsed: Record<string, boolean>
  /** A project id, 'home' or 'library'. */
  view: string
  /** The open tab per project; null means the buttons page. */
  tabs: Record<string, string | null>
  metricsOpen: boolean
  dialog: Dialog | null
  menu: { x: number; y: number; items: MenuItem[] } | null
  error: string | null
  notice: string | null
}

function remembered<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') as T
  } catch {
    return fallback
  }
}

export const useStore = create<State>(() => ({
  ready: false,
  projects: [],
  sessions: [],
  prompts: [],
  libraryPrompt: null,
  metrics: null,
  clis: [],
  installed: null,
  openPrompts: remembered('openPrompts', {}),
  collapsed: remembered('collapsed', {}),
  view: 'home',
  tabs: {},
  metricsOpen: localStorage.getItem('metricsOpen') !== 'false',
  dialog: null,
  menu: null,
  error: null,
  notice: null
}))

const set = useStore.setState
const get = useStore.getState

export const isLive = (session?: Session): boolean => session?.status === 'running' || session?.status === 'stopping'

/** Runs an action and shows its failure instead of losing it. */
export function attempt(work: Promise<unknown>): void {
  work.catch((error: Error) => set({ error: error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }))
}

const checkClis = (): void => attempt(api.installedClis().then((installed) => set({ installed })))

export function connect(): () => void {
  const apply = ({ projects, sessions, prompts, clis }: AppState) => {
    disposeMissing(new Set(sessions.map((s) => s.id)))
    const { view, ready } = get()
    const known = view === 'home' || view === 'library' || projects.some((p) => p.id === view)
    set({ projects, sessions, prompts, clis, ready: true, view: !ready ? (projects[0]?.id ?? 'home') : known ? view : 'home' })
  }
  const offState = api.onState(apply)
  const offMetrics = api.onMetrics((metrics) => set({ metrics }))
  attempt(api.getState().then(apply))
  // Checked again on focus, in case one was installed in the meantime.
  checkClis()
  window.addEventListener('focus', checkClis)
  return () => {
    window.removeEventListener('focus', checkClis)
    offState()
    offMetrics()
  }
}

export const openView = (view: string): void => set({ view, menu: null })
export const openDialog = (dialog: Dialog | null): void => set({ dialog, menu: null })
export const openTab = (projectId: string, sessionId: string | null): void =>
  set((s) => ({ view: projectId, tabs: { ...s.tabs, [projectId]: sessionId } }))

export function openMenu(event: { clientX: number; clientY: number; preventDefault(): void; stopPropagation(): void }, items: MenuItem[]): void {
  event.preventDefault()
  event.stopPropagation()
  set({ menu: { x: event.clientX, y: event.clientY, items } })
}

export function toggleMetrics(): void {
  const metricsOpen = !get().metricsOpen
  localStorage.setItem('metricsOpen', String(metricsOpen))
  set({ metricsOpen })
}

export function addProject(): void {
  attempt(api.pickFolder().then((folder) => folder && openDialog({ type: 'project', folder })))
}

/** Focuses the button's tab, starting its process first if it is not running. */
export function launch(projectId: string, target: Command | CliKind): void {
  const id = `${projectId}:${typeof target === 'string' ? target : target.id}`
  if (isLive(get().sessions.find((s) => s.id === id))) return openTab(projectId, id)
  const start =
    typeof target === 'string' ? api.startCli(projectId, target, terminalSize()) : api.startCommand(projectId, target.id, terminalSize())
  attempt(start.then((sessionId) => openTab(projectId, sessionId)))
}

/** Opens a prompt where it belongs: its project's workspace, or the library. */
export function openPrompt(projectId: string | null, promptId: string): void {
  if (!projectId) return set({ view: 'library', libraryPrompt: promptId })
  const open = get().openPrompts[projectId] ?? []
  if (!open.includes(promptId)) setOpenPrompts(projectId, [...open, promptId])
  openTab(projectId, `prompt:${promptId}`)
}

function setOpenPrompts(projectId: string, ids: string[]): void {
  const openPrompts = { ...get().openPrompts, [projectId]: ids }
  localStorage.setItem('openPrompts', JSON.stringify(openPrompts))
  set({ openPrompts })
}

/** Closes the tab only; the prompt stays in the sidebar. */
export function closePrompt(projectId: string, promptId: string): void {
  const open = get().openPrompts[projectId] ?? []
  const rest = open.filter((id) => id !== promptId)
  const wasSelected = get().tabs[projectId] === `prompt:${promptId}`
  setOpenPrompts(projectId, rest)
  if (!wasSelected) return
  const next = rest[Math.min(open.indexOf(promptId), rest.length - 1)]
  set((s) => {
    const tabs = { ...s.tabs }
    if (next) tabs[projectId] = `prompt:${next}`
    else delete tabs[projectId]
    return { tabs }
  })
}

export function toggleSection(key: string): void {
  const collapsed = { ...get().collapsed, [key]: !get().collapsed[key] }
  localStorage.setItem('collapsed', JSON.stringify(collapsed))
  set({ collapsed })
}

export function newPrompt(projectId: string | null): void {
  attempt(api.createPrompt(projectId).then((id) => openPrompt(projectId, id)))
}

export const kill = (sessionId: string): void => attempt(api.stop(sessionId))
export const restart = (sessionId: string): void => attempt(api.restart(sessionId, terminalSize()))

function send(session: Session, text: string): void {
  attempt(api.sendPrompt(session.id, text).then(() => openTab(session.projectId, session.id)))
}

/** Where a prompt can go: its project's CLIs, or any open one for a shared prompt. */
export function sendMenu(projectId: string | null, text: string): MenuItem[] {
  const { sessions, projects, clis } = get()
  if (projectId) {
    return clis.map(({ id, name }) => {
      const session = sessions.find((s) => s.id === `${projectId}:${id}`)
      if (session && isLive(session)) return { label: `Send to ${name}`, run: () => send(session, text) }
      return {
        label: `Open ${name} first`,
        run: () => {
          launch(projectId, id)
          set({ notice: `${name} is starting. When it is ready, go back to the prompt and send it.` })
        }
      }
    })
  }
  return sessions
    .filter((s) => s.kind !== 'command' && isLive(s))
    .map((s) => ({ label: `Send to ${s.title} in ${projects.find((p) => p.id === s.projectId)?.name}`, run: () => send(s, text) }))
}

export function closeTab(session: Session): void {
  if (!isLive(session)) return attempt(api.closeSession(session.id))
  openDialog({
    type: 'confirm',
    title: `Close ${session.title}?`,
    body: 'It is still running. Closing the tab kills it.',
    action: 'Kill and close',
    run: () => attempt(api.closeSession(session.id))
  })
}

export function commandMenu(projectId: string, command: Command): MenuItem[] {
  return [
    { label: 'Edit command', run: () => openDialog({ type: 'command', projectId, command }) },
    command.source === 'detected'
      ? { label: command.hidden ? 'Show in list' : 'Hide from list', run: () => attempt(api.saveCommand(projectId, { ...command, hidden: !command.hidden })) }
      : { label: 'Delete command', danger: true, run: () => attempt(api.deleteCommand(projectId, command.id)) }
  ]
}

export function saveCli(cli: Cli): void {
  attempt(api.saveCli(cli).then(checkClis))
}

export function cliMenu(cli: Cli): MenuItem[] {
  if (isBuiltin(cli.id)) return [{ label: 'Change colour', run: () => openDialog({ type: 'cli', cli }) }]
  return [
    { label: 'Edit CLI', run: () => openDialog({ type: 'cli', cli }) },
    {
      label: 'Delete CLI',
      danger: true,
      run: () =>
        openDialog({
          type: 'confirm',
          title: `Delete ${cli.name}?`,
          body: 'It is removed from every project, and any terminal running it is killed.',
          action: 'Delete CLI',
          run: () => attempt(api.deleteCli(cli.id))
        })
    }
  ]
}

export function projectMenu(project: Project): MenuItem[] {
  return [
    { label: 'Edit project', run: () => openDialog({ type: 'project', project }) },
    { label: 'Add custom command', run: () => openDialog({ type: 'command', projectId: project.id }) },
    { label: 'Scan folder again', run: () => attempt(api.rescan(project.id)) },
    { label: 'Open in Explorer', run: () => attempt(api.openFolder(project.id)) },
    {
      label: 'Remove project',
      danger: true,
      run: () =>
        openDialog({
          type: 'confirm',
          title: `Remove ${project.name}?`,
          body: 'Anything running for it is killed. Its prompts move to the prompt library. The folder and its files stay on your disk.',
          action: 'Remove project',
          run: () => attempt(api.removeProject(project.id))
        })
    }
  ]
}
