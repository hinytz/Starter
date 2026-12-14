import { defaultValueCtx, Editor, editorViewCtx, parserCtx, remarkStringifyOptionsCtx, rootCtx, serializerCtx } from '@milkdown/kit/core'
import { clipboard } from '@milkdown/kit/plugin/clipboard'
import { history } from '@milkdown/kit/plugin/history'
import { commonmark, remarkPreserveEmptyLinePlugin } from '@milkdown/kit/preset/commonmark'
import { gfm } from '@milkdown/kit/preset/gfm'
import { Slice } from '@milkdown/kit/prose/model'
import { Plugin, TextSelection } from '@milkdown/kit/prose/state'
import { $prose, $remark } from '@milkdown/kit/utils'
import { defaultHandlers } from 'mdast-util-to-markdown'
import { hug, loosen } from './markdown'

// Prompts are text for a model to read, so <tags>, entities and backslashes are
// content to keep as typed, not HTML or escapes to interpret.
const literalText = $remark('literalText', () => function (this: { data(): object }) {
  const data = this.data() as { micromarkExtensions?: unknown[] }
  data.micromarkExtensions ??= []
  data.micromarkExtensions.push({ disable: { null: ['htmlFlow', 'htmlText', 'autolink', 'characterReference', 'characterEscape'] } })
})

// Plain text is pasted as markdown through the same path as opening a prompt, so
// tags keep their own lines and tables do not gain alignment markers.
const pasteMarkdown = $prose(
  (ctx) =>
    new Plugin({
      props: {
        handlePaste(view, event) {
          const text = event.clipboardData?.getData('text/plain')
          if (!text || view.state.selection.$from.parent.type.spec.code) return false
          // Rich content from a web page keeps the default handling, unless it is a tagged prompt.
          if (event.clipboardData?.getData('text/html') && loosen(text) === text) return false
          const doc = ctx.get(parserCtx)(loosen(text))
          const inline = doc.childCount === 1 && doc.firstChild!.type.name === 'paragraph'
          view.dispatch(view.state.tr.replaceSelection(new Slice(doc.content, inline ? 1 : 0, inline ? 1 : 0)).scrollIntoView())
          return true
        }
      }
    })
)

// Task boxes are drawn by CSS to the left of the item; a click there ticks it.
const taskToggle = $prose(
  () =>
    new Plugin({
      props: {
        handleDOMEvents: {
          mousedown(view, event) {
            const item = (event.target as HTMLElement).closest?.('li[data-item-type="task"]')
            if (!item || event.clientX >= item.getBoundingClientRect().left) return false
            const inside = view.posAtDOM(item, 0)
            const at = inside - 1
            const node = view.state.doc.nodeAt(at)
            if (!node) return false
            event.preventDefault()
            view.dispatch(view.state.tr.setNodeMarkup(at, undefined, { ...node.attrs, checked: !node.attrs.checked }))
            return true
          }
        }
      }
    })
)

export async function createPromptEditor(root: HTMLElement, markdown: string, onChange: (markdown: string) => void): Promise<Editor> {
  // Opening a prompt must not rewrite it, so only report what differs from the first render.
  let last: string | null = null
  const changes = $prose(
    (ctx) =>
      new Plugin({
        view: () => ({
          update(view, previous) {
            if (last === null || previous.doc.eq(view.state.doc)) return
            const next = hug(ctx.get(serializerCtx)(view.state.doc))
            if (next === last) return
            last = next
            onChange(next)
          }
        })
      })
  )

  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(defaultValueCtx, loosen(markdown))
      ctx.update(remarkStringifyOptionsCtx, (options) => ({
        ...options,
        bullet: '-' as const,
        rule: '-' as const,
        emphasis: '*' as const,
        handlers: {
          ...options.handlers,
          // Write text as typed; only a pipe inside a table cell would break the table.
          text: (node: { value: string }, _parent: unknown, state: { stack: string[] }) =>
            state.stack.includes('tableCell') ? node.value.replace(/(?<!\\)\|/g, '\\|') : node.value,
          break: () => '\n',
          link: (node, parent, state, info) => {
            const [child] = node.children
            const bare = node.children.length === 1 && child.type === 'text' && !node.title && (node.url === child.value || node.url === `mailto:${child.value}`)
            return bare ? (child as { value: string }).value : defaultHandlers.link(node, parent, state, info)
          }
        }
      }))
    })
    .use(commonmark.filter((plugin) => !remarkPreserveEmptyLinePlugin.includes(plugin as never)))
    .use(gfm)
    .use(literalText)
    .use(history)
    .use(pasteMarkdown)
    .use(clipboard)
    .use(taskToggle)
    .use(changes)
    .create()

  editor.action((ctx) => {
    last = hug(ctx.get(serializerCtx)(ctx.get(editorViewCtx).state.doc))
  })
  return editor
}

/** Puts <name> and </name> paragraphs around the blocks the selection touches. */
export function wrapInTag(editor: Editor, name: string): void {
  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx)
    const { state } = view
    const { $from, $to } = state.selection
    const paragraph = (text: string) => state.schema.nodes.paragraph.create(null, state.schema.text(text))
    const empty = $from.depth === 1 && $from.parent.type.name === 'paragraph' && !$from.parent.content.size
    const start = $from.depth ? $from.before(1) : $from.pos
    const end = $to.depth ? $to.after(1) : $to.pos
    const open = paragraph(`<${name}>`)
    const tr = state.tr.insert(end, paragraph(`</${name}>`)).insert(start, open)
    // On an empty line, leave the cursor on it, between the tags and ready to type.
    if (empty) tr.setSelection(TextSelection.create(tr.doc, start + open.nodeSize + 1))
    view.dispatch(tr.scrollIntoView())
    view.focus()
  })
}
