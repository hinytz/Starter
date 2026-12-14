import type { Cli } from './types'

export const BUILTIN_CLIS: Cli[] = [
  { id: 'claude', name: 'Claude', command: 'claude' },
  { id: 'grok', name: 'Grok', command: 'grok' }
]

export const isBuiltin = (id: string): boolean => BUILTIN_CLIS.some((c) => c.id === id)

/** The built-in CLIs with their saved colours, then the user's own. */
export function listClis(saved: Cli[]): Cli[] {
  const builtin = BUILTIN_CLIS.map((c) => ({ ...c, color: saved.find((s) => s.id === c.id)?.color }))
  return [...builtin, ...saved.filter((c) => !isBuiltin(c.id))]
}

/** The program a command line runs: its first word, or the first quoted part. */
export function programOf(command: string): string {
  const match = /^\s*(?:"([^"]+)"|(\S+))/.exec(command)
  return match?.[1] ?? match?.[2] ?? ''
}
