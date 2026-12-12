import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

// Chat images are private. Each one is shown through a short-lived signed link,
// which Supabase only hands out to people allowed to see that conversation.
const LINK_LIFETIME = 3600 // seconds
const cache = new Map<string, { url: string; expires: number }>()

const cached = (path: string) => {
  const hit = cache.get(path)
  return hit && hit.expires > Date.now() ? hit.url : null
}

export default function ChatImage({ path, onLoad }: { path: string; onLoad?: () => void }) {
  const [url, setUrl] = useState<string | null>(() => cached(path))
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (cached(path)) return setUrl(cached(path))
    let ignore = false
    supabase.storage
      .from('chat-images')
      .createSignedUrl(path, LINK_LIFETIME)
      .then(({ data, error }) => {
        if (ignore) return
        if (error || !data) return setFailed(true)
        cache.set(path, { url: data.signedUrl, expires: Date.now() + (LINK_LIFETIME - 300) * 1000 })
        setUrl(data.signedUrl)
      })
    return () => {
      ignore = true
    }
  }, [path])

  if (failed) return <p className="mt-1 text-xs text-muted">🖼️ Image unavailable</p>
  if (!url) return <div className="mt-1 h-40 w-64 max-w-full animate-pulse rounded-lg bg-raised" />
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block max-w-full">
      <img src={url} alt="Shared image" loading="lazy" onLoad={onLoad} onError={() => setFailed(true)} className="max-h-80 max-w-full rounded-lg border border-line object-contain" />
    </a>
  )
}
