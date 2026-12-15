import { useMemo, useRef, useState } from 'react'
import type { MediaInfo } from '../voice/VoiceEngine'
import { embedUrl, sourceLabel } from '../lib/media'

/**
 * The song or video everyone in the call is playing together (started with /music or /video, stopped with /Mstop).
 * Appears on top of whatever you are looking at, like the screen-share stage.
 */
export default function MediaStage({ media, names, onStop }: {
  media: MediaInfo | null
  names: (id: string) => string
  onStop: () => void
}) {
  const [hidden, setHidden] = useState<string | null>(null) // id of the thing you hid
  const [big, setBig] = useState(false)
  const [epoch, setEpoch] = useState(0) // bumping this reloads the player at the group's current position
  const wrap = useRef<HTMLDivElement>(null)

  if (!media) return null
  const isMusic = media.kind === 'music'
  const collapsed = hidden === media.id
  const who = media.by ? names(media.by) : 'Someone'

  return (
    <section aria-label={isMusic ? 'Shared music' : 'Shared video'} data-testid="media-stage" className="border-b border-line bg-black">
      <div className="flex flex-wrap items-center gap-2 bg-rail px-3 py-1.5 text-sm">
        <span aria-hidden>{isMusic ? '🎵' : '🎬'}</span>
        <span className="min-w-0 truncate font-semibold">
          {who} is playing {isMusic ? 'music' : 'a video'} for the call
          <span className="ml-2 text-xs font-normal text-muted">{sourceLabel(media.source)}</span>
        </span>
        <span className="ml-auto flex flex-wrap gap-2">
          <button className="btn-ghost" title="Jump to where everyone else is" onClick={() => setEpoch((n) => n + 1)}>↻ Resync</button>
          {!isMusic && !collapsed && (
            <>
              <button className="btn-ghost" onClick={() => setBig((b) => !b)}>{big ? 'Smaller' : 'Bigger'}</button>
              <button className="btn-ghost" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen())}>⛶ Fullscreen</button>
            </>
          )}
          <button className="btn-ghost" onClick={() => setHidden(collapsed ? null : media.id)}>{collapsed ? 'Show' : 'Hide'}</button>
          <button className="btn-danger" onClick={onStop}>⏹ Stop for everyone</button>
        </span>
      </div>
      {/* Hiding keeps it playing (so the sound carries on) but takes it off the screen. */}
      <div ref={wrap} className={collapsed ? 'sr-only' : 'flex justify-center bg-black'}>
        <Player key={`${media.id}:${epoch}`} media={media} big={big} />
      </div>
    </section>
  )
}

function Player({ media, big }: { media: MediaInfo; big: boolean }) {
  const isMusic = media.kind === 'music'
  // Work out "how far in" once, when this player appears. Re-rendering must never reload the video.
  const offset = useMemo(() => Math.max(0, (Date.now() - media.startedAt) / 1000), [media.startedAt])
  const el = useRef<HTMLMediaElement | null>(null)
  const [blocked, setBlocked] = useState(false)
  const [failed, setFailed] = useState(false)

  const frame = embedUrl(media.source, offset)
  if (frame) {
    return (
      <iframe
        title={isMusic ? 'Shared music' : 'Shared video'}
        src={frame}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className={`w-full ${isMusic ? 'h-36 max-w-2xl' : big ? 'h-[75vh]' : 'h-[40vh]'}`}
      />
    )
  }

  // A direct link to a file: jump to the group's position, then play.
  const ready = () => {
    const m = el.current
    if (!m) return
    try {
      if (offset > 1 && Number.isFinite(m.duration)) {
        if (offset >= m.duration) return // it already finished for everyone else
        m.currentTime = offset
      }
    } catch {
      /* a live stream cannot be moved: play from here */
    }
    m.play().catch(() => setBlocked(true)) // the browser wants a click before it plays sound
  }
  const common = {
    src: media.source.type === 'file' ? media.source.url : '',
    controls: true,
    preload: 'auto' as const,
    onLoadedMetadata: ready,
    onError: () => setFailed(true),
  }

  return (
    <div className="relative flex w-full flex-col items-center">
      {isMusic ? (
        <audio ref={(n) => { el.current = n }} {...common} className="my-3 w-full max-w-2xl px-3" />
      ) : (
        <video ref={(n) => { el.current = n }} {...common} playsInline className={`w-full object-contain ${big ? 'h-[75vh]' : 'h-[40vh]'}`} />
      )}
      {blocked && !failed && (
        <button className="btn absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" onClick={() => void el.current?.play().then(() => setBlocked(false))}>
          ▶ Click to start
        </button>
      )}
      {failed && (
        <p role="alert" className="px-3 py-2 text-center text-sm text-red-300">
          This link could not be played. Use a YouTube or Vimeo link, or a direct link to a video or sound file (like .mp4, .webm or .mp3).
        </p>
      )}
    </div>
  )
}
