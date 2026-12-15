// Watch / listen together: the "/music <link>", "/video <link>" and "/Mstop" commands.
// Nothing is uploaded or re-streamed. Everyone's browser plays the same link at the same moment,
// and this file decides which links are allowed and how each kind of link is played.

export type MediaKind = 'music' | 'video'

export type MediaSource =
  | { type: 'youtube'; id: string; start: number }
  | { type: 'vimeo'; id: string }
  | { type: 'file'; url: string }

export type MediaCommand =
  | { name: 'play'; kind: MediaKind; url: string }
  | { name: 'stop' }
  | { name: 'usage'; message: string }

export type Resolved = { ok: true; url: string; source: MediaSource } | { ok: false; error: string }

/** Nobody needs a link longer than this, and it keeps the messages between browsers small. */
const MAX_URL = 2000
/** Ignore absurd positions (a link that says "start at 9999 hours"). */
export const MAX_OFFSET_SECONDS = 24 * 3600

/** Turns "/music <link>", "/video <link>" or "/Mstop" into a command. Anything else is a normal message (null). */
export function parseMediaCommand(text: string): MediaCommand | null {
  const m = /^\/(music|video|mstop)(?:\s+([\s\S]*))?$/i.exec(text.trim())
  if (!m) return null
  const name = m[1].toLowerCase()
  if (name === 'mstop') return { name: 'stop' }
  const url = (m[2] ?? '').trim()
  if (!url) return { name: 'usage', message: `Put a link after it, like: /${name} https://www.youtube.com/watch?v=…` }
  return { name: 'play', kind: name as MediaKind, url }
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/

/** "90", "1m30s" or "1h2m3s" (what YouTube puts after ?t=) into seconds. */
function parseStart(value: string | null): number {
  if (!value) return 0
  if (/^\d+$/.test(value)) return Math.min(Number(value), MAX_OFFSET_SECONDS)
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(value)
  if (!m || !(m[1] || m[2] || m[3])) return 0
  return Math.min(Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0), MAX_OFFSET_SECONDS)
}

/**
 * Checks a link and works out how to play it. Every computer runs this on the link it receives,
 * so a rigged message from another browser can never make your page open something odd.
 */
export function resolveMedia(raw: string): Resolved {
  let text = raw.trim()
  if (!text) return { ok: false, error: 'Paste a link after the command.' }
  if (text.length > MAX_URL) return { ok: false, error: 'That link is too long.' }
  // Let people leave off the "https://" ("youtu.be/abc123def45").
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`

  let u: URL
  try {
    u = new URL(text)
  } catch {
    return { ok: false, error: "That doesn't look like a link." }
  }
  if (u.protocol !== 'https:') return { ok: false, error: 'The link has to start with https://' }

  const host = u.hostname.toLowerCase().replace(/^www\./, '')
  const parts = u.pathname.split('/').filter(Boolean)

  const isYouTube = host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com'
  if (isYouTube) {
    const id = host === 'youtu.be' ? parts[0] : parts[0] === 'watch' ? u.searchParams.get('v') : ['embed', 'shorts', 'live', 'v'].includes(parts[0] ?? '') ? parts[1] : null
    if (!id || !YOUTUBE_ID.test(id)) {
      return { ok: false, error: "I couldn't find a video in that YouTube link. Open the video itself (playlists and channels don't work) and copy its link." }
    }
    return { ok: true, url: u.toString(), source: { type: 'youtube', id, start: parseStart(u.searchParams.get('t') ?? u.searchParams.get('start')) } }
  }

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = parts.find((p) => /^\d+$/.test(p))
    if (!id) return { ok: false, error: "I couldn't find a video in that Vimeo link." }
    return { ok: true, url: u.toString(), source: { type: 'vimeo', id } }
  }

  // Anything else is tried as a direct link to a video or sound file (.mp4, .webm, .mp3 ...).
  return { ok: true, url: u.toString(), source: { type: 'file', url: u.toString() } }
}

/** The page that plays a YouTube or Vimeo link, opened `offset` seconds in. Null for plain files. */
export function embedUrl(source: MediaSource, offset: number): string | null {
  const t = Math.max(0, Math.floor(offset))
  if (source.type === 'youtube') {
    return `https://www.youtube-nocookie.com/embed/${source.id}?autoplay=1&playsinline=1&rel=0&start=${source.start + t}`
  }
  if (source.type === 'vimeo') return `https://player.vimeo.com/video/${source.id}?autoplay=1#t=${t}s`
  return null
}

/** A short name for the header: "YouTube", "Vimeo" or the site the file comes from. */
export function sourceLabel(source: MediaSource): string {
  if (source.type === 'youtube') return 'YouTube'
  if (source.type === 'vimeo') return 'Vimeo'
  try {
    return new URL(source.url).hostname.replace(/^www\./, '')
  } catch {
    return 'a link'
  }
}
