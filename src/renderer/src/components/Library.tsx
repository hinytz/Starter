import { newPrompt, useStore } from '../store'
import { Icon } from './Icon'
import { PromptEditor } from './PromptEditor'

/** Prompts that belong to no project. */
export function Library() {
  const prompts = useStore((s) => s.prompts).filter((p) => p.projectId === null)
  const chosen = useStore((s) => s.libraryPrompt)
  const active = prompts.find((p) => p.id === chosen) ?? prompts[0]

  return (
    <div className="project no-metrics">
      <aside className="sidebar">
        <div className="sidebar-header">
          <span>Prompts</span>
          <button className="icon-button" title="New prompt" aria-label="New prompt" onClick={() => newPrompt(null)}>
            <Icon name="plus" />
          </button>
        </div>
        <div className="sidebar-scroll">
          {prompts.map((prompt) => (
            <div key={prompt.id} className={`row ${active?.id === prompt.id ? 'selected' : ''}`}>
              <button className="row-main" onClick={() => useStore.setState({ libraryPrompt: prompt.id })}>
                <Icon name="prompt" />
                <span className="row-text">
                  <span>{prompt.title || 'Untitled prompt'}</span>
                </span>
              </button>
            </div>
          ))}
        </div>
      </aside>
      <main className="workspace">
        {active ? (
          <PromptEditor key={active.id} prompt={active} />
        ) : (
          <div className="home empty">
            <h1>No shared prompts yet</h1>
            <p>Keep the ones you reuse across projects here.</p>
            <button className="button primary large" onClick={() => newPrompt(null)}>
              <Icon name="plus" /> New prompt
            </button>
          </div>
        )}
      </main>
    </div>
  )
}
