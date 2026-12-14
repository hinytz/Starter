import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import os from 'node:os'
import * as pty from 'node-pty'
import type { Metrics, Session, Size, Usage } from '../shared/types'
import { ProcessSampler, systemUsage } from './metrics'
import { addUsage, processTree, usageOf, type Proc } from './tree'

const SCROLLBACK = 300_000
const FLUSH_MS = 16
const GRACE_MS = 1500
const URL_PATTERN = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]|(?:\d{1,3}\.){3}\d{1,3}):\d{2,5}[^\s"'<>)\]]*/i
// eslint-disable-next-line no-control-regex
const ANSI = /\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\)|\[[0-?]*[ -/]*[@-~]|[@-_])/g

export interface LaunchSpec {
  id: string
  projectId: string
  kind: Session['kind']
  commandId?: string
  title: string
  /** Passed to cmd.exe as-is. */
  command: string
  cwd: string
  env: Record<string, string>
}

interface Live {
  info: Session
  spec: LaunchSpec
  proc: pty.IPty | null
  exited: Promise<void>
  stopping: Promise<void> | null
  buffer: string
  /** Characters ever written, so the window can tell new output from backlog. */
  end: number
  pending: string
  timer: NodeJS.Timeout | null
  /** The program on screen asked for pasted text to be marked as a paste. */
  pasteMode: boolean
  /** Every process seen under this session, to catch ones that outlive their parent. */
  seen: Map<string, Proc>
}

export interface SessionEvents {
  onChange(): void
  onData(sessionId: string, data: string, end: number): void
}

export class Sessions {
  private live = new Map<string, Live>()
  private sampler = new ProcessSampler()
  private previous = new Map<number, Proc>()
  private previousAt = 0

  constructor(private events: SessionEvents) {}

  list(): Session[] {
    return [...this.live.values()].map((s) => s.info)
  }

  start(spec: LaunchSpec, size: Size): string {
    const existing = this.live.get(spec.id)
    if (existing?.proc) return spec.id

    const session: Live = existing ?? {
      info: null as never,
      spec,
      proc: null,
      exited: Promise.resolve(),
      stopping: null,
      buffer: '',
      end: 0,
      pending: '',
      timer: null,
      pasteMode: false,
      seen: new Map()
    }
    session.spec = spec
    session.seen = new Map()
    session.pasteMode = false
    session.info = {
      id: spec.id,
      projectId: spec.projectId,
      kind: spec.kind,
      commandId: spec.commandId,
      title: spec.title,
      status: 'running',
      startedAt: Date.now()
    }
    this.live.set(spec.id, session)

    if (existing) {
      // Full terminal reset, so a restart starts on a clean screen.
      session.buffer = ''
      this.push(session, '\x1bc')
    }

    try {
      if (!existsSync(spec.cwd)) throw new Error(`Folder not found: ${spec.cwd}`)
      const proc = pty.spawn(process.env.ComSpec ?? 'cmd.exe', spec.command, {
        name: 'xterm-256color',
        cwd: spec.cwd,
        cols: size.cols,
        rows: size.rows,
        env: { ...cleanEnv(), FORCE_COLOR: '1', ...spec.env }
      })
      session.proc = proc
      session.exited = new Promise((resolve) => {
        proc.onExit(({ exitCode }) => {
          if (session.proc === proc) this.finish(session, exitCode)
          resolve()
        })
      })
      proc.onData((data) => this.push(session, data))
    } catch (error) {
      this.push(session, `\r\nCould not start: ${(error as Error).message}\r\n`)
      session.info.status = 'crashed'
    }
    this.events.onChange()
    return spec.id
  }

  stop(id: string): Promise<void> {
    const session = this.live.get(id)
    if (!session?.proc) return Promise.resolve()
    session.stopping ??= this.kill(session).finally(() => (session.stopping = null))
    return session.stopping
  }

  async restart(id: string, size: Size, spec?: LaunchSpec): Promise<void> {
    const session = this.live.get(id)
    if (!session) return
    await this.stop(id)
    this.start(spec ?? session.spec, size)
  }

