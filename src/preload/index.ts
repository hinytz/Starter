import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api } from '../shared/types'

function listen<A extends unknown[]>(channel: string, fn: (...args: A) => void): () => void {
  const handler = (_: IpcRendererEvent, ...args: unknown[]) => fn(...(args as A))
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const invoke =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args)

const api: Api = {
  getState: invoke('getState'),
  pickFolder: invoke('pickFolder'),
  pickImage: invoke('pickImage'),
  addProject: invoke('addProject'),
  updateProject: invoke('updateProject'),
  removeProject: invoke('removeProject'),
  reorderProjects: invoke('reorderProjects'),
  rescan: invoke('rescan'),
  saveCommand: invoke('saveCommand'),
  deleteCommand: invoke('deleteCommand'),
  startCommand: invoke('startCommand'),
  installedClis: invoke('installedClis'),
  saveCli: invoke('saveCli'),
  deleteCli: invoke('deleteCli'),
  startCli: invoke('startCli'),
  stop: invoke('stop'),
  restart: invoke('restart'),
  closeSession: invoke('closeSession'),
  stopAll: invoke('stopAll'),
  write: (id, data) => ipcRenderer.send('write', id, data),
  sendPrompt: invoke('sendPrompt'),
  resize: (id, size) => ipcRenderer.send('resize', id, size),
  backlog: invoke('backlog'),
  createPrompt: invoke('createPrompt'),
  updatePrompt: invoke('updatePrompt'),
  deletePrompt: invoke('deletePrompt'),
  openUrl: invoke('openUrl'),
  openFolder: invoke('openFolder'),
  onState: (fn) => listen('state', fn),
  onData: (fn) => listen('data', fn),
  onMetrics: (fn) => listen('metrics', fn)
}

contextBridge.exposeInMainWorld('starter', api)
