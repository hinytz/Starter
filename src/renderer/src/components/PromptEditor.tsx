import { editorViewCtx, type Editor } from '@milkdown/kit/core'
import { redoCommand, undoCommand } from '@milkdown/kit/plugin/history'
import {
  createCodeBlockCommand,
  insertHrCommand,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleLinkCommand,
  toggleStrongCommand,
  turnIntoTextCommand,
  wrapInBlockquoteCommand,
  wrapInBulletListCommand,
  wrapInHeadingCommand,
  wrapInOrderedListCommand
} from '@milkdown/kit/preset/commonmark'
import { insertTableCommand, toggleStrikethroughCommand, toggleTaskListCommand } from '@milkdown/kit/preset/gfm'
import { callCommand } from '@milkdown/kit/utils'
import '@milkdown/kit/prose/tables/style/tables.css'
import '@milkdown/kit/prose/view/style/prosemirror.css'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react'
import type { Prompt } from '../../../shared/types'
import { api } from '../api'
import { createPromptEditor, wrapInTag } from '../prompts/editor'
import { prefixLines, tagName, wrap, wrapTag, type Edit } from '../prompts/markdown'
import { attempt, openDialog, openMenu, sendMenu, useStore } from '../store'
import { Icon, type IconName } from './Icon'

type Mode = 'visual' | 'markdown'
type Action =
  | 'bold' | 'italic' | 'strike' | 'code' | 'h1' | 'h2' | 'h3' | 'text' | 'bullets' | 'numbers' | 'tasks'
  | 'quote' | 'codeblock' | 'table' | 'divider' | 'undo' | 'redo'

interface Tool {
  action: Action
  label: string
  icon?: IconName
  face?: ReactNode
}

const GROUPS: Tool[][] = [
  [
    { action: 'undo', label: 'Undo (Ctrl+Z)', icon: 'undo' },
    { action: 'redo', label: 'Redo (Ctrl+Y)', icon: 'redo' }
  ],
  [
    { action: 'bold', label: 'Bold (Ctrl+B)', face: <b>B</b> },
    { action: 'italic', label: 'Italic (Ctrl+I)', face: <i>I</i> },
    { action: 'strike', label: 'Strikethrough', face: <s>S</s> },
    { action: 'code', label: 'Inline code', face: <code>`a`</code> }
  ],
  [
    { action: 'h1', label: 'Heading 1', face: 'H1' },
    { action: 'h2', label: 'Heading 2', face: 'H2' },
    { action: 'h3', label: 'Heading 3', face: 'H3' },
    { action: 'text', label: 'Plain paragraph', face: '¶' }
  ],
  [
    { action: 'bullets', label: 'Bulleted list', icon: 'bullets' },
    { action: 'numbers', label: 'Numbered list', icon: 'numbers' },
    { action: 'tasks', label: 'Task list', icon: 'tasks' },
    { action: 'quote', label: 'Quote', icon: 'quote' },
    { action: 'codeblock', label: 'Code block', icon: 'codeblock' },
    { action: 'table', label: 'Table', icon: 'table' },
    { action: 'divider', label: 'Divider', icon: 'divider' }
  ]
]

function runVisual(editor: Editor, action: Action): void {
  const commands: Record<Action, ReturnType<typeof callCommand>> = {
    bold: callCommand(toggleStrongCommand.key),
    italic: callCommand(toggleEmphasisCommand.key),
    strike: callCommand(toggleStrikethroughCommand.key),
    code: callCommand(toggleInlineCodeCommand.key),
    h1: callCommand(wrapInHeadingCommand.key, 1),
    h2: callCommand(wrapInHeadingCommand.key, 2),
    h3: callCommand(wrapInHeadingCommand.key, 3),
    text: callCommand(turnIntoTextCommand.key),
    bullets: callCommand(wrapInBulletListCommand.key),
    numbers: callCommand(wrapInOrderedListCommand.key),
    tasks: callCommand(toggleTaskListCommand.key),
    quote: callCommand(wrapInBlockquoteCommand.key),
    codeblock: callCommand(createCodeBlockCommand.key),
    table: callCommand(insertTableCommand.key, { row: 3, col: 2 }),
    divider: callCommand(insertHrCommand.key),
    undo: callCommand(undoCommand.key),
    redo: callCommand(redoCommand.key)
  }
  editor.action(commands[action])
  editor.action((ctx) => ctx.get(editorViewCtx).focus())
}

