import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { Terminal } from '@xterm/xterm'
import type { Size } from '../../shared/types'
import { api } from './api'

interface Entry {
  term: Terminal
  fit: FitAddon
  search: SearchAddon
  host: HTMLDivElement
  /** Output that arrived while the backlog was still loading. */
  queue: { data: string; end: number }[] | null
}

const entries = new Map<string, Entry>()
let size: Size = { cols: 100, rows: 30 }

/** The size of the last visible terminal, used to start the next process. */
export const terminalSize = (): Size => size

api.onData((id, data, end) => {
  const entry = entries.get(id)
  if (!entry) return
  if (entry.queue) entry.queue.push({ data, end })
  else entry.term.write(data)
})

function create(id: string): Entry {
  const term = new Terminal({
    fontFamily: '"Cascadia Mono", "Cascadia Code", Consolas, monospace',
    fontSize: 13,
    lineHeight: 1.2,
    scrollback: 5000,
    cursorBlink: true,
    theme: {
      background: '#1b1c22',
      foreground: '#d7dae3',
      cursor: '#d7dae3',
      selectionBackground: '#4a5099'
    }
  })
  const fit = new FitAddon()
  const search = new SearchAddon()
  term.loadAddon(fit)
  term.loadAddon(search)

  // Ctrl+C copies when text is selected, otherwise it reaches the process. Ctrl+V pastes.
  term.attachCustomKeyEventHandler((event) => {
    if (event.type !== 'keydown' || !event.ctrlKey || event.altKey) return true
    if (event.code === 'KeyC' && term.hasSelection()) {
      void navigator.clipboard.writeText(term.getSelection())
      term.clearSelection()
      event.preventDefault()
      return false
    }
    return event.code !== 'KeyV'
  })
  term.onData((data) => api.write(id, data))
  term.onResize((next) => api.resize(id, next))

  const host = document.createElement('div')
  host.className = 'terminal-host'
  const entry: Entry = { term, fit, search, host, queue: [] }
  entries.set(id, entry)

  void api.backlog(id).then(({ data, end }) => {
    term.write(data)
    for (const chunk of entry.queue ?? []) {
      if (chunk.end > end) term.write(chunk.data)
    }
    entry.queue = null
  })
  return entry
}

export function attachTerminal(id: string, container: HTMLElement): () => void {
  const entry = entries.get(id) ?? create(id)
  container.appendChild(entry.host)
  if (!entry.term.element) entry.term.open(entry.host)

  const refit = () => {
    if (!container.clientWidth || !container.clientHeight) return
    entry.fit.fit()
    size = { cols: entry.term.cols, rows: entry.term.rows }
    api.resize(id, size)
  }
  const observer = new ResizeObserver(refit)
  observer.observe(container)
  refit()
  entry.term.focus()

  return () => {
    observer.disconnect()
    entry.host.remove()
  }
}

export function findInTerminal(id: string, text: string, backwards = false): void {
  const search = entries.get(id)?.search
  if (backwards) search?.findPrevious(text)
  else search?.findNext(text)
}

export function clearTerminal(id: string): void {
  entries.get(id)?.term.clear()
}

export function copyTerminal(id: string): void {
  const term = entries.get(id)?.term
  if (!term) return
  if (!term.hasSelection()) term.selectAll()
  void navigator.clipboard.writeText(term.getSelection())
  term.clearSelection()
}

export function disposeMissing(ids: Set<string>): void {
  for (const [id, entry] of entries) {
    if (ids.has(id)) continue
    entry.term.dispose()
    entry.host.remove()
    entries.delete(id)
  }
}
