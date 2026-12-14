// @vitest-environment happy-dom
import { editorViewCtx, serializerCtx, type Editor } from '@milkdown/kit/core'
import { insertTableCommand } from '@milkdown/kit/preset/gfm'
import { callCommand } from '@milkdown/kit/utils'
import { describe, expect, it } from 'vitest'
import { createPromptEditor, wrapInTag } from '../src/renderer/src/prompts/editor'
import { hug, loosen, prefixLines, tagName, wrap, wrapTag, type Edit } from '../src/renderer/src/prompts/markdown'

const PROMPT = `# Task

Read <context>the file</context> and use {{variable_name}}, my_var_2 and 5 * 3 [now].

<instructions>
- keep **bold**, *italic*, ~~gone~~ and \`inline_code\`
- [ ] open item
- [x] done item
</instructions>

<example>
Some *text* in C:\\Users\\me with a < b && c, &amp; and foo\\*bar
</example>

> quoted

\`\`\`xml
<a>

</a>
\`\`\`

| col | val   |
| --- | ----- |
| a_b | <tag> |

See https://example.com/a_b or [docs](https://example.com).

---

line one
line two`

async function open(markdown: string, changes: string[] = []) {
  const root = document.body.appendChild(document.createElement('div'))
  const editor = await createPromptEditor(root, markdown, (next) => changes.push(next))
  return editor
}

const serialize = (editor: Editor) => editor.action((ctx) => hug(ctx.get(serializerCtx)(ctx.get(editorViewCtx).state.doc)))

const apply = (text: string, edit: Edit) => text.slice(0, edit.from) + edit.insert + text.slice(edit.to)

describe('visual editor', () => {
  it('gives back a prompt exactly as written', async () => {
    expect(serialize(await open(PROMPT))).toBe(PROMPT)
  })

  it('does not report a change just for opening', async () => {
    const changes: string[] = []
    await open('* other bullets\n\n\n\nand gaps', changes)
    expect(changes).toEqual([])
  })

  it('reports what the user types, with tags intact', async () => {
    const changes: string[] = []
    const editor = await open('<role>\nYou are a tester.\n</role>', changes)
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx)
      view.dispatch(view.state.tr.insertText(' Use <b> & snake_case.', view.state.doc.child(0).nodeSize + view.state.doc.child(1).nodeSize - 1))
    })
    expect(changes).toEqual(['<role>\nYou are a tester. Use <b> & snake_case.\n</role>'])
  })

  it('wraps the current block in a tag', async () => {
    const changes: string[] = []
    const editor = await open('hello', changes)
    wrapInTag(editor, 'context')
    expect(changes.at(-1)).toBe('<context>\nhello\n</context>')
  })
})

describe('toolbar inserts', () => {
  it('keeps the cursor between the tags on an empty line', async () => {
    const changes: string[] = []
    const editor = await open('', changes)
    wrapInTag(editor, 'context')
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx)
      view.dispatch(view.state.tr.insertText('inside'))
    })
    expect(changes.at(-1)).toBe('<context>\ninside\n</context>')
  })

  it('inserts a plain table', async () => {
    const changes: string[] = []
    const editor = await open('', changes)
    editor.action(callCommand(insertTableCommand.key, { row: 2, col: 2 }))
    expect(changes.at(-1)).not.toContain(':')
  })
})

describe('markdown helpers', () => {
  it('loosen and hug undo each other and leave code fences alone', () => {
    const text = '<a>\n- x\n</a>\n\n```\n<b>\ny\n```'
    expect(loosen(text)).toBe('<a>\n\n- x\n\n</a>\n\n```\n<b>\ny\n```')
    expect(hug(loosen(text))).toBe(text)
  })

  it('drops left alignment but keeps centre and right', () => {
    expect(hug('| :- | :-: | -: |')).toBe('| -- | :-: | -: |')
  })

  it('wraps a selection', () => {
    expect(apply('say hi', wrap('say hi', 4, 6, '**'))).toBe('say **hi**')
    expect(apply('a b c', wrapTag('a b c', 2, 3, 'x'))).toBe('a \n<x>\nb\n</x>\n c')
  })

  it('adds, swaps and removes line markers', () => {
    const marker = /^(#{1,6} |- )/
    expect(apply('a\n## b', prefixLines('a\n## b', 0, 6, () => '- ', marker))).toBe('- a\n- b')
    expect(apply('- a\n- b', prefixLines('- a\n- b', 0, 7, () => '- ', marker))).toBe('a\nb')
  })

  it('cleans tag names', () => {
    expect(tagName(' <my context!> ')).toBe('my_context')
  })
})
