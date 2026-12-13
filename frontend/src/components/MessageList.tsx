import { useEffect, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { Copy } from 'lucide-react'
import { Msg } from '../api'
import { Dots, Favicon } from './Indicators'

const CHIP = 'rounded-full border px-2 py-0.5'
const NEUTRAL = `${CHIP} border-neutral-300 dark:border-neutral-700`
const WARN = `${CHIP} border-amber-500/50 text-amber-500`

/** Small tags above an answer: model used, what was searched, sources, warnings. */
function Chips({ meta }: { meta: NonNullable<Msg['meta']> }) {
  return (
    <div className="mb-2 flex flex-wrap gap-2 text-xs text-neutral-500">
      {meta.model && <span className={NEUTRAL}>{meta.model}</span>}
      {meta.search && (
        <span className={`${CHIP} border-blue-500/50 text-blue-500`}>
          🌐 searched: {meta.query}
        </span>
      )}
      {meta.sources?.length ? (
        <span className={`${NEUTRAL} inline-flex items-center gap-1`}>
          Sources:
          {meta.sources.map((s, i) => (
            <a
              key={i}
              href={s.url}
              target="_blank"
              rel="noreferrer"
              title={`${s.title} — ${s.domain}`}
              className="inline-flex h-4 w-4 items-center justify-center overflow-hidden rounded-full bg-white hover:scale-125 transition"
            >
              <Favicon domain={s.domain} />
            </a>
          ))}
        </span>
      ) : null}
      {meta.off && <span className={WARN}>⚠ web search is off</span>}
      {meta.failed && <span className={WARN}>⚠ search returned nothing</span>}
    </div>
  )
}

function Message({ m, waiting }: { m: Msg; waiting: boolean }) {
  if (m.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-2xl bg-neutral-200 dark:bg-neutral-800 px-4 py-2 whitespace-pre-wrap">
          {m.content}
        </div>
      </div>
    )
  }
  return (
    <div>
      {m.meta && <Chips meta={m.meta} />}
      {m.thinking && (
        <details open={!m.content} className="mb-2 text-sm text-neutral-500">
          <summary className="cursor-pointer">Thinking…</summary>
          <div className="whitespace-pre-wrap mt-1">{m.thinking}</div>
        </details>
      )}
      {m.content ? (
        <div className="md">
          <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
            {m.content}
          </ReactMarkdown>
        </div>
      ) : waiting ? (
        <Dots />
      ) : null}
      {m.content && (
        <button
          onClick={() => navigator.clipboard.writeText(m.content)}
          title="Copy"
          className="mt-1 text-neutral-500 hover:text-neutral-300"
        >
          <Copy size={14} />
        </button>
      )}
      {m.status === 'stopped' && <span className="ml-2 text-xs text-neutral-500">stopped</span>}
    </div>
  )
}

export function MessageList({ msgs, busy }: { msgs: Msg[]; busy: boolean }) {
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs])
  if (!msgs.length) return null
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-6 space-y-6">
        {msgs.map((m, i) => (
          <Message key={m.id} m={m} waiting={busy && i === msgs.length - 1} />
        ))}
        <div ref={end} />
      </div>
    </div>
  )
}
