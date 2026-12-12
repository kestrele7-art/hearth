import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { attempt, check } from '../lib/util'
import { DECORATIONS, EFFECTS, FRAMES, Frame, ProfileEffect, hasDefinition, type CosmeticKind } from '../lib/cosmetics'
import type { FullProfile, Profile, ShopItem } from '../lib/types'
import { Avatar } from './ui'

const TABS: { kind: CosmeticKind; label: string; blurb: string }[] = [
  { kind: 'decoration', label: 'Avatar Decorations', blurb: 'Dress up your profile picture everywhere it appears.' },
  { kind: 'effect', label: 'Profile Effects', blurb: 'Animated effects that play on your profile card.' },
  { kind: 'frame', label: 'Profile Frames', blurb: 'A fancy border around your profile card.' },
]
const EQUIPPED = { decoration: 'equipped_decoration', effect: 'equipped_effect', frame: 'equipped_frame' } as const

export default function ShopView({ userId, me, credits, onCredits, onProfileChanged }: {
  userId: string
  me: Profile | null
  credits: number | null
  onCredits: (n: number) => void
  onProfileChanged: () => void
}) {
  const [tab, setTab] = useState<CosmeticKind>('decoration')
  const [items, setItems] = useState<ShopItem[]>([])
  const [owned, setOwned] = useState<Set<string>>(new Set())
  const [equipped, setEquipped] = useState<Record<CosmeticKind, string | null>>({ decoration: null, effect: null, frame: null })
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [shop, mine, prof] = await Promise.all([
      supabase.from('shop_items').select('id, kind, name, price').eq('active', true).order('price'),
      supabase.from('user_items').select('item_id').eq('user_id', userId),
      supabase.from('profiles').select('equipped_decoration, equipped_effect, equipped_frame').eq('id', userId).single(),
    ])
    const err = shop.error ?? mine.error ?? prof.error
    if (err) return setLoadError(err.message)
    setItems((shop.data as ShopItem[]).filter((i) => hasDefinition(i.kind, i.id)))
    setOwned(new Set((mine.data ?? []).map((r) => r.item_id as string)))
    const p = prof.data as Pick<FullProfile, 'equipped_decoration' | 'equipped_effect' | 'equipped_frame'>
    setEquipped({ decoration: p.equipped_decoration ?? null, effect: p.equipped_effect, frame: p.equipped_frame })
    setLoadError('')
  }, [userId])
  useEffect(() => {
    void load()
  }, [load])

  const buy = (item: ShopItem) =>
    confirm(`Buy ${item.name} for ${item.price} Soup credits?`) &&
    attempt(async () => {
      setBusy(item.id)
      try {
        const res = check(await supabase.rpc('buy_item', { item: item.id })) as { credits: number }
        onCredits(res.credits)
        await load()
      } finally {
        setBusy(null)
      }
    })

  const equip = (kind: CosmeticKind, id: string | null) =>
    attempt(async () => {
      setBusy(id ?? kind)
      try {
        check(await supabase.rpc('equip_item', { item_kind: kind, item: id }))
        await load()
        onProfileChanged()
      } finally {
        setBusy(null)
      }
    })

  const current = TABS.find((t) => t.kind === tab)!
  const shown = items.filter((i) => i.kind === tab)

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">Shop</h3>
          <p className="text-xs text-muted">Earn 20 Soup credits every day you log in.</p>
        </div>
        <div data-testid="shop-balance" className="rounded-full bg-raised px-3 py-1.5 text-sm font-semibold text-amber-300">🍲 {credits?.toLocaleString() ?? '…'}</div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2" role="tablist">
        {TABS.map((t) => (
          <button key={t.kind} role="tab" aria-selected={tab === t.kind} onClick={() => setTab(t.kind)} className={tab === t.kind ? 'btn' : 'btn-ghost'}>{t.label}</button>
        ))}
      </div>
      <p className="mb-3 text-sm text-muted">{current.blurb}</p>
      {loadError && <p role="alert" className="mb-3 text-sm text-red-400">Could not load the shop: {loadError}. Did you run migration-003 in Supabase?</p>}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
        {equipped[tab] && (
          <button className="flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line p-3 text-sm text-muted hover:bg-raised" disabled={busy !== null} onClick={() => void equip(tab, null)}>
            <span className="text-2xl" aria-hidden>🚫</span>
            Take off current
          </button>
        )}
        {shown.map((item) => {
          const have = owned.has(item.id)
          const on = equipped[item.kind] === item.id
          const poor = credits !== null && credits < item.price
          return (
            <div key={item.id} data-testid="shop-item" className={`flex flex-col overflow-hidden rounded-xl bg-side ${on ? 'ring-2 ring-accent' : ''}`}>
              <div className="relative flex h-32 items-center justify-center overflow-hidden bg-rail">
                <Preview item={item} me={me} />
              </div>
              <div className="flex flex-1 flex-col gap-2 p-3">
                <div className="text-sm font-semibold">{item.name}</div>
                {have ? (
                  <button className={on ? 'btn-ghost' : 'btn'} disabled={busy !== null} onClick={() => void equip(item.kind, on ? null : item.id)}>
                    {on ? 'Equipped ✓ (take off)' : 'Equip'}
                  </button>
                ) : (
                  <button className="btn" disabled={busy !== null || poor} title={poor ? 'Not enough Soup credits yet' : undefined} onClick={() => void buy(item)}>
                    🍲 {item.price}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {!loadError && shown.length === 0 && <p className="py-8 text-center text-sm text-muted">Nothing here yet.</p>}
    </div>
  )
}

/** Shows what an item looks like, using your own profile picture. */
function Preview({ item, me }: { item: ShopItem; me: Profile | null }) {
  if (item.kind === 'decoration') return <Avatar user={me} size={64} decoration={item.id} />
  if (item.kind === 'effect') {
    return (
      <>
        <div className="absolute inset-0 bg-gradient-to-b from-accent/40 to-accent2/20" />
        <ProfileEffect id={item.id} />
        <Avatar user={me} size={44} decoration={null} />
      </>
    )
  }
  return (
    <Frame id={item.id} className="w-24">
      <div className="flex h-20 items-center justify-center rounded-[13px] bg-side"><Avatar user={me} size={36} decoration={null} /></div>
    </Frame>
  )
}

export const SHOP_COUNT = Object.keys(DECORATIONS).length + Object.keys(EFFECTS).length + Object.keys(FRAMES).length
