/** A line that holds only an XML-style tag, the way prompts mark sections. */
const TAG_LINE = /^<\/?[A-Za-z][\w.:-]*(\s[^<>]*)?>\s*$/
const FENCE = /^\s*(```|~~~)/
const TABLE_RULE = /^\|(\s*:?-+:?\s*\|)+$/

// Left is how tables align anyway, and the editor marks every new column with it.
const plainColumns = (line: string) => (TABLE_RULE.test(line) ? line.replace(/:(-+)(?=\s*\|)/g, '-$1') : line)

function mapOutsideFences(markdown: string, each: (line: string, index: number, lines: string[]) => string[]): string {
  const lines = markdown.split(/\r?\n/)
  const out: string[] = []
  let fenced = false
  lines.forEach((line, index) => {
    if (FENCE.test(line)) fenced = !fenced
    out.push(...(fenced ? [line] : each(line, index, lines)))
  })
  return out.join('\n')
}

/** Gives every tag line its own block, so markdown does not fold it into a list or quote. */
export function loosen(markdown: string): string {
  return mapOutsideFences(markdown, (line, i, lines) => {
    if (!TAG_LINE.test(line)) return [line]
    return [...(i > 0 && lines[i - 1].trim() ? [''] : []), line, ...(lines[i + 1]?.trim() ? [''] : [])]
  })
}

/** Tidies what the editor writes: tags sit directly against the content they wrap. */
export function hug(markdown: string): string {
  const opening = (line = '') => TAG_LINE.test(line) && !line.startsWith('</')
  const closing = (line = '') => TAG_LINE.test(line) && line.startsWith('</')
  return mapOutsideFences(markdown, (line, i, lines) => {
    if (line.trim()) return [plainColumns(line)]
    let before = i - 1
    while (before >= 0 && !lines[before].trim()) before--
    let after = i + 1
    while (after < lines.length && !lines[after].trim()) after++
    return opening(lines[before]) || closing(lines[after]) ? [] : [line]
  }).replace(/\n+$/, '')
}

export interface Edit {
  from: number
  to: number
  insert: string
  /** What to select afterwards. */
  select: [number, number]
}

export function wrap(text: string, start: number, end: number, before: string, after = before): Edit {
  const inner = text.slice(start, end)
  return {
    from: start,
    to: end,
    insert: before + inner + after,
    select: [start + before.length, start + before.length + inner.length]
  }
}

/** Puts a marker in front of each selected line, or takes it off if all have it. */
export function prefixLines(text: string, start: number, end: number, marker: (index: number) => string, existing: RegExp): Edit {
  const from = text.lastIndexOf('\n', start - 1) + 1
  const newline = text.indexOf('\n', end > start && text[end - 1] === '\n' ? end - 1 : end)
  const to = newline < 0 ? text.length : newline
  const lines = text.slice(from, to).split('\n')
  const remove = lines.every((line, i) => line.startsWith(marker(i)))
  const insert = lines.map((line, i) => (remove ? line.slice(marker(i).length) : marker(i) + line.replace(existing, ''))).join('\n')
  return { from, to, insert, select: [from + insert.length, from + insert.length] }
}

/** Puts opening and closing tag lines around the selection. */
export function wrapTag(text: string, start: number, end: number, name: string): Edit {
  const lead = start > 0 && text[start - 1] !== '\n' ? '\n' : ''
  const tail = end < text.length && text[end] !== '\n' ? '\n' : ''
  const open = `${lead}<${name}>\n`
  const inner = text.slice(start, end).replace(/\n+$/, '')
  return {
    from: start,
    to: end,
    insert: `${open}${inner}\n</${name}>${tail}`,
    select: [start + open.length, start + open.length + inner.length]
  }
}

export const tagName = (input: string): string => input.trim().replace(/^<\/?|>$/g, '').replace(/\s+/g, '_').replace(/[^\w.:-]/g, '')
