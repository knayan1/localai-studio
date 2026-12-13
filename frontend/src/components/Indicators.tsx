import { useState } from 'react'
import { Globe } from 'lucide-react'

/** Three bouncing dots shown while the model has not produced text yet. */
export function Dots() {
  return (
    <span className="inline-flex gap-1 py-2">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-2 w-2 rounded-full bg-neutral-400 animate-bounce"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  )
}

/** Site icon served by our own backend; falls back to a globe. */
export function Favicon({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <Globe size={12} className="text-neutral-500" />
  return (
    <img
      src={`/api/favicon?domain=${encodeURIComponent(domain)}`}
      className="h-3 w-3"
      onError={() => setFailed(true)}
    />
  )
}
