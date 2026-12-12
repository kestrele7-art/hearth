import { useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { attempt, check } from '../lib/util'
import type { Friendship, Profile, Shown } from '../lib/types'
import { Avatar } from './ui'

interface Props {
  userId: string
  friends: Friendship[]
  online: Map<string, Shown>
  onMessage: (user: Profile) => void
  onProfile?: (userId: string) => void
  onChanged: () => void
}

export default function FriendsView({ userId, friends, online, onMessage, onProfile, onChanged }: Props) {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<Profile[]>([])

  useEffect(() => {
    const term = search.trim().replace(/[^A-Za-z0-9_]/g, '')
    if (term.length < 2) return setResults([])
    let cancelled = false
    const timer = setTimeout(async () => {
      const { data } = await supabase
        .from('profiles').select('id, username, avatar_path, equipped_decoration')
        .ilike('username', `%${term.replace(/_/g, '\\_')}%`).neq('id', userId).order('username').limit(10)
      if (!cancelled) setResults(data ?? [])
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [search, userId])

  const call = (fn: string, args: object) => void attempt(async () => { check(await supabase.rpc(fn, args)); onChanged() })

  const incoming = friends.filter((f) => f.status === 'pending' && f.addressee_id === userId)
  const outgoing = friends.filter((f) => f.status === 'pending' && f.requester_id === userId)
  const accepted = friends.filter((f) => f.status === 'accepted')

  const row = (user: Profile, actions: ReactNode, status?: Shown) => (
    <div key={user.id} data-testid="user-row" className="flex flex-wrap items-center gap-3 border-b border-line py-2">
      <button className="cursor-pointer" aria-label={`View ${user.username}'s profile`} onClick={() => onProfile?.(user.id)}><Avatar user={user} status={status} /></button>
      <span className="min-w-0 flex-1 cursor-pointer truncate text-sm font-medium hover:underline" onClick={() => onProfile?.(user.id)}>{user.username}</span>
      {actions}
    </div>
  )

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <label className="label" htmlFor="user-search">Find people</label>
      <input id="user-search" className="input" placeholder="Search by username (2+ characters)" value={search} onChange={(e) => setSearch(e.target.value)} />
      {results.map((u) => {
        const relation = friends.find((f) => f.other.id === u.id)
        return row(u, (
          <>
            <button className="btn-ghost" onClick={() => onMessage(u)}>Message</button>
            {!relation ? (
              <button className="btn" onClick={() => call('send_friend_request', { target: u.id })}>Add friend</button>
            ) : (
              <span className="text-xs text-muted">{relation.status === 'accepted' ? 'Friends' : 'Request pending'}</span>
            )}
          </>
        ))
      })}

      {incoming.length > 0 && <h3 className="heading">Friend requests</h3>}
      {incoming.map((f) => row(f.other, (
        <>
          <button className="btn" onClick={() => call('accept_friend_request', { friendship: f.id })}>Accept</button>
          <button className="btn-ghost" onClick={() => call('remove_friendship', { friendship: f.id })}>Decline</button>
        </>
      )))}

      {outgoing.length > 0 && <h3 className="heading">Sent requests</h3>}
      {outgoing.map((f) => row(f.other, <button className="btn-ghost" onClick={() => call('remove_friendship', { friendship: f.id })}>Cancel</button>))}

      <h3 className="heading">Friends ({accepted.length})</h3>
      {accepted.length === 0 && <p className="px-2 text-sm text-muted">No friends yet. Search above to add some.</p>}
      {accepted.map((f) => row(f.other, (
        <>
          <button className="btn-ghost" onClick={() => onMessage(f.other)}>Message</button>
          <button className="link" onClick={() => confirm(`Remove ${f.other.username}?`) && call('remove_friendship', { friendship: f.id })}>Remove</button>
        </>
      ), online.get(f.other.id) ?? 'offline'))}
    </div>
  )
}
