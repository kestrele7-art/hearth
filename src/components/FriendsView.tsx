import { useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { attempt, check, errorText } from '../lib/util'
import type { Friendship, Profile, Shown } from '../lib/types'
import { Avatar, Modal } from './ui'

interface Props {
  userId: string
  friends: Friendship[]
  online: Map<string, Shown>
  onMessage: (user: Profile) => void
  onProfile?: (userId: string) => void
  onChanged: () => void
  /** Your Soup credits (null while loading) and a way to update them after a gift. */
  credits?: number | null
  onCredits?: (credits: number) => void
}

export default function FriendsView({ userId, friends, online, onMessage, onProfile, onChanged, credits, onCredits }: Props) {
  const [search, setSearch] = useState('')
  const [gifting, setGifting] = useState<Profile | null>(null)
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
          <button className="btn-ghost" title={`Gift Soup credits to ${f.other.username}`} onClick={() => setGifting(f.other)}>🎁 Gift</button>
          <button className="link" onClick={() => confirm(`Remove ${f.other.username}?`) && call('remove_friendship', { friendship: f.id })}>Remove</button>
        </>
      ), online.get(f.other.id) ?? 'offline'))}
      {gifting && <GiftDialog friend={gifting} credits={credits ?? null} onClose={() => setGifting(null)} onSent={(c) => onCredits?.(c)} />}
    </div>
  )
}

const QUICK_GIFTS = [10, 25, 50, 100]

/** Pick an amount and send Soup credits to a friend. The database checks friendship and balance. */
function GiftDialog({ friend, credits, onClose, onSent }: { friend: Profile; credits: number | null; onClose: () => void; onSent: (credits: number) => void }) {
  const [amount, setAmount] = useState('10')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<number | null>(null)
  const n = Number(amount)
  const valid = Number.isInteger(n) && n >= 1 && n <= 500 && (credits === null || n <= credits)

  const send = async () => {
    if (!valid || busy) return
    setBusy(true)
    setError('')
    try {
      const res = check(await supabase.rpc('gift_soup', { target: friend.id, gift_amount: n })) as { credits: number }
      onSent(res.credits)
      setSent(n)
    } catch (e) {
      setError(errorText(e))
    }
    setBusy(false)
  }

  return (
    <Modal title={`Gift to ${friend.username}`} onClose={onClose}>
      {sent !== null ? (
        <div className="space-y-3 text-center">
          <p className="text-3xl" aria-hidden>🎁</p>
          <p className="text-sm">You gifted <span className="font-semibold text-amber-300">🍲 {sent}</span> to {friend.username}. They were told in your chat.</p>
          <button className="btn w-full" onClick={onClose}>Done</button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted">Your balance: <span className="text-amber-300">🍲 {credits === null ? '…' : credits.toLocaleString()}</span></p>
          <div className="flex gap-2">
            {QUICK_GIFTS.map((q) => (
              <button key={q} className={amount === String(q) ? 'btn' : 'btn-ghost'} disabled={credits !== null && q > credits} onClick={() => setAmount(String(q))}>{q}</button>
            ))}
          </div>
          <div>
            <label className="label" htmlFor="gift-amount">Amount (1 to 500)</label>
            <input id="gift-amount" className="input" type="number" min={1} max={500} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send()} />
          </div>
          {credits !== null && n > credits && <p className="text-xs text-red-400">You only have {credits.toLocaleString()} Soup credits.</p>}
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <button className="btn w-full" disabled={!valid || busy} onClick={() => void send()}>{busy ? 'Sending…' : `Send 🍲 ${valid ? n : ''}`}</button>
        </div>
      )}
    </Modal>
  )
}
