import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { attempt, check } from '../lib/util'

interface Quest {
  id: string; kind: 'solo' | 'community'; title: string; description: string; goal: number; reward: number
  joined: boolean; my_progress: number; claimed: boolean; total: number; players: number
  /** Counted automatically from this Minecraft mob (null = tap +1 yourself). */
  track: string | null
}

/** Time until the next quest day (midnight UTC, same as the database). */
function untilReset() {
  const now = new Date()
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  const mins = Math.max(1, Math.round((next - now.getTime()) / 60000))
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`
}

export default function QuestsView({ credits, onCredits }: { credits: number | null; onCredits: (n: number) => void }) {
  const [quests, setQuests] = useState<Quest[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mcName, setMcName] = useState<string | null | undefined>(undefined) // undefined = still loading
  const [code, setCode] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await supabase.rpc('quests_today')
    if (res.error) return setError(res.error.message)
    setQuests(res.data as Quest[])
    setError('')
    const link = await supabase.rpc('mc_link_status')
    if (!link.error) {
      setMcName((link.data as string | null) ?? null)
      if (link.data) setCode(null) // linking worked, hide the code
    }
  }, [])

  // The community total changes while friends play, so look again every 15 seconds.
  useEffect(() => {
    void load()
    const timer = setInterval(() => !document.hidden && void load(), 15_000)
    return () => clearInterval(timer)
  }, [load])

  const act = (fn: () => Promise<unknown>) =>
    attempt(async () => {
      setBusy(true)
      try {
        await fn()
        await load()
      } finally {
        setBusy(false)
      }
    })

  const join = (q: Quest) => act(async () => check(await supabase.rpc('join_quest', { qid: q.id })))
  const log = (q: Quest, amount: number) => act(async () => check(await supabase.rpc('log_quest_progress', { qid: q.id, amount })))
  const makeCode = () => act(async () => setCode(check(await supabase.rpc('create_mc_link_code')) as string))
  const unlink = () => confirm('Stop counting your Minecraft kills?') && act(async () => check(await supabase.rpc('unlink_minecraft')))
  const claim = (q: Quest) =>
    act(async () => {
      const res = check(await supabase.rpc('claim_quest', { qid: q.id })) as { credits: number }
      onCredits(res.credits)
    })

  const card = (q: Quest) => {
    const shown = q.kind === 'community' ? q.total : q.my_progress
    const pct = Math.min(100, Math.round((shown / q.goal) * 100))
    const complete = shown >= q.goal
    const canClaim = q.joined && !q.claimed && complete && (q.kind === 'solo' || q.my_progress >= 1)
    return (
      <div key={q.id} data-testid="quest" className="rounded-xl bg-side p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-xs text-muted">{q.kind === 'community' ? '🤝 Community quest' : '🎯 Daily quest'}</div>
            <h4 className="text-base font-semibold">⛏️ {q.title}</h4>
          </div>
          <div className="rounded-full bg-raised px-3 py-1 text-sm font-semibold text-amber-300">🍲 {q.reward}</div>
        </div>
        <p className="my-2 text-sm text-muted">{q.description}</p>

        <div className="mb-1 flex justify-between text-xs text-muted">
          <span>{q.kind === 'community' ? `Everyone: ${shown} / ${q.goal}` : `${shown} / ${q.goal}`}</span>
          <span>{q.kind === 'community' ? `${q.players} joined · ` : ''}{pct}%</span>
        </div>
        <div className="mb-3 h-3 overflow-hidden rounded-full bg-rail" role="progressbar" aria-valuenow={shown} aria-valuemin={0} aria-valuemax={q.goal}>
          <div className={`h-full transition-all ${complete ? 'bg-emerald-500' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
        </div>

        {!q.joined ? (
          <button className="btn" disabled={busy} onClick={() => void join(q)}>Join quest</button>
        ) : q.claimed ? (
          <p className="text-sm text-emerald-400">✅ Reward claimed. New quests in {untilReset()}.</p>
        ) : canClaim ? (
          <button className="btn" disabled={busy} onClick={() => void claim(q)}>🎁 Claim 🍲 {q.reward}</button>
        ) : q.track ? (
          <p className="text-sm text-muted" data-testid="auto-tracked">
            {mcName
              ? `⛏️ Counting automatically while you play as ${mcName}. Only kills after joining count.`
              : 'Link your Minecraft account above so your kills count.'}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">{q.kind === 'community' ? `You added ${q.my_progress}` : 'Killed one?'}</span>
            {[1, 5].map((n) => (
              <button key={n} className="btn" disabled={busy || complete} onClick={() => void log(q, n)}>+{n}</button>
            ))}
            <button className="btn-ghost" disabled={busy || q.my_progress === 0 || (q.kind === 'community' && complete)} title="Undo a mistake" onClick={() => void log(q, -1)}>−1</button>
            {q.kind === 'community' && complete && <span className="text-sm text-amber-300">Goal reached, but you haven't helped yet. Add at least 1 next time.</span>}
          </div>
        )}
      </div>
    )
  }

  const solo = (quests ?? []).filter((q) => q.kind === 'solo')
  const community = (quests ?? []).filter((q) => q.kind === 'community')

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">Quests</h3>
          <p className="text-xs text-muted">Quests reset in {untilReset()}. Minecraft quests count kills automatically once your account is linked.</p>
        </div>
        <div className="rounded-full bg-raised px-3 py-1.5 text-sm font-semibold text-amber-300">🍲 {credits?.toLocaleString() ?? '…'}</div>
      </div>
      {mcName !== undefined && quests?.some((q) => q.track) && (
        <div data-testid="mc-link" className="mb-4 rounded-xl bg-side p-4">
          {mcName ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>⛏️ Linked to Minecraft account <b>{mcName}</b>. Your kills count automatically.</span>
              <button className="link" disabled={busy} onClick={() => void unlink()}>Unlink</button>
            </div>
          ) : code ? (
            <div className="text-sm">
              <p className="mb-2">In Minecraft chat, type this (valid for 10 minutes):</p>
              <code data-testid="mc-code" className="inline-block rounded-md bg-rail px-3 py-2 text-base font-semibold select-all">!link {code}</code>
              <p className="mt-2 text-xs text-muted">This page updates by itself once the server sees it (about 30 seconds). Anyone can see chat, so don't share the code before using it.</p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>Link your Minecraft account so kills are counted for you.</span>
              <button className="btn" disabled={busy} onClick={() => void makeCode()}>Link Minecraft</button>
            </div>
          )}
        </div>
      )}
      {error && <p role="alert" className="mb-3 text-sm text-red-400">Could not load quests: {error}. Did you run migration-010 and migration-011 in Supabase?</p>}
      {!quests && !error && <p className="text-sm text-muted">Loading…</p>}
      {solo.length > 0 && <h4 className="heading mb-2">Your quests</h4>}
      <div className="mb-5 grid gap-3 md:grid-cols-2">{solo.map(card)}</div>
      {community.length > 0 && <h4 className="heading mb-2">Community quest</h4>}
      <div className="grid gap-3 md:grid-cols-2">{community.map(card)}</div>
    </div>
  )
}