/** Edits through the browser, so Ctrl+Z undoes toolbar changes too. */
function applyEdit(area: HTMLTextAreaElement, edit: Edit): void {
  area.focus()
  area.setSelectionRange(edit.from, edit.to)
  document.execCommand('insertText', false, edit.insert)
  area.setSelectionRange(...edit.select)
}

function runMarkdown(area: HTMLTextAreaElement, action: Action): void {
  area.focus()
  if (action === 'undo' || action === 'redo') {
    document.execCommand(action)
    return
  }
  const { value, selectionStart: start, selectionEnd: end } = area
  const block = (text: string) => wrap(value, start, end, `${start && value[start - 1] !== '\n' ? '\n' : ''}${text}`, '')
  const lines = (marker: (i: number) => string) => prefixLines(value, start, end, marker, /^(#{1,6} |> |- \[[ x]\] |[-*] |\d+\. )/)
  const edits: Record<Exclude<Action, 'undo' | 'redo'>, () => Edit> = {
    bold: () => wrap(value, start, end, '**'),
    italic: () => wrap(value, start, end, '*'),
    strike: () => wrap(value, start, end, '~~'),
    code: () => wrap(value, start, end, '`'),
    h1: () => lines(() => '# '),
    h2: () => lines(() => '## '),
    h3: () => lines(() => '### '),
    text: () => lines(() => ''),
    bullets: () => lines(() => '- '),
    numbers: () => lines((i) => `${i + 1}. `),
    tasks: () => lines(() => '- [ ] '),
    quote: () => lines(() => '> '),
    codeblock: () => wrap(value, start, end, `${start && value[start - 1] !== '\n' ? '\n' : ''}\`\`\`\n`, '\n```'),
    table: () => block('| Column | Column |\n| --- | --- |\n|  |  |\n'),
    divider: () => block('\n---\n\n')
  }
  applyEdit(area, edits[action]())
}

function VisualEditor({ initial, onChange, editor }: { initial: string; onChange(body: string): void; editor: RefObject<Editor | null> }) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = root.current!.appendChild(document.createElement('div'))
    let created: Editor | null = null
    let gone = false
    attempt(
      createPromptEditor(host, initial, onChange).then((next) => {
        if (gone) return next.destroy().then(() => {})
        created = next
        editor.current = next
        return
      })
    )
    return () => {
      gone = true
      editor.current = null
      void created?.destroy()
      host.remove()
    }
    // The editor owns the text once created; a new prompt remounts it.
  }, [])
  return <div className="visual" ref={root} />
}

