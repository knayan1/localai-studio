import { Brain, PanelLeft } from 'lucide-react'
import { Model } from '../api'

type Props = {
  sidebarOpen: boolean
  onExpand: () => void
  model: string
  models: Model[]
  onModel: (name: string) => void
  busy: boolean
  canThink: boolean
  think: boolean
  onToggleThink: () => void
}

export function Header(p: Props) {
  return (
    <header className="flex items-center gap-3 px-4 py-2 border-b border-neutral-200 dark:border-neutral-800">
      {!p.sidebarOpen && (
        <button onClick={p.onExpand} title="Expand">
          <PanelLeft size={18} />
        </button>
      )}
      <select
        value={p.model}
        disabled={p.busy}
        onChange={(e) => p.onModel(e.target.value)}
        title="Model used for your next message"
        className="rounded-lg bg-transparent border border-neutral-300 dark:border-neutral-700 px-2 py-1 text-sm"
      >
        <option value="auto" className="text-black">
          Auto (smart routing)
        </option>
        {p.models.map((m) => (
          <option key={m.name} value={m.name} className="text-black">
            {m.name}
            {m.vision ? ' (vision)' : ''}
          </option>
        ))}
      </select>
      {p.canThink && (
        <button
          onClick={p.onToggleThink}
          title="Let the model think before answering (slower)"
          className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-sm ${p.think ? 'border-blue-500 text-blue-500' : 'border-neutral-300 dark:border-neutral-700 text-neutral-500'}`}
        >
          <Brain size={14} />
          Thinking {p.think ? 'on' : 'off'}
        </button>
      )}
    </header>
  )
}
