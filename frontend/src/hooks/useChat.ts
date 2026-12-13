import { useEffect, useRef, useState } from 'react'
import { api, stream, Conv, Msg, Model } from '../api'
import { localIso } from '../lib/time'

export type Attachment = { id: string; filename: string; url: string }

const EMPTY: Msg[] = []
const newKey = () => 'tmp-' + Date.now() // temporary id of a chat that has no server id yet

/** All chat state and logic. Every chat keeps its own messages and its own running stream. */
export function useChat() {
  const [convs, setConvs] = useState<Conv[]>([])
  const [active, setActive] = useState(newKey)
  const [chats, setChats] = useState<Record<string, Msg[]>>({})
  const [models, setModels] = useState<Model[]>([])
  const [model, setModel] = useState('')
  const [input, setInput] = useState('')
  const [atts, setAtts] = useState<Attachment[]>([])
  const [streaming, setStreaming] = useState<string[]>([])
  const [q, setQ] = useState('')
  const [think, setThink] = useState(false)
  const [err, setErr] = useState('')
  const [apiVersion, setApiVersion] = useState('')
  const controllers = useRef<Record<string, AbortController>>({})
  const activeRef = useRef(active)
  activeRef.current = active

  const msgs = chats[active] ?? EMPTY
  const busy = streaming.includes(active)
  const cur = models.find((m) => m.name === model)
  const canImg = model === 'auto' ? models.some((m) => m.vision) : !!cur?.vision
  const canThink = model === 'auto' ? models.some((m) => m.thinking) : !!cur?.thinking
  const refresh = (s = q) =>
    api
      .convs(s)
      .then(setConvs)
      .catch(() => {})

  useEffect(() => {
    api
      .models()
      .then((m) => {
        setModels(m)
        setModel((x) => x || 'auto')
        if (!m.length) setErr('No models installed. Pull one with: ollama pull llama3.2')
      })
      .catch((e) => setErr(e.message))
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setApiVersion(d.version || '?'))
      .catch(() => {})
  }, [])

  useEffect(() => {
    const t = setTimeout(() => refresh(q), 250)
    return () => clearTimeout(t)
  }, [q])

  const openConv = async (id: string) => {
    setErr('')
    setActive(id)
    if (streaming.includes(id)) return // keep the live messages
    const c = await api.get(id)
    setChats((x) => ({ ...x, [id]: c.messages }))
    if (c.model) setModel(c.model)
  }

  const newChat = () => {
    setActive(newKey())
    setAtts([])
    setErr('')
  }

  const addFiles = async (files: FileList | File[]) => {
    if (!canImg) {
      setErr(`"${model}" cannot read images. Pick a vision model (e.g. llava, llama3.2-vision).`)
      return
    }
    for (const f of Array.from(files)) {
      try {
        const a = await api.upload(f)
        setAtts((x) => [...x, { id: a.id, filename: a.filename, url: URL.createObjectURL(f) }])
      } catch (e: any) {
        setErr(e.message)
      }
    }
  }

  const send = async () => {
    const text = input
    if (!text.trim() || busy || !model) return
    if (atts.length && !canImg) {
      setErr(`"${model}" cannot read images.`)
      return
    }
    setErr('')
    let key = active // becomes the real conversation id once the server answers
    const ids = atts.map((a) => a.id)
    setInput('')
    setAtts([])
    const ac = new AbortController()
    controllers.current[key] = ac
    setChats((c) => ({
      ...c,
      [key]: [
        ...(c[key] || []),
        { id: 'u' + Date.now(), role: 'user', content: text },
        { id: 'a' + Date.now(), role: 'assistant', content: '' },
      ],
    }))
    setStreaming((s) => [...s, key])

    const fail = (msg: string) => {
      if (activeRef.current === key) setErr(msg)
    }
    const patchLast = (k: string, f: (m: Msg) => Msg) =>
      setChats((s) => ({
        ...s,
        [k]: (s[k] || []).map((x, i, a) => (i === a.length - 1 ? f(x) : x)),
      }))
    const setMeta = (k: string, p: any) =>
      patchLast(k, (x) => ({ ...x, meta: { ...x.meta, ...p } }))

    // Tokens are buffered and rendered every 60 ms so long answers stay smooth.
    const buf = { c: '', t: '' }
    let timer: any = 0
    const flush = () => {
      timer = 0
      const { c, t } = buf
      buf.c = buf.t = ''
      if (!c && !t) return
      patchLast(key, (x) => ({ ...x, content: x.content + c, thinking: (x.thinking || '') + t }))
    }
    const queue = () => {
      if (!timer) timer = setTimeout(flush, 60)
    }

    try {
      const body = {
        conversation_id: key.startsWith('tmp-') ? null : key,
        model,
        content: text,
        attachment_ids: ids,
        think,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        client_time: localIso(),
      }
      await stream(body, ac.signal, (ev, d) => {
        if (ev === 'meta') {
          const old = key
          const cid = d.conversation_id as string
          if (old !== cid) {
            flush()
            key = cid
            controllers.current[cid] = ac
            delete controllers.current[old]
            setChats((s) => {
              const { [old]: v, ...rest } = s
              return { ...rest, [cid]: v }
            })
            setStreaming((s) => s.map((x) => (x === old ? cid : x)))
            setActive((a) => (a === old ? cid : a))
          }
          refresh()
        }
        if (ev === 'token') {
          buf.c += d.t
          queue()
        }
        if (ev === 'thinking') {
          buf.t += d.t
          queue()
        }
        if (ev === 'route')
          setMeta(key, { model: d.model, search: d.search, query: d.query, off: d.off })
        if (ev === 'sources') setMeta(key, { sources: d.results, failed: d.failed })
        if (ev === 'error') fail(d.message)
      })
    } catch (e: any) {
      if (e.name !== 'AbortError') fail(e.message)
    }
    clearTimeout(timer)
    flush()
    delete controllers.current[key]
    setStreaming((s) => s.filter((x) => x !== key))
    refresh()
  }

  const rename = async (c: Conv) => {
    const t = window.prompt('Rename chat', c.title)
    if (t?.trim()) {
      await api.rename(c.id, t.trim())
      refresh()
    }
  }

  const del = async (c: Conv) => {
    if (!window.confirm('Delete this chat?')) return
    controllers.current[c.id]?.abort()
    await api.del(c.id)
    setChats((s) => {
      const { [c.id]: _removed, ...rest } = s
      return rest
    })
    if (active === c.id) newChat()
    refresh()
  }

  return {
    convs,
    active,
    msgs,
    busy,
    streaming,
    models,
    model,
    setModel,
    canImg,
    canThink,
    think,
    toggleThink: () => setThink((t) => !t),
    input,
    setInput,
    atts,
    removeAtt: (id: string) => setAtts((x) => x.filter((y) => y.id !== id)),
    q,
    setQ,
    err,
    clearErr: () => setErr(''),
    apiVersion,
    openConv,
    newChat,
    addFiles,
    send,
    stop: () => controllers.current[active]?.abort(),
    rename,
    del,
  }
}