  async close(id: string): Promise<void> {
    await this.stop(id)
    const session = this.live.get(id)
    if (!session) return
    if (session.timer) clearTimeout(session.timer)
    this.live.delete(id)
    this.events.onChange()
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.live.keys()].map((id) => this.stop(id)))
  }

  async closeProject(projectId: string): Promise<void> {
    const ids = this.list().filter((s) => s.projectId === projectId).map((s) => s.id)
    await Promise.all(ids.map((id) => this.close(id)))
  }

  write(id: string, data: string): void {
    this.live.get(id)?.proc?.write(data)
  }

  /** Types text into an AI CLI's input box, leaving the user to press Enter. */
  async paste(id: string, text: string): Promise<void> {
    const session = this.live.get(id)
    if (!session?.proc || session.info.kind === 'command') throw new Error('Open an AI terminal tab first.')
    const proc = session.proc
    this.flush(session)
    // Once the CLI exits the tab is a plain shell, which would run every line as
    // a command. Require both a program under the shell and its paste mode.
    const running = processTree(await this.sampler.snapshot(), proc.pid).length > 1
    if (session.proc !== proc || !running || !session.pasteMode) {
      throw new Error(`${session.info.title} is not ready for a prompt. Check its tab, then send again.`)
    }
    proc.write(bracketedPaste(text))
  }

  resize(id: string, { cols, rows }: Size): void {
    if (cols < 2 || rows < 1) return
    try {
      this.live.get(id)?.proc?.resize(Math.floor(cols), Math.floor(rows))
    } catch {
      // The process exited between the check and the call.
    }
  }

  backlog(id: string): { data: string; end: number } {
    const session = this.live.get(id)
    if (!session) return { data: '', end: 0 }
    this.flush(session)
    return { data: session.buffer, end: session.end }
  }

  async metrics(): Promise<Metrics> {
    const result: Metrics = { system: systemUsage(), projects: {}, sessions: {} }
    const running = [...this.live.values()].filter((s) => s.proc)
    if (!running.length) return result

    const procs = await this.sampler.snapshot()
    const now = Date.now()
    const elapsed = this.previousAt ? now - this.previousAt : 0
    const cores = os.cpus().length
    for (const session of running) {
      if (!session.proc) continue
      const tree = this.remember(session, procs)
      const usage: Usage = usageOf(tree, this.previous, elapsed, cores)
      result.sessions[session.info.id] = usage
      result.projects[session.info.projectId] = addUsage(result.projects[session.info.projectId], usage)
    }
    this.previous = new Map(procs.map((p) => [p.pid, p]))
    this.previousAt = now
    return result
  }

  dispose(): void {
    this.sampler.dispose()
  }

  private remember(session: Live, procs: Proc[]): Proc[] {
    const tree = session.proc ? processTree(procs, session.proc.pid) : []
    for (const p of tree) session.seen.set(`${p.pid}:${p.created}`, p)
    return tree
  }

  private async kill(session: Live): Promise<void> {
    const proc = session.proc!
    session.info.status = 'stopping'
    this.events.onChange()

    this.remember(session, await this.sampler.snapshot())
    if (session.proc === proc) {
      proc.write('\x03')
      await Promise.race([session.exited, delay(GRACE_MS)])
    }
    if (session.proc === proc) {
      await taskkill(proc.pid, true)
      await Promise.race([session.exited, delay(GRACE_MS)])
    }
    if (session.proc === proc) {
      try {
        proc.kill()
      } catch {
        // Already gone.
      }
      this.finish(session, 1)
    }
    await this.sweep(session)
  }

  /** Kills processes that were part of the session and are still alive. */
  private async sweep(session: Live): Promise<void> {
    if (!session.seen.size) return
    const seen = session.seen
    session.seen = new Map()
    const alive = (await this.sampler.snapshot()).filter((p) => seen.has(`${p.pid}:${p.created}`))
    await Promise.all(alive.map((p) => taskkill(p.pid, true)))
  }

  private finish(session: Live, exitCode: number): void {
    const stopped = session.info.status === 'stopping' || exitCode === 0
    session.proc = null
    session.info = { ...session.info, status: stopped ? 'stopped' : 'crashed', exitCode, url: undefined }
    const how = stopped ? 'Stopped' : `Exited with code ${exitCode}`
    this.push(session, `\r\n\x1b[0m\x1b[?25h\x1b[90m${how}\x1b[0m\r\n`)
    // A server that died on its own can leave workers holding its port.
    if (!session.stopping) void this.sweep(session)
    this.events.onChange()
  }

  private push(session: Live, data: string): void {
    session.pending += data
    session.timer ??= setTimeout(() => this.flush(session), FLUSH_MS)
  }

  private flush(session: Live): void {
    if (session.timer) clearTimeout(session.timer)
    session.timer = null
    const data = session.pending
    if (!data) return
    session.pending = ''
    session.end += data.length
    session.buffer = (session.buffer + data).slice(-SCROLLBACK)
    // Look a little before the new output too, in case a sequence was split.
    const recent = session.buffer.slice(-(data.length + 8))
    const on = recent.lastIndexOf('\x1b[?2004h')
    const off = recent.lastIndexOf('\x1b[?2004l')
    if (on >= 0 || off >= 0) session.pasteMode = on > off
    this.events.onData(session.info.id, data, session.end)

    if (session.info.kind === 'command' && session.proc && !session.info.url) {
      const match = URL_PATTERN.exec(session.buffer.slice(-4000).replace(ANSI, ''))
      if (match) {
        const url = match[0].replace('0.0.0.0', 'localhost').replace('[::]', 'localhost').replace(/[.,]+$/, '')
        session.info = { ...session.info, url }
        this.events.onChange()
      }
    }
  }
}

/** Control characters are dropped so the text cannot end the paste early and act as keys. */
export function bracketedPaste(text: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '')
  return `\x1b[200~${clean.replace(/\n/g, '\r')}\x1b[201~`
}

function cleanEnv(): Record<string, string> {
  const env = { ...process.env } as Record<string, string>
  // Set by our own tooling; they would change how the user's projects behave.
  for (const key of Object.keys(env)) {
    if (/^npm_/i.test(key)) delete env[key]
  }
  for (const key of ['ELECTRON_RUN_AS_NODE', 'ELECTRON_RENDERER_URL', 'NODE_ENV', 'NODE_ENV_ELECTRON_VITE']) delete env[key]
  return env
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function taskkill(pid: number, tree: boolean): Promise<void> {
  return new Promise((resolve) => {
    execFile('taskkill', ['/PID', String(pid), '/F', ...(tree ? ['/T'] : [])], { windowsHide: true }, () => resolve())
  })
}
