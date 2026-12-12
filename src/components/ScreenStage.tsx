import { useEffect, useRef, useState } from 'react'
import type { VoiceState } from '../voice/VoiceEngine'

/** Watch the screens people in your call are sharing. Appears on top of whatever you are looking at. */
export default function ScreenStage({ voice, userId, names, onStop }: {
  voice: VoiceState
  userId: string
  names: (id: string) => string
  onStop: () => void
}) {
  const ids = Object.keys(voice.screens)
  // Show other people's screens first; yours is only a small check that it works.
  ids.sort((a, b) => Number(a === userId) - Number(b === userId))
  const [picked, setPicked] = useState<string | null>(null)
  const [hidden, setHidden] = useState(false)
  const [big, setBig] = useState(false)
  const [soundOff, setSoundOff] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)

  const current = picked && ids.includes(picked) ? picked : ids[0]
  const stream = current ? voice.screens[current] : undefined
  const mine = current === userId

  useEffect(() => {
    const el = video.current
    if (!el) return
    el.srcObject = stream ?? null
    setBlocked(false)
    if (stream) el.play().catch(() => {
      // The browser wants a click before it plays sound: start silent and offer the button.
      el.muted = true
      setBlocked(true)
    })
  }, [stream, hidden])

  // A new person starts sharing: show the stage again even if you hid it before.
  const key = ids.join()
  useEffect(() => setHidden(false), [key])

  if (!stream || !current) return null

  if (hidden) {
    return (
      <div className="flex items-center gap-3 border-b border-line bg-rail px-3 py-1.5 text-sm">
        <span aria-hidden>🔴</span>
        <span className="min-w-0 flex-1 truncate">{mine ? 'You are sharing your screen' : `${names(current)} is sharing their screen`}</span>
        <button className="btn" onClick={() => setHidden(false)}>Watch</button>
      </div>
    )
  }

  return (
    <section aria-label="Screen share" data-testid="screen-stage" className="border-b border-line bg-black">
      <div className="flex flex-wrap items-center gap-2 bg-rail px-3 py-1.5 text-sm">
        <span aria-hidden>🔴</span>
        <span className="min-w-0 truncate font-semibold">{mine ? 'Your screen (preview)' : `${names(current)}'s screen`}</span>
        {ids.length > 1 && ids.map((id) => (
          <button key={id} className={id === current ? 'btn' : 'btn-ghost'} onClick={() => setPicked(id)}>{id === userId ? 'You' : names(id)}</button>
        ))}
        <span className="ml-auto flex flex-wrap gap-2">
          {mine && <button className="btn-danger" onClick={onStop}>⏹ Stop sharing</button>}
          {!mine && (
            <button
              className="btn-ghost" aria-pressed={soundOff}
              onClick={() => {
                const next = !(soundOff || blocked)
                setSoundOff(next)
                setBlocked(false)
                if (video.current) video.current.muted = next
              }}
            >
              {soundOff || blocked ? '🔇 Stream sound off' : '🔊 Stream sound on'}
            </button>
          )}
          <button className="btn-ghost" onClick={() => setBig((b) => !b)}>{big ? 'Smaller' : 'Bigger'}</button>
          <button className="btn-ghost" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : wrap.current?.requestFullscreen())}>⛶ Fullscreen</button>
          <button className="btn-ghost" onClick={() => setHidden(true)}>Hide</button>
        </span>
      </div>
      <div ref={wrap} className="flex justify-center bg-black">
        {/* Your own preview is always silent so you don't hear yourself. */}
        <video
          ref={video} autoPlay playsInline muted={mine || soundOff}
          className={`w-full object-contain ${big ? 'h-[75vh]' : 'h-[40vh]'}`}
        />
      </div>
    </section>
  )
}
