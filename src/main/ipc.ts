import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { basename, join } from 'node:path'
import { BrowserWindow, dialog, ipcMain, nativeImage, shell } from 'electron'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { isBuiltin, listClis, programOf } from '../shared/clis'
import type { AppState, Cli, CliKind, Command, FolderInfo, ProjectDraft, Prompt, Size } from '../shared/types'
import { detectCommands, findIcon, mergeCommands } from './detect'
import type { LaunchSpec, Sessions } from './sessions'
import type { Store } from './store'

/** Whether cmd.exe would find the program. */
const onPath = (name: string): Promise<boolean> => {
  // where.exe only searches by name, so a full path is checked directly.
  if (/[\\/]/.test(name)) return Promise.resolve(existsSync(name))
  return new Promise((resolve) => execFile('where.exe', [name], { windowsHide: true }, (error) => resolve(!error)))
}

export function registerIpc(store: Store, sessions: Sessions, changed: () => void): void {
  const state = (): AppState => store.state(sessions.list())
  const commit = () => {
    store.save()
    changed()
  }

  ipcMain.handle('getState', state)

  ipcMain.handle('pickFolder', async (event): Promise<FolderInfo | null> => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, {
      title: 'Choose a project folder',
      properties: ['openDirectory']
    })
    const path = result.filePaths[0]
    if (!path) return null
    return { path, name: basename(path), commands: detectCommands(path), iconSrc: findIcon(path) }
  })

  ipcMain.handle('pickImage', async (event): Promise<string | null> => {
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender)!, {
      title: 'Choose an icon',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'ico', 'svg'] }]
    })
    const file = result.filePaths[0]
    if (!file) return null
    if (file.toLowerCase().endsWith('.svg')) {
      if (statSync(file).size > 400_000) throw new Error('That SVG is larger than 400 KB.')
      return `data:image/svg+xml;base64,${readFileSync(file).toString('base64')}`
    }
    const image = nativeImage.createFromPath(file)
    if (image.isEmpty()) throw new Error('That file could not be read as an image.')
    const { width, height } = image.getSize()
    const scale = Math.min(1, 128 / Math.max(width, height))
    return image.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'best' }).toDataURL()
  })

  ipcMain.handle('addProject', (_e, draft: ProjectDraft) => {
    const id = randomUUID()
    store.data.projects.push({ id, ...draft, commands: detectCommands(draft.path) })
    commit()
    return id
  })

  ipcMain.handle('updateProject', (_e, id: string, draft: ProjectDraft) => {
    const project = store.project(id)
    const moved = project.path !== draft.path
    Object.assign(project, { name: draft.name, path: draft.path, icon: draft.icon })
    if (moved) project.commands = mergeCommands(project.commands, detectCommands(draft.path))
    commit()
  })

  ipcMain.handle('removeProject', async (_e, id: string) => {
    await sessions.closeProject(id)
    store.data.projects = store.data.projects.filter((p) => p.id !== id)
    // Prompts are the user's writing: keep them in the shared library.
    for (const prompt of store.data.prompts) if (prompt.projectId === id) prompt.projectId = null
    commit()
  })

  ipcMain.handle('reorderProjects', (_e, ids: string[]) => {
    store.data.projects.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    commit()
  })

  ipcMain.handle('rescan', (_e, id: string) => {
    const project = store.project(id)
    project.commands = mergeCommands(project.commands, detectCommands(project.path))
    commit()
  })

  ipcMain.handle('saveCommand', (_e, projectId: string, command: Command) => {
    const project = store.project(projectId)
    const index = project.commands.findIndex((c) => c.id === command.id)
    if (index < 0) project.commands.push({ ...command, id: randomUUID(), source: 'custom' })
    else project.commands[index] = command
    commit()
  })

  ipcMain.handle('deleteCommand', async (_e, projectId: string, commandId: string) => {
    await sessions.close(`${projectId}:${commandId}`)
    const project = store.project(projectId)
    project.commands = project.commands.filter((c) => c.id !== commandId)
    commit()
  })

  const commandSpec = (projectId: string, commandId: string): LaunchSpec => {
    const project = store.project(projectId)
    const command = project.commands.find((c) => c.id === commandId)
    if (!command) throw new Error('That command no longer exists.')
    return {
      id: `${projectId}:${commandId}`,
      projectId,
      commandId,
      kind: 'command',
      title: command.cwd ? `${command.name} (${command.cwd})` : command.name,
      command: `/d /s /c "${command.command}"`,
      cwd: join(project.path, command.cwd),
      env: command.env
    }
  }

  const cliSpec = (projectId: string, id: CliKind): LaunchSpec => {
    const cli = listClis(store.data.clis).find((c) => c.id === id)
    if (!cli) throw new Error('That CLI no longer exists.')
    return {
      id: `${projectId}:${id}`,
      projectId,
      kind: 'cli',
      title: cli.name,
      // /k keeps the shell open after the CLI exits.
      command: `/d /s /k "${cli.command}"`,
      cwd: store.project(projectId).path,
      env: {}
    }
  }

  /** What a tab's button says now; undefined if the button has gone. */
  const currentSpec = (sessionId: string): LaunchSpec | undefined => {
    const session = sessions.list().find((s) => s.id === sessionId)
    if (!session) return
    try {
      return session.kind === 'command'
        ? commandSpec(session.projectId, session.commandId!)
        : cliSpec(session.projectId, sessionId.slice(session.projectId.length + 1))
    } catch {
      // A rescan can drop a command whose tab is still open.
      return
    }
  }

  ipcMain.handle('startCommand', (_e, projectId: string, commandId: string, size: Size) => sessions.start(commandSpec(projectId, commandId), size))

  ipcMain.handle('installedClis', async (): Promise<Record<CliKind, boolean>> => {
    const found = await Promise.all(listClis(store.data.clis).map(async (c) => [c.id, await onPath(programOf(c.command))]))
    return Object.fromEntries(found)
  })

  ipcMain.handle('saveCli', (_e, cli: Cli) => {
    let saved: Cli
    if (isBuiltin(cli.id)) {
      // Only the colour of a built-in can be changed.
      saved = { ...listClis([]).find((c) => c.id === cli.id)!, color: cli.color }
    } else {
      const name = cli.name.trim()
      const command = cli.command.trim()
      if (!name || !command) throw new Error('A CLI needs a name and a command.')
      const taken = listClis(store.data.clis).some((c) => c.id !== cli.id && c.name.toLowerCase() === name.toLowerCase())
      if (taken) throw new Error(`There is already a CLI called ${name}.`)
      saved = { id: cli.id || `cli-${randomUUID()}`, name, command, color: cli.color }
    }
    const index = store.data.clis.findIndex((c) => c.id === saved.id)
    if (index < 0) store.data.clis.push(saved)
    else store.data.clis[index] = saved
    commit()
  })

  ipcMain.handle('deleteCli', async (_e, id: CliKind) => {
    if (isBuiltin(id)) return
    await Promise.all(store.data.projects.map((p) => sessions.close(`${p.id}:${id}`)))
    store.data.clis = store.data.clis.filter((c) => c.id !== id)
    commit()
  })

  ipcMain.handle('startCli', (_e, projectId: string, id: CliKind, size: Size) => sessions.start(cliSpec(projectId, id), size))

  ipcMain.handle('stop', (_e, id: string) => sessions.stop(id))
  ipcMain.handle('restart', (_e, id: string, size: Size) => sessions.restart(id, size, currentSpec(id)))
  ipcMain.handle('closeSession', (_e, id: string) => sessions.close(id))
  ipcMain.handle('stopAll', () => sessions.stopAll())
  ipcMain.handle('sendPrompt', (_e, id: string, text: string) => sessions.paste(id, text))
  ipcMain.on('write', (_e, id: string, data: string) => sessions.write(id, data))
  ipcMain.on('resize', (_e, id: string, size: Size) => sessions.resize(id, size))
  ipcMain.handle('backlog', (_e, id: string) => sessions.backlog(id))

  ipcMain.handle('createPrompt', (_e, projectId: string | null) => {
    if (projectId) store.project(projectId)
    const id = randomUUID()
    store.data.prompts.push({ id, projectId, title: '', body: '', updatedAt: Date.now() })
    commit()
    return id
  })

  ipcMain.handle('updatePrompt', (_e, id: string, { title, body }: Pick<Prompt, 'title' | 'body'>) => {
    // A late autosave for a deleted prompt must not bring it back.
    const prompt = store.data.prompts.find((p) => p.id === id)
    if (!prompt) return
    Object.assign(prompt, { title, body, updatedAt: Date.now() })
    commit()
  })

  ipcMain.handle('deletePrompt', (_e, id: string) => {
    store.data.prompts = store.data.prompts.filter((p) => p.id !== id)
    commit()
  })

  ipcMain.handle('openUrl', async (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) await shell.openExternal(url)
  })
  ipcMain.handle('openFolder', async (_e, projectId: string) => {
    await shell.openPath(store.project(projectId).path)
  })
}
