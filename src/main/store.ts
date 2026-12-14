import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { listClis } from '../shared/clis'
import type { AppState, Cli, Project, Prompt, Session } from '../shared/types'

export interface Data {
  version: 1
  projects: Project[]
  prompts: Prompt[]
  /** The user's own CLIs, plus colours chosen for the built-in ones. */
  clis: Cli[]
  window?: { width: number; height: number; x?: number; y?: number; maximized?: boolean }
  trayHintShown?: boolean
}

export class Store {
  data: Data = { version: 1, projects: [], prompts: [], clis: [] }

  constructor(private file: string) {
    if (!existsSync(file)) return
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      if (!Array.isArray(parsed.projects)) throw new Error('no project list')
      // Files written before prompts existed have no list.
      this.data = { ...parsed, prompts: parsed.prompts ?? [], clis: parsed.clis ?? [] }
    } catch (error) {
      // Keep the unreadable file so nothing the user typed is lost.
      const backup = `${file}.${Date.now()}.bak`
      copyFileSync(file, backup)
      console.error(`Could not read ${file}, saved a copy to ${backup}:`, error)
    }
  }

  state(sessions: Session[]): AppState {
    const { projects, prompts, clis } = this.data
    return { projects, sessions, prompts, clis: listClis(clis) }
  }

  save(): void {
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, null, 2))
    renameSync(`${this.file}.tmp`, this.file)
  }

  project(id: string): Project {
    const project = this.data.projects.find((p) => p.id === id)
    if (!project) throw new Error('That project no longer exists.')
    return project
  }
}
