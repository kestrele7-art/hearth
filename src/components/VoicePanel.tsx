import type { VoiceState, VoiceEngine } from '../voice/VoiceEngine'
import type { Channel, VoiceParticipant } from '../lib/types'
import type { Member } from '../hooks/useData'
import { Avatar } from './ui'

/** The bar above your name while you are in a call, plus voice errors. */
export function VoiceBar({ voice, engine, channelName }: { voice: VoiceState; engine: VoiceEngine; channelName: string }) {
  const states = Object.values(voice.peers)
  const status =
    voice.status === 'joining' ? 'Joining…'
    : states.includes('failed') ? 'Some connections failed'
    : states.includes('connecting') ? 'Connecting…'
    : states.length === 0 ? 'Waiting for others'
    : 'Voice connected'
  return (
    <>
      {voice.error && (
        <div role="alert" className="border-t border-line bg-red-950/60 p-2 text-xs text-red-200">
          {voice.error}
          <button className="link ml-2 underline" onClick={() => engine.dismissError()}>Dismiss</button>
        </div>
      )}
      {voice.channelId && (
        <div className="border-t border-line p-2">
          <div data-testid="voice-status" className={`text-xs font-semibold ${status === 'Voice connected' ? 'text-emerald-400' : 'text-amber-300'}`}>{status}</div>
          <div className="truncate text-xs text-muted">{channelName}</div>
          {voice.audioBlocked && <button className="btn mt-1 w-full" onClick={() => engine.unblockAudio()}>Click to hear others</button>}
          <div className="mt-1 flex gap-2">
            <button className="btn-ghost flex-1" onClick={() => engine.toggleMute()}>{voice.muted ? '🔇 Unmute' : '🎙️ Mute'}</button>
            <button className="btn-danger flex-1" onClick={() => void engine.leave()}>Leave</button>
          </div>
        </div>
      )}
    </>
  )
}

/** A voice channel in the sidebar with the people inside it. */
export function VoiceChannel({ channel, participants, members, voice, onJoin, onDelete }: {
  channel: Channel
  participants: VoiceParticipant[]
  members: Member[]
  voice: VoiceState
  onJoin: () => void
  onDelete?: () => void
}) {
  const inside = participants.filter((p) => p.channel_id === channel.id)
  const inThisCall = voice.channelId === channel.id
  return (
    <div>
      <div className="group flex items-center">
        <button className={`row ${voice.channelId === channel.id ? 'row-active' : ''}`} onClick={onJoin}>
          <span aria-hidden>🔊</span>
          <span className="truncate">{channel.name}</span>
        </button>
        {onDelete && <button className="link px-1 md:invisible md:group-hover:visible" aria-label={`Delete ${channel.name}`} onClick={onDelete}>✕</button>}
      </div>
      {inside.map((p) => {
        const member = members.find((m) => m.id === p.user_id)
        const peer = voice.channelId === channel.id ? voice.peers[p.user_id] : undefined
        return (
          <div key={p.user_id} data-testid="voice-user" className="ml-6 flex items-center gap-2 py-0.5 text-sm text-muted">
            <Avatar user={member} size={22} speaking={inThisCall && !!voice.speaking[p.user_id]} />
            <span className="truncate">{member?.username ?? '…'}</span>
            {p.muted && <span title="Muted">🔇</span>}
            {peer === 'connecting' && <span className="text-xs text-amber-300">connecting</span>}
            {peer === 'failed' && <span className="text-xs text-red-400">failed</span>}
          </div>
        )
      })}
    </div>
  )
}
