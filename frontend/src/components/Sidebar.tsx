import { Moon, Pencil, PanelLeft, Plus, Search, Sun, Trash2 } from 'lucide-react'
import { Conv } from '../api'
import { UI_VERSION } from '../version'

const GROUPS = ['Today', 'Yesterday', 'Previous 7 Days', 'Older'] as const

function groupOf(c: Conv): (typeof GROUPS)[number] {
  const days = (Date.now() - new Date(c.updated_at).getTime()) / 864e5
  return days < 1 ? 'Today' : days < 2 ? 'Yesterday' : days < 7 ? 'Previous 7 Days' : 'Older'
}

type Props = {
  convs: Conv[]
  active: string
  streaming: string[]
  query: string
  onSearch: (v: string) => void
  onOpen: (id: string) => void
  onNew: () => void
  onRename: (c: Conv) => void
  onDelete: (c: Conv) => void
  onCollapse: () => void
  dark: boolean
  onToggleTheme: () => void
  apiVersion: string
}

export function Sidebar(p: Props) {
  const groups = GROUPS.map((g) => [g, p.convs.filter((c) => groupOf(c) === g)] as const).filter(
    ([, list]) => list.length,
  )
  return (
    <aside className="w-72 shrink-0 flex flex-col border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-3 gap-3">
      <div className="flex items-center justify-between">
        <span className="font-semibold">LocalAI Studio</span>
        <button onClick={p.onCollapse} title="Collapse">
          <PanelLeft size={18} />
        </button>
      </div>

      <button
        onClick={p.onNew}
        className="flex items-center gap-2 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-2 text-sm hover:bg-neutral-200 dark:hover:bg-neutral-800"
      >
        <Plus size={16} />
        New chat
      </button>

      <div className="flex items-center gap-2 rounded-lg bg-neutral-200/60 dark:bg-neutral-800 px-3 py-2 text-sm">
        <Search size={14} />
        <input
          value={p.query}
          onChange={(e) => p.onSearch(e.target.value)}
          placeholder="Search chats"
          className="bg-transparent outline-none w-full"
        />
      </div>

      <nav className="flex-1 overflow-y-auto space-y-3">
        {groups.map(([name, list]) => (
          <div key={name}>
            <div className="px-2 text-xs text-neutral-500 mb-1">{name}</div>
            {list.map((c) => (
              <div
                key={c.id}
                onClick={() => p.onOpen(c.id)}
                className={`group flex items-center justify-between rounded-lg px-2 py-1.5 text-sm cursor-pointer hover:bg-neutral-200 dark:hover:bg-neutral-800 ${p.active === c.id ? 'bg-neutral-200 dark:bg-neutral-800' : ''}`}
              >
                <span className="truncate">{c.title}</span>
                {p.streaming.includes(c.id) && (
                  <span className="ml-2 h-2 w-2 shrink-0 rounded-full bg-blue-500 animate-pulse group-hover:hidden" />
                )}
                <span
                  className="hidden group-hover:flex gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button onClick={() => p.onRename(c)} title="Rename">
                    <Pencil size={14} />
                  </button>
                  <button onClick={() => p.onDelete(c)} title="Delete">
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        ))}
        {!groups.length && <div className="px-2 text-sm text-neutral-500">No chats yet</div>}
      </nav>

      <button onClick={p.onToggleTheme} className="flex items-center gap-2 text-sm px-2">
        {p.dark ? <Sun size={16} /> : <Moon size={16} />}
        {p.dark ? 'Light' : 'Dark'} theme
      </button>
      <div className="px-2 text-xs text-neutral-500">
        UI v{UI_VERSION} · API v{p.apiVersion || '?'}
      </div>
    </aside>
  )
}
