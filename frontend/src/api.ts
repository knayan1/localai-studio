export type Conv = { id: string; title: string; model: string; updated_at: string }
export type Msg = {
  id: string
  role: string
  content: string
  status?: string
  thinking?: string
  meta?: {
    model?: string
    search?: boolean
    query?: string
    off?: boolean
    failed?: boolean
    sources?: { title: string; url: string; domain: string }[]
  }
}
export type Model = { name: string; vision: boolean; thinking: boolean }
const j = async (r: Response) => {
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText)
  return r.json()
}
const H = { 'Content-Type': 'application/json' }
export const api = {
  models: (): Promise<Model[]> => fetch('/api/models').then(j),
  convs: (q = ''): Promise<Conv[]> =>
    fetch(q ? `/api/conversations/search?q=${encodeURIComponent(q)}` : '/api/conversations').then(
      j,
    ),
  get: (id: string) => fetch(`/api/conversations/${id}`).then(j),
  rename: (id: string, title: string) =>
    fetch(`/api/conversations/${id}`, {
      method: 'PATCH',
      headers: H,
      body: JSON.stringify({ title }),
    }).then(j),
  del: (id: string) => fetch(`/api/conversations/${id}`, { method: 'DELETE' }),
  upload: (f: File) => {
    const fd = new FormData()
    fd.append('file', f)
    return fetch('/api/attachments/images', { method: 'POST', body: fd }).then(j)
  },
}
export async function stream(body: object, signal: AbortSignal, on: (ev: string, d: any) => void) {
  const r = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: H,
    body: JSON.stringify(body),
    signal,
  })
  if (!r.ok || !r.body) throw new Error('Request failed: ' + r.statusText)
  const rd = r.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await rd.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    const parts = buf.split('\n\n')
    buf = parts.pop()!
    for (const p of parts) {
      const ev = /event: (.*)/.exec(p)?.[1] ?? ''
      const d = /data: (.*)/.exec(p)?.[1]
      if (d) on(ev, JSON.parse(d))
    }
  }
}
