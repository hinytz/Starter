import { join } from 'node:path'
import { app, BrowserWindow, Menu, nativeImage, screen, shell, Tray } from 'electron'
import type { Metrics } from '../shared/types'
import { registerIpc } from './ipc'
import { Sessions } from './sessions'
import { Store } from './store'

const METRICS_MS = 2000

// Lets tests run against a throwaway profile.
if (process.env.STARTER_USER_DATA) app.setPath('userData', process.env.STARTER_USER_DATA)

let window: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false

if (!app.requestSingleInstanceLock()) app.quit()
else void main()

async function main(): Promise<void> {
  app.on('second-instance', show)
  await app.whenReady()
  app.setAppUserModelId('dev.starter.app')
  Menu.setApplicationMenu(null)

  const store = new Store(join(app.getPath('userData'), 'starter.json'))
  const sessions = new Sessions({
    onChange: () => changed(),
    onData: (id, data, end) => send('data', id, data, end)
  })
  const changed = () => {
    send('state', store.state(sessions.list()))
    updateTray(store, sessions)
  }
  registerIpc(store, sessions, changed)

  createWindow(store)
  createTray(store, sessions)

  let sampling = false
  setInterval(async () => {
    // Also runs while hidden: each sample records the child processes to clean up later.
    if (sampling) return
    sampling = true
    try {
      send('metrics', (await sessions.metrics()) satisfies Metrics)
    } finally {
      sampling = false
    }
  }, METRICS_MS)

  app.on('window-all-closed', () => {})
  app.on('before-quit', (event) => {
    if (quitting) return
    event.preventDefault()
    quitting = true
    void sessions.stopAll().finally(() => {
      sessions.dispose()
      app.quit()
    })
  })
}

function send(channel: string, ...args: unknown[]): void {
  if (window && !window.isDestroyed()) window.webContents.send(channel, ...args)
}

function show(): void {
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

function iconPath(): string {
  return app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(app.getAppPath(), 'build/icon.png')
}

function createWindow(store: Store): void {
  const saved = store.data.window
  const onScreen =
    saved?.x !== undefined &&
    screen.getAllDisplays().some(({ workArea: a }) => saved.x! < a.x + a.width && saved.x! + saved.width > a.x && saved.y! >= a.y - 20 && saved.y! < a.y + a.height)

  window = new BrowserWindow({
    width: saved?.width ?? 1320,
    height: saved?.height ?? 820,
    ...(onScreen ? { x: saved.x, y: saved.y } : {}),
    minWidth: 900,
    minHeight: 560,
    show: false,
    title: 'Starter',
    icon: iconPath(),
    backgroundColor: '#17181d',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#17181d', symbolColor: '#c9ccd6', height: 32 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  if (saved?.maximized) window.maximize()
  window.once('ready-to-show', () => window?.show())

  // The page is local and never navigates; anything else opens in the real browser.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event) => event.preventDefault())

  window.on('close', (event) => {
    store.data.window = { ...window!.getNormalBounds(), maximized: window!.isMaximized() }
    const first = !store.data.trayHintShown
    if (!quitting) store.data.trayHintShown = true
    store.save()
    if (quitting) return
    event.preventDefault()
    window!.hide()
    if (first) {
      tray?.displayBalloon({ title: 'Starter is still running', content: 'Your servers keep going. Quit from this tray icon to stop them.' })
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
}

function createTray(store: Store, sessions: Sessions): void {
  tray = new Tray(nativeImage.createFromPath(iconPath()).resize({ width: 16, height: 16, quality: 'best' }))
  tray.setToolTip('Starter')
  tray.on('click', show)
  updateTray(store, sessions)
}

let lastMenu = ''
function updateTray(store: Store, sessions: Sessions): void {
  if (!tray) return
  const running = sessions.list().filter((s) => s.status === 'running')
  const items = running.map((s) => ({ id: s.id, label: `${store.data.projects.find((p) => p.id === s.projectId)?.name}: ${s.title}` }))
  const key = JSON.stringify(items)
  if (key === lastMenu) return
  lastMenu = key
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Starter', click: show },
      { type: 'separator' },
      ...(items.length
        ? items.map((item) => ({ label: item.label, submenu: [{ label: 'Kill', click: () => void sessions.stop(item.id) }] }))
        : [{ label: 'Nothing running', enabled: false }]),
      { label: 'Kill all', enabled: items.length > 0, click: () => void sessions.stopAll() },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() }
    ])
  )
}
