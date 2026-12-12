import { supabase } from '../lib/supabase'
import { attempt, check } from '../lib/util'
import type { Member } from '../hooks/useData'
import type { Profile, Server, Shown } from '../lib/types'
import { Avatar } from './ui'

interface Props {
  server: Server
  members: Member[]
  online: Map<string, Shown>
  userId: string
  onMessage: (user: Profile) => void
  onProfile?: (userId: string) => void
  /** people talking in the voice call of this server (shown with the orange ring) */
  speaking?: Record<string, boolean>
}

export default function MembersSidebar({ server, members, online, userId, onMessage, onProfile, speaking }: Props) {
  const isOwner = server.owner_id === userId
  const groups = [
    { label: 'Online', list: members.filter((m) => online.has(m.id)), on: true },
    { label: 'Offline', list: members.filter((m) => !online.has(m.id)), on: false },
  ]
  return (
    <div className="h-full w-56 overflow-y-auto bg-side p-2">
      {groups.map((g) => (
        <section key={g.label}>
          <h3 className="heading">{g.label} — {g.list.length}</h3>
          {g.list.map((m) => (
            <div key={m.id} data-testid="member" className={`group flex items-center gap-2 rounded-md px-2 py-1 hover:bg-raised ${g.on ? '' : 'opacity-50'}`}>
              <button className="cursor-pointer" aria-label={`View ${m.username}'s profile`} onClick={() => onProfile?.(m.id)}><Avatar user={m} status={online.get(m.id) ?? 'offline'} speaking={!!speaking?.[m.id]} /></button>
              <div className="min-w-0 flex-1">
                <div className="cursor-pointer truncate text-sm hover:underline" onClick={() => onProfile?.(m.id)}>{m.username}{m.owner && <span title="Owner"> 👑</span>}</div>
                {m.id !== userId && (
                  <div className="flex gap-2">
                    <button className="link" onClick={() => onMessage(m)}>Message</button>
                    {isOwner && (
                      <button className="link" onClick={() => confirm(`Remove ${m.username}? The invite code will also change.`) && void attempt(async () => check(await supabase.rpc('kick_member', { sid: server.id, target: m.id })))}>
                        Kick
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
