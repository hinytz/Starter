import { describe, expect, it } from 'vitest'
import { listClis, programOf } from '../src/shared/clis'

describe('CLIs', () => {
  it('lists the built-ins first, keeping their saved colour', () => {
    const list = listClis([
      { id: 'cli-1', name: 'Aider', command: 'aider' },
      { id: 'claude', name: 'ignored', command: 'ignored', color: '#112233' }
    ])
    expect(list.map((c) => c.id)).toEqual(['claude', 'grok', 'cli-1'])
    expect(list[0]).toMatchObject({ name: 'Claude', command: 'claude', color: '#112233' })
  })

  it('finds the program in a command line', () => {
    expect(programOf('aider --model x')).toBe('aider')
    expect(programOf('"C:\\Program Files\\x\\ai.exe" --fast')).toBe('C:\\Program Files\\x\\ai.exe')
    expect(programOf('  ')).toBe('')
  })
})
