import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { attempt, check, errorText } from '../lib/util'
import { Frame, ProfileEffect, cosmeticName, useCosmetic } from '../lib/cosmetics'
import type { FullProfile, Profile, Shown } from '../lib/types'
import { Avatar } from './ui'
import Badges from './Badges'

const DEFAULT_BANNER = '#6d5dfc'
const FULL = 'id, username, avatar_path, bio, pronouns, banner_color, favorite_game, games, equipped_decoration, equipped_effect, equipped_frame, created_at'

/** A user's profile card. Your own card has an "Edit profile" button. */
export default function ProfileDialog({ userId, me, online, myShown, onClose, onMessage, onSaved, onOpenShop }: {
  userId: string
  me: string
  online: Map<string, Shown>
  /** your own status, which can be Invisible */
  myShown?: Shown | 'invisible'
  onClose: () => void
  onMessage: (user: Profile) => void
  onSaved: () => void
  onOpenShop: () => void
}) {
  const [profile, setProfile] = useState<FullProfile | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const mine = userId === me
  // Makes sure community-made items on this profile are loaded (so their names show too).
  useCosmetic(profile?.equipped_decoration)
  useCosmetic(profile?.equipped_effect)
  useCosmetic(profile?.equipped_frame)

  const load = async () => {
    const res = await supabase.from('profiles').select(FULL).eq('id', userId).single()
    if (res.error) setError(res.error.message)
    else setProfile(res.data as unknown as FullProfile)
  }
  useEffect(() => {
    void load()
  }, [userId])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="Profile" className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl">
        {error && <p role="alert" className="rounded-xl bg-main p-4 text-sm text-red-400">{error}</p>}
        {!profile && !error && <p className="rounded-xl bg-main p-4 text-sm text-muted">Loading…</p>}
        {profile && (editing ? (
          <ProfileEditor
            profile={profile}
            onCancel={() => setEditing(false)}
            onSaved={async () => {
              await load()
              onSaved()
              setEditing(false)
            }}
          />
        ) : (
          <Frame id={profile.equipped_frame}>
            <div className="relative overflow-hidden rounded-[13px] bg-side" style={profile.equipped_frame ? undefined : { borderRadius: 15 }}>
              <div className="h-28" style={{ background: profile.banner_color ?? DEFAULT_BANNER }} />
              <ProfileEffect id={profile.equipped_effect} />
              <div className="relative px-5 pb-5">
                <div className="-mt-12 flex items-end justify-between">
                  <span className="rounded-full bg-side p-1.5"><Avatar user={profile} size={80} status={mine && myShown ? myShown : online.get(profile.id) ?? 'offline'} /></span>
                  <button className="link pb-1" onClick={onClose}>Close</button>
                </div>
                <h2 className="mt-3 text-xl font-bold">{profile.username}</h2>
                {profile.pronouns && <p className="text-sm text-muted">{profile.pronouns}</p>}
                <Badges userId={profile.id} mine={mine} />

                <div className="mt-3 flex flex-wrap gap-2">
                  {mine ? (
                    <>
                      <button className="btn" onClick={() => setEditing(true)}>Edit profile</button>
                      <button className="btn-ghost" onClick={() => { onClose(); onOpenShop() }}>🛍️ Shop</button>
                    </>
                  ) : (
                    <button className="btn" onClick={() => { onClose(); onMessage(profile) }}>Message</button>
                  )}
                </div>

                <div className="mt-4 space-y-4 rounded-xl bg-main/80 p-4 backdrop-blur-sm">
                  <section>
                    <h3 className="label">About me</h3>
                    <p className="text-sm break-words whitespace-pre-wrap">{profile.bio || <span className="text-muted">No bio yet.</span>}</p>
                  </section>
                  {profile.favorite_game && (
                    <section>
                      <h3 className="label">Favorite game</h3>
                      <p className="text-sm font-medium">🎮 {profile.favorite_game}</p>
                    </section>
                  )}
                  {profile.games.length > 0 && (
                    <section>
                      <h3 className="label">Games I like</h3>
                      <div className="flex flex-wrap gap-1.5">
                        {profile.games.map((g) => <span key={g} className="rounded-full bg-raised px-2.5 py-1 text-xs">{g}</span>)}
                      </div>
                    </section>
                  )}
                  <section>
                    <h3 className="label">Member since</h3>
                    <p className="text-sm">{new Date(profile.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</p>
                  </section>
                  {mine && (profile.equipped_decoration || profile.equipped_effect || profile.equipped_frame) && (
                    <p className="text-xs text-muted">
                      Wearing: {[
                        profile.equipped_decoration && cosmeticName('decoration', profile.equipped_decoration),
                        profile.equipped_effect && cosmeticName('effect', profile.equipped_effect),
                        profile.equipped_frame && cosmeticName('frame', profile.equipped_frame),
                      ].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </Frame>
        ))}
      </div>
    </div>
  )
}

function ProfileEditor({ profile, onCancel, onSaved }: { profile: FullProfile; onCancel: () => void; onSaved: () => void }) {
  const [bio, setBio] = useState(profile.bio ?? '')
  const [pronouns, setPronouns] = useState(profile.pronouns ?? '')
  const [banner, setBanner] = useState(profile.banner_color ?? DEFAULT_BANNER)
  const [favorite, setFavorite] = useState(profile.favorite_game ?? '')
  const [games, setGames] = useState<string[]>(profile.games)
  const [newGame, setNewGame] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const addGame = () => {
    const g = newGame.trim()
    if (!g) return
    if (games.length >= 20) return setError('You can list up to 20 games.')
    if (!games.some((x) => x.toLowerCase() === g.toLowerCase())) setGames([...games, g.slice(0, 60)])
    setNewGame('')
    setError('')
  }

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      check(
        await supabase.from('profiles').update({
          bio: bio.trim() || null,
          pronouns: pronouns.trim() || null,
          banner_color: banner,
          favorite_game: favorite.trim() || null,
          games,
        }).eq('id', profile.id),
      )
      await onSaved()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4 rounded-2xl bg-main p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Edit profile</h2>
        <button className="link" onClick={onCancel}>Cancel</button>
      </div>

      <div className="overflow-hidden rounded-xl bg-side">
        <div className="h-16" style={{ background: banner }} />
        <div className="-mt-7 px-3 pb-3"><span className="inline-block rounded-full bg-side p-1"><Avatar user={profile} size={48} /></span></div>
      </div>

      <div>
        <label className="label" htmlFor="banner-color">Banner colour</label>
        <div className="flex items-center gap-3">
          <input id="banner-color" type="color" value={banner} onChange={(e) => setBanner(e.target.value)} className="h-9 w-16 cursor-pointer rounded border border-line bg-rail" />
          <span className="font-mono text-xs text-muted">{banner}</span>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="pronouns">Pronouns</label>
        <input id="pronouns" className="input" maxLength={30} value={pronouns} onChange={(e) => setPronouns(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="bio">About me ({bio.length}/300)</label>
        <textarea id="bio" className="input" rows={4} maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="favorite">Favorite game</label>
        <input id="favorite" className="input" maxLength={60} value={favorite} onChange={(e) => setFavorite(e.target.value)} />
      </div>
      <div>
        <label className="label" htmlFor="new-game">Games I like ({games.length}/20)</label>
        <div className="flex gap-2">
          <input id="new-game" className="input" maxLength={60} value={newGame} onChange={(e) => setNewGame(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addGame())} placeholder="Type a game, press Enter" />
          <button className="btn-ghost" onClick={addGame}>Add</button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {games.map((g) => (
            <button key={g} className="rounded-full bg-raised px-2.5 py-1 text-xs hover:bg-red-900/60" title="Click to remove" onClick={() => setGames(games.filter((x) => x !== g))}>{g} ✕</button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <button className="btn w-full" disabled={busy} onClick={() => void attempt(save)}>Save profile</button>
    </div>
  )
}
