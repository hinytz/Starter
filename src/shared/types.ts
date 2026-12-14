export type IconSpec =
  | { kind: 'initials'; color: string }
  | { kind: 'emoji'; emoji: string; color: string }
  | { kind: 'image'; src: string }

export interface Command {
  id: string
  name: string
  command: string
  /** Folder relative to the project root, '' for the root itself. */
  cwd: string
  env: Record<string, string>
  source: 'detected' | 'custom'
  hidden?: boolean
  color?: string
}

export interface Project {
  id: string
  name: string
  path: string
  icon: IconSpec
  commands: Command[]
}

/** A CLI's id: 'claude', 'grok' or one the user added. */
export type CliKind = string

export interface Cli {
  id: CliKind
  name: string
  command: string
  color?: string
}
export type SessionStatus = 'running' | 'stopping' | 'stopped' | 'crashed'

export interface Session {
  /** `${projectId}:${commandId or CLI kind}`, so each button owns one tab. */
  id: string
  projectId: string
  kind: 'command' | 'cli'
  commandId?: string
  title: string
  status: SessionStatus
  startedAt: number
  exitCode?: number
  url?: string
}

export interface Usage {
  /** Percent of the whole machine, 0-100. */
  cpu: number
  memory: number
  processes: number
}

export interface Metrics {
  system: { cpu: number; memUsed: number; memTotal: number }
  projects: Record<string, Usage>
  sessions: Record<string, Usage>
}

export interface Prompt {
  id: string
  /** null for the shared library. */
  projectId: string | null
  title: string
  /** Markdown, exactly what gets copied. */
  body: string
  updatedAt: number
}

export interface AppState {
  projects: Project[]
  sessions: Session[]
  prompts: Prompt[]
  clis: Cli[]
}

export interface FolderInfo {
  path: string
  name: string
  commands: Command[]
  iconSrc: string | null
}

export interface ProjectDraft {
  path: string
  name: string
  icon: IconSpec
}

export interface Size {
  cols: number
  rows: number
}

export interface Api {
  getState(): Promise<AppState>
  pickFolder(): Promise<FolderInfo | null>
  pickImage(): Promise<string | null>
  addProject(draft: ProjectDraft): Promise<string>
  updateProject(id: string, draft: ProjectDraft): Promise<void>
  removeProject(id: string): Promise<void>
  reorderProjects(ids: string[]): Promise<void>
  rescan(id: string): Promise<void>
  saveCommand(projectId: string, command: Command): Promise<void>
  deleteCommand(projectId: string, commandId: string): Promise<void>
  startCommand(projectId: string, commandId: string, size: Size): Promise<string>
  /** Which AI CLIs can be found on the PATH. */
  installedClis(): Promise<Record<CliKind, boolean>>
  saveCli(cli: Cli): Promise<void>
  deleteCli(id: CliKind): Promise<void>
  startCli(projectId: string, kind: CliKind, size: Size): Promise<string>
  stop(sessionId: string): Promise<void>
  restart(sessionId: string, size: Size): Promise<void>
  closeSession(sessionId: string): Promise<void>
  stopAll(): Promise<void>
  write(sessionId: string, data: string): void
  sendPrompt(sessionId: string, text: string): Promise<void>
  resize(sessionId: string, size: Size): void
  backlog(sessionId: string): Promise<{ data: string; end: number }>
  createPrompt(projectId: string | null): Promise<string>
  updatePrompt(id: string, changes: Pick<Prompt, 'title' | 'body'>): Promise<void>
  deletePrompt(id: string): Promise<void>
  openUrl(url: string): Promise<void>
  openFolder(projectId: string): Promise<void>
  onState(fn: (state: AppState) => void): () => void
  onData(fn: (sessionId: string, data: string, end: number) => void): () => void
  onMetrics(fn: (metrics: Metrics) => void): () => void
}
