import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { BADGES, BadgeIcon, type BadgeDef, type BadgeProgress } from '../lib/badges'

/** The row of badges on a profile card. On your own card you also choose which ones to show. */
export default function Badges({ userId, mine }: { userId: string; mine: boolean }) {
  const [earned, setEarned] = useState<Set<string> | null>(null)
  const [shown, setShown] = useState<string[]>([])
  const [progress, setProgress] = useState<BadgeProgress | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let stopped = false
    void (async () => {
      const [has, chosen, totals] = await Promise.all([
        supabase.rpc('profile_badges', { uid: userId }),
        supabase.from('profiles').select('shown_badges').eq('id', userId).single(),
        mine ? supabase.rpc('my_badge_progress') : null,
      ])
      if (stopped) return
      if (has.error) return setError(has.error.message)
      if (chosen.error) return setError(chosen.error.message)
      setEarned(new Set(has.data as string[]))
      setShown((chosen.data.shown_badges as string[]) ?? [])
      if (totals && !totals.error) setProgress(totals.data as BadgeProgress)
    })()
    return () => {
      stopped = true
    }
  }, [userId, mine])

  // Say why on your own profile; other people's profiles just show without badges.
  if (!earned) return mine && error ? <p role="alert" className="mt-2 text-sm text-red-400">Badges could not load: {error}</p> : null
  // Only badges still held are drawn, so a lost Soup Tycoon disappears by itself.
  const visible = BADGES.filter((b) => shown.includes(b.id) && earned.has(b.id))

  const toggle = async (id: string) => {
    setBusy(true)
    setError('')
    const next = shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id]
    const res = await supabase.from('profiles').update({ shown_badges: next }).eq('id', userId)
    if (res.error) setError(`Could not save: ${res.error.message}`)
    else setShown(next)
    setBusy(false)
  }

  const hint = (b: BadgeDef) => {
    if (!b.progress || !progress) return ''
    const { of, goal, per = 1, unit } = b.progress
    return ` ${Math.min(goal, Math.floor(progress[of] / per))} / ${goal} ${unit}.`
  }

  if (!mine && visible.length === 0) return null

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2">
        {visible.length > 0 && (
          <ul aria-label="Badges" className="flex flex-wrap gap-1.5 rounded-lg bg-rail px-2 py-1.5">
            {visible.map((b) => (
              <li key={b.id} title={`${b.name}: ${b.how}`} aria-label={b.name}><BadgeIcon badge={b} /></li>
            ))}
          </ul>
        )}
        {mine && (
          <button className="link" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? 'Done' : `Choose badges (${earned.size} of ${BADGES.length} unlocked)`}
          </button>
        )}
      </div>

      {open && (
        <ul className="mt-2 space-y-1 rounded-xl bg-main p-2">
          {BADGES.map((b) => {
            const has = earned.has(b.id)
            const on = has && shown.includes(b.id)
            return (
              <li key={b.id}>
                <button
                  className={`flex w-full items-center gap-3 rounded-lg p-2 text-left ${has ? 'cursor-pointer hover:bg-raised' : 'cursor-default'}`}
                  disabled={!has || busy} aria-pressed={on} onClick={() => void toggle(b.id)}
                >
                  <span className={has ? '' : 'opacity-30 grayscale'}><BadgeIcon badge={b} size={28} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{b.name}</span>
                    <span className="block text-xs text-muted">{b.how}{!has && hint(b)}</span>
                  </span>
                  <span className={`text-xs ${on ? 'text-emerald-400' : 'text-muted'}`}>{on ? 'On profile' : has ? 'Show' : 'Locked'}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {error && <p role="alert" className="mt-1 text-sm text-red-400">{error}</p>}
    </div>
  )
}