export function PromptEditor({ prompt }: { prompt: Prompt }) {
  const [title, setTitle] = useState(prompt.title)
  const [body, setBody] = useState(prompt.body)
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem('promptMode') === 'markdown' ? 'markdown' : 'visual'))
  const [ask, setAsk] = useState<'link' | 'tag' | null>(null)
  const [answer, setAnswer] = useState('')
  const [copied, setCopied] = useState(false)
  const editor = useRef<Editor | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)

  const latest = useRef({ title: prompt.title, body: prompt.body })
  const timer = useRef<number | undefined>(undefined)
  const dirty = useRef(false)

  const flush = () => {
    window.clearTimeout(timer.current)
    if (!dirty.current) return
    dirty.current = false
    attempt(api.updatePrompt(prompt.id, latest.current))
  }
  const change = (next: Partial<{ title: string; body: string }>) => {
    latest.current = { ...latest.current, ...next }
    if (next.title !== undefined) setTitle(next.title)
    if (next.body !== undefined) setBody(next.body)
    dirty.current = true
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 400)
  }

  useEffect(() => {
    window.addEventListener('blur', flush)
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('blur', flush)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])

  const switchMode = (next: Mode) => {
    localStorage.setItem('promptMode', next)
    setAsk(null)
    setMode(next)
  }

  const run = (action: Action) => {
    if (mode === 'markdown') runMarkdown(area.current!, action)
    else if (editor.current) runVisual(editor.current, action)
  }

  const submitAsk = (event: FormEvent) => {
    event.preventDefault()
    const value = ask === 'tag' ? tagName(answer) : answer.trim()
    if (!value) return
    if (mode === 'markdown') {
      const { value: text, selectionStart: start, selectionEnd: end } = area.current!
      applyEdit(area.current!, ask === 'tag' ? wrapTag(text, start, end, value) : wrap(text, start, end, '[', `](${value})`))
    } else if (editor.current) {
      if (ask === 'tag') wrapInTag(editor.current, value)
      else {
        editor.current.action(callCommand(toggleLinkCommand.key, { href: value }))
        editor.current.action((ctx) => ctx.get(editorViewCtx).focus())
      }
    }
    setAsk(null)
    setAnswer('')
  }

  const copy = () => {
    void navigator.clipboard.writeText(latest.current.body).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    })
  }

  const chooseTarget = (event: MouseEvent) => {
    const items = sendMenu(prompt.projectId, latest.current.body)
    if (items.length) openMenu(event, items)
    else useStore.setState({ notice: 'Open an AI terminal in a project, then send this prompt to it.' })
  }

  const shortcuts = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!event.ctrlKey || event.altKey || (event.key !== 'b' && event.key !== 'i')) return
    event.preventDefault()
    runMarkdown(area.current!, event.key === 'b' ? 'bold' : 'italic')
  }

  const askButton = (kind: 'link' | 'tag', label: string, face: ReactNode) => (
    <button
      type="button"
      className={`tool ${ask === kind ? 'on' : ''}`}
      title={label}
      aria-label={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        setAsk(ask === kind ? null : kind)
        setAnswer('')
      }}
    >
      {face}
    </button>
  )

  return (
    <div className="prompt">
      <div className="prompt-head">
        <input className="prompt-title" aria-label="Prompt title" placeholder="Untitled prompt" value={title} autoFocus={!prompt.title && !prompt.body} onChange={(e) => change({ title: e.target.value })} />
        <div className="segmented" role="group" aria-label="Editing mode">
          {(['visual', 'markdown'] as const).map((m) => (
            <button key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => switchMode(m)}>
              {m === 'visual' ? 'Visual' : 'Markdown'}
            </button>
          ))}
        </div>
        <button
          className="icon-button"
          title="Delete prompt"
          aria-label="Delete prompt"
          onClick={() =>
            openDialog({
              type: 'confirm',
              title: `Delete ${title || 'this prompt'}?`,
              body: 'This cannot be undone.',
              action: 'Delete prompt',
              run: () => attempt(api.deletePrompt(prompt.id))
            })
          }
        >
          <Icon name="clear" />
        </button>
        <button className="button" onClick={copy} disabled={!body}>
          <Icon name="copy" /> {copied ? 'Copied' : 'Copy'}
        </button>
        <button className="button primary" onClick={chooseTarget} disabled={!body} title="Put this prompt into an AI terminal">
          <Icon name="send" /> Send
        </button>
      </div>

      <div className="formatting" role="toolbar" aria-label="Formatting">
        {GROUPS.map((group, i) => (
          <span key={i} className="tool-group">
            {group.map((tool) => (
              // Keeping the mouse down from moving focus preserves the selection.
              <button key={tool.action} className="tool" title={tool.label} aria-label={tool.label} onMouseDown={(e) => e.preventDefault()} onClick={() => run(tool.action)}>
                {tool.icon ? <Icon name={tool.icon} /> : tool.face}
              </button>
            ))}
          </span>
        ))}
        <span className="tool-group">
          {askButton('link', 'Link', <Icon name="link" />)}
          {askButton('tag', 'Wrap in XML tag', <code>&lt;/&gt;</code>)}
        </span>
      </div>

      {ask && (
        <form className="ask" onSubmit={submitAsk} onKeyDown={(e) => e.key === 'Escape' && setAsk(null)}>
          <input autoFocus value={answer} onChange={(e) => setAnswer(e.target.value)} aria-label={ask === 'tag' ? 'Tag name' : 'Link address'} placeholder={ask === 'tag' ? 'Tag name, such as context or instructions' : 'https://…'} />
          <button type="submit" className="button primary">
            {ask === 'tag' ? 'Wrap selection' : 'Add link'}
          </button>
        </form>
      )}

      <div className="paper">
        {mode === 'visual' ? (
          <VisualEditor initial={latest.current.body} onChange={(next) => change({ body: next })} editor={editor} />
        ) : (
          <textarea ref={area} className="source" aria-label="Markdown" spellCheck={false} value={body} placeholder="Write your prompt in markdown" onChange={(e) => change({ body: e.target.value })} onKeyDown={shortcuts} />
        )}
      </div>
      <p className="count">
        {body.length.toLocaleString()} characters, about {Math.ceil(body.length / 4).toLocaleString()} tokens. Saved automatically.
      </p>
    </div>
  )
}
