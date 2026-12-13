import { Image as ImageIcon, Send, Square, X } from 'lucide-react'
import { Attachment } from '../hooks/useChat'

const BTN = 'p-2 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-black'

type Props = {
  empty: boolean // no messages yet: show the greeting and centre the box
  err: string
  onClearErr: () => void
  atts: Attachment[]
  onRemoveAtt: (id: string) => void
  input: string
  onInput: (v: string) => void
  onSend: () => void
  onStop: () => void
  busy: boolean
  canImg: boolean
  onFiles: (files: FileList) => void
}

export function Composer(p: Props) {
  return (
    <div
      className={
        p.empty ? 'flex-1 flex flex-col items-center justify-center px-4 pb-16' : 'px-4 pb-4'
      }
    >
      {p.empty && <h1 className="text-3xl font-semibold mb-8">What can I help you with?</h1>}
      <div className="mx-auto w-full max-w-3xl">
        {p.err && (
          <div className="mb-2 rounded-lg bg-red-500/10 text-red-500 text-sm px-3 py-2 flex justify-between">
            {p.err}
            <button onClick={p.onClearErr}>
              <X size={14} />
            </button>
          </div>
        )}

        {p.atts.length > 0 && (
          <div className="flex gap-2 mb-2">
            {p.atts.map((a) => (
              <div key={a.id} className="relative">
                <img src={a.url} className="h-16 w-16 rounded-lg object-cover" />
                <button
                  onClick={() => p.onRemoveAtt(a.id)}
                  className="absolute -top-1 -right-1 rounded-full bg-neutral-700 text-white p-0.5"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2 rounded-2xl border border-neutral-300 dark:border-neutral-700 p-2">
          <label
            title={p.canImg ? 'Attach image' : 'This model has no vision support'}
            onClick={(e) => {
              if (!p.canImg) e.preventDefault()
            }}
            className={`p-2 ${p.canImg ? 'cursor-pointer' : 'cursor-not-allowed opacity-40'}`}
          >
            <ImageIcon size={18} />
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              multiple
              hidden
              disabled={!p.canImg}
              onChange={(e) => {
                if (e.target.files) p.onFiles(e.target.files)
                e.target.value = ''
              }}
            />
          </label>

          <textarea
            value={p.input}
            rows={1}
            onChange={(e) => p.onInput(e.target.value)}
            placeholder="Message LocalAI Studio"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                p.onSend()
              }
            }}
            className="flex-1 resize-none bg-transparent outline-none max-h-48 py-2"
          />

          {p.busy ? (
            <button onClick={p.onStop} title="Stop" className={BTN}>
              <Square size={16} />
            </button>
          ) : (
            <button
              onClick={p.onSend}
              disabled={!p.input.trim()}
              title="Send"
              className={`${BTN} disabled:opacity-30`}
            >
              <Send size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
