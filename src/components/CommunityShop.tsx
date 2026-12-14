import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { ART_TYPES, CREATOR_CUT_PERCENT, attempt, check, checkDecorationArt, checkEffectArt, checkFrameArt, creatorEarns, errorText } from '../lib/util'
import { ANIMS, MODES, decorationFromConfig, type CosmeticKind } from '../lib/cosmetics'
import type { ItemConfig, Profile, ShopItem, Visibility } from '../lib/types'
import { Avatar, Modal } from './ui'
import ItemPreview from './ItemPreview'

export const VISIBILITY: { value: Visibility; label: string; hint: string }[] = [
  { value: 'public', label: '🌍 Public', hint: 'Everyone can see it in the Community Shop.' },
  { value: 'friends', label: '👥 Friends only', hint: 'Only your friends can see and buy it.' },
  { value: 'private', label: '🔒 Private', hint: 'Only you can see it.' },
]
const KIND_LABEL: Record<CosmeticKind, string> = { decoration: 'Avatar Decoration', effect: 'Profile Effect', frame: 'Profile Frame' }

interface Props {
  items: ShopItem[]
  userId: string
  me: Profile | null
  credits: number | null
  owned: Set<string>
  equipped: Record<CosmeticKind, string | null>
  busy: string | null
  onBuy: (item: ShopItem) => void
  onEquip: (kind: CosmeticKind, id: string | null) => void
  onChanged: () => Promise<void> | void
}

export default function CommunityTab({ items, userId, me, credits, owned, equipped, busy, onBuy, onEquip, onChanged }: Props) {
  const [creating, setCreating] = useState(false)
  const [filter, setFilter] = useState<CosmeticKind | 'all'>('all')
  const [mineOnly, setMineOnly] = useState(false)

  const shown = items
    .filter((i) => (filter === 'all' || i.kind === filter) && (!mineOnly || i.creator_id === userId))
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))

  const setVisibility = (item: ShopItem, v: Visibility) =>
    attempt(async () => {
      check(await supabase.rpc('set_item_visibility', { item: item.id, new_visibility: v }))
      await onChanged()
    })

  const remove = (item: ShopItem) =>
    confirm(`Remove "${item.name}" from the shop? Nobody new can get it. People who already bought it keep it.`) &&
    attempt(async () => {
      check(await supabase.rpc('remove_community_item', { item: item.id }))
      await onChanged()
    })

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button className="btn" onClick={() => setCreating(true)}>➕ Create an item</button>
        <select aria-label="Filter by type" className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value as CosmeticKind | 'all')}>
          <option value="all">All types</option>
          <option value="decoration">Avatar Decorations</option>
          <option value="effect">Profile Effects</option>
          <option value="frame">Profile Frames</option>
        </select>
        <label className="flex cursor-pointer items-center gap-1.5 text-sm text-muted">
          <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> Only mine
        </label>
      </div>
      <p className="mb-3 text-sm text-muted">Made by people here. Making an item is free. Using one costs Soup credits, the price its creator picked. Creators use their own items for free and earn {CREATOR_CUT_PERCENT}% of every sale.</p>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
        {shown.map((item) => {
          const mineItem = item.creator_id === userId
          const have = owned.has(item.id)
          const on = equipped[item.kind] === item.id
          const poor = !mineItem && credits !== null && credits < item.price
          return (
            <div key={item.id} data-testid="community-item" className={`flex flex-col overflow-hidden rounded-xl bg-side ${on ? 'ring-2 ring-accent' : ''}`}>
              <div className="relative flex h-32 items-center justify-center overflow-hidden bg-rail">
                <ItemPreview kind={item.kind} id={item.id} config={item.config} me={me} />
              </div>
              <div className="flex flex-1 flex-col gap-2 p-3">
                <div>
                  <div className="truncate text-sm font-semibold" title={item.name}>{item.name}</div>
                  <div className="truncate text-xs text-muted">{KIND_LABEL[item.kind]} · by {mineItem ? 'you' : item.creator?.username ?? 'someone'}</div>
                  {!item.active && <div className="text-xs text-amber-300">Removed from shop (you still own it)</div>}
                </div>
                {have ? (
                  <button className={on ? 'btn-ghost' : 'btn'} disabled={busy !== null} onClick={() => onEquip(item.kind, on ? null : item.id)}>
                    {on ? 'Equipped ✓ (take off)' : 'Equip'}
                  </button>
                ) : (
                  <button className="btn" disabled={busy !== null || poor} title={poor ? 'Not enough Soup credits yet' : undefined} onClick={() => onBuy(item)}>
                    {mineItem ? 'Get it free' : `🍲 ${item.price}`}
                  </button>
                )}
                {mineItem && item.active && (
                  <div className="space-y-1.5 border-t border-line pt-2">
                    <select aria-label={`Privacy of ${item.name}`} className="input py-1" value={item.visibility ?? 'public'} onChange={(e) => void setVisibility(item, e.target.value as Visibility)}>
                      {VISIBILITY.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
                    </select>
                    <button className="link" onClick={() => void remove(item)}>🗑️ Remove from shop</button>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {shown.length === 0 && (
        <p className="py-8 text-center text-sm text-muted">{mineOnly ? "You haven't made anything yet." : 'Nothing here yet. Be the first to create something!'}</p>
      )}

      {creating && (
        <CreateItemDialog
          me={me}
          onClose={() => setCreating(false)}
          onDone={async () => {
            setCreating(false)
            await onChanged()
          }}
        />
      )}
    </>
  )
}

const DEFAULT_COLORS = ['#ff4fd8', '#5b8cff', '#29f0ff']

function CreateItemDialog({ me, onClose, onDone }: { me: Profile | null; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<CosmeticKind>('decoration')
  const [name, setName] = useState('')
  const [price, setPrice] = useState(50)
  const [visibility, setVisibility] = useState<Visibility>('public')
  const [colors, setColors] = useState<string[]>(DEFAULT_COLORS.slice(0, 2))
  const [anim, setAnim] = useState('spin')
  const [mode, setMode] = useState('twinkle')
  const [emoji, setEmoji] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Decorations can also be made from your own art (a PNG / GIF / WebP you drew).
  const [look, setLook] = useState<'ring' | 'art'>('ring')
  const [file, setFile] = useState<File | null>(null)
  const [fileInfo, setFileInfo] = useState<{ ext: 'png' | 'gif' | 'webp'; width: number; height: number } | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [scale, setScale] = useState(1.5)
  const [offX, setOffX] = useState(0) // art decorations: move right (+) / down (+), as a fraction of the picture's width
  const [offY, setOffY] = useState(0)
  const art = look === 'art'

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])

  const pickFile = async (f: File | undefined) => {
    if (!f) return
    setError('')
    try {
      const info = kind === 'effect' ? await checkEffectArt(f) : kind === 'frame' ? await checkFrameArt(f) : await checkDecorationArt(f)
      setFile(f)
      setFileInfo(info)
      setPreviewUrl(URL.createObjectURL(f))
    } catch (e) {
      setError(errorText(e))
    }
  }

  const changeKind = (k: CosmeticKind) => {
    setKind(k)
    setFile(null); setFileInfo(null); setPreviewUrl(null) // a file checked for one type may not fit another
    setOffX(0); setOffY(0)
    setAnim(k === 'decoration' ? 'spin' : 'flow')
    if (k === 'effect') setColors((c) => c.slice(0, 1))
    else setColors((c) => (c.length < 2 ? DEFAULT_COLORS.slice(0, 2) : c))
  }

  const cleanEmoji = [...emoji.trim()].slice(0, 8).join('')
  const round = (n: number, places = 100) => Math.round(n * places) / places
  const artExtras = (): Partial<ItemConfig> =>
    kind === 'decoration' ? { scale: round(scale), ...(offX !== 0 ? { x: round(offX, 1000) } : {}), ...(offY !== 0 ? { y: round(offY, 1000) } : {}) } : {}
  const config: ItemConfig =
    art ? { colors: [], image: previewUrl ?? '', ...artExtras() }
    : kind === 'decoration' ? { colors, anim, ...(cleanEmoji ? { emoji: cleanEmoji } : {}) }
    : kind === 'frame' ? { colors, anim }
    : { colors: colors.slice(0, 1), mode, ...(cleanEmoji ? { emoji: cleanEmoji } : {}) }

  const submit = async () => {
    setBusy(true)
    setError('')
    let uploaded: string | null = null
    try {
      let finalConfig = config
      if (art) {
        if (!file || !fileInfo || !me) throw new Error('Choose your art file first.')
        const path = `${me.id}/${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}.${fileInfo.ext}`
        const up = await supabase.storage.from('decoration-art').upload(path, file, { contentType: file.type, cacheControl: '31536000' })
        if (up.error) throw new Error(up.error.message)
        uploaded = path
        finalConfig = { colors: [], image: path, ...artExtras() }
      }
      check(await supabase.rpc('create_community_item', {
        item_kind: kind, item_name: name.trim(), item_price: price, item_visibility: visibility, item_config: finalConfig,
      }))
      onDone()
    } catch (e) {
      if (uploaded) void supabase.storage.from('decoration-art').remove([uploaded]) // don't leave an orphan file behind
      setError(errorText(e))
    }
    setBusy(false)
  }

  const setColor = (i: number, v: string) => setColors((c) => c.map((x, j) => (j === i ? v : x)))
  const maxColors = kind === 'effect' ? 1 : 4

  return (
    <Modal title="Create a community item" onClose={onClose}>
      <div className="space-y-3">
        <div className="relative flex h-32 items-center justify-center overflow-hidden rounded-xl bg-rail" aria-label="Preview">
          <ItemPreview kind={kind} config={config} me={me} />
        </div>
        <p className="text-xs text-muted">Free to make. The preview uses your profile picture.</p>

        <label className="block">
          <span className="label">Type</span>
          <select className="input" value={kind} onChange={(e) => changeKind(e.target.value as CosmeticKind)}>
            <option value="decoration">Avatar Decoration (a ring around your picture)</option>
            <option value="frame">Profile Frame (a border for your card)</option>
            <option value="effect">Profile Effect (animated particles)</option>
          </select>
        </label>

        <div role="group" aria-label="How the item is made" className="grid grid-cols-2 gap-1 rounded-lg bg-rail p-1">
          <button type="button" aria-pressed={look === 'ring'} className={look === 'ring' ? 'btn' : 'btn-ghost !bg-transparent'} onClick={() => setLook('ring')}>{kind === 'frame' ? 'Colored border' : 'Colored ring'}</button>
          <button type="button" aria-pressed={look === 'art'} className={look === 'art' ? 'btn' : 'btn-ghost !bg-transparent'} onClick={() => setLook('art')}>My own art</button>
        </div>

        <label className="block">
          <span className="label">Name</span>
          <input className="input" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Cheesy Glow" />
        </label>

        {art && (
          <div className="space-y-3">
            <label className="block">
              <span className="label">Your art (PNG, GIF or WebP)</span>
              <input type="file" accept={ART_TYPES.join(',')} aria-label="Upload decoration art" className="block w-full text-xs text-muted" onChange={(e) => { void pickFile(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <p className="text-xs text-muted">
              {kind === 'effect'
                ? <>Use a <b>transparent</b> PNG, GIF or WebP, about 640×480, max 3 MB. It is stretched to cover the whole profile card, behind the text, so keep the lower part calm. Animated files keep moving.</>
                : kind === 'frame'
                ? <>Use a <b>transparent</b> PNG, GIF or WebP, max 3 MB, with the <b>middle left empty</b>. It is stretched over the whole profile card, on top, so draw your border around the edges. The card is roughly square (a bit taller when the profile has a lot on it), so a square canvas like 640×640 fits well. Animated files keep moving.</>
                : <>Draw on a <b>square transparent canvas</b>, 256 to 512 px, max 3 MB. Leave the middle empty: your profile picture shows through there, and ears, wings or tails can reach past its edge. Animated GIFs, animated PNGs and animated WebPs keep moving.</>}
            </p>
            {file && fileInfo && kind !== 'decoration' && <p className="text-xs text-muted">{file.name} · {fileInfo.width}×{fileInfo.height}</p>}
            {file && fileInfo && kind === 'decoration' && (
              <>
                <label className="block">
                  <span className="label">Canvas size vs. picture ({scale.toFixed(2)}×)</span>
                  <input type="range" min={1} max={2} step={0.05} value={scale} className="w-full" onChange={(e) => setScale(Number(e.target.value))} />
                  <span className="text-xs text-muted">{file.name} · {fileInfo.width}×{fileInfo.width}. Wider art needs a bigger number.</span>
                </label>
                <PositionPad me={me} config={config} offX={offX} offY={offY} onChange={(x, y) => { setOffX(x); setOffY(y) }} />
              </>
            )}
          </div>
        )}

        {!art && (
          <>
        <div>
          <span className="label">{kind === 'effect' ? 'Color' : 'Colors'}</span>
          <div className="flex flex-wrap items-center gap-2">
            {colors.map((c, i) => (
              <span key={i} className="flex items-center gap-1">
                <input type="color" aria-label={`Color ${i + 1}`} className="h-9 w-11 cursor-pointer rounded border border-line bg-rail" value={c} onChange={(e) => setColor(i, e.target.value)} />
                {colors.length > 1 && kind !== 'effect' && <button className="link" aria-label={`Remove color ${i + 1}`} onClick={() => setColors((x) => x.filter((_, j) => j !== i))}>✕</button>}
              </span>
            ))}
            {colors.length < maxColors && (
              <button className="btn-ghost" onClick={() => setColors((c) => [...c, DEFAULT_COLORS[c.length % 3]])}>+ Color</button>
            )}
          </div>
        </div>

        {kind === 'effect' ? (
          <label className="block">
            <span className="label">Movement</span>
            <select className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
              {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        ) : (
          <label className="block">
            <span className="label">Animation</span>
            <select className="input" value={anim} onChange={(e) => setAnim(e.target.value)}>
              {ANIMS[kind].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        )}

        {kind !== 'frame' && (
          <label className="block">
            <span className="label">{kind === 'decoration' ? 'Corner badge (optional emoji)' : 'Particle emoji (optional, otherwise dots)'}</span>
            <input className="input" value={emoji} onChange={(e) => setEmoji(e.target.value)} placeholder="🧀" />
          </label>
        )}

          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">Price (🍲 0 to 500)</span>
            <input className="input" type="number" min={0} max={500} value={price} onChange={(e) => setPrice(Math.max(0, Math.min(500, Math.floor(Number(e.target.value) || 0))))} />
            <span className="mt-1 block text-xs text-muted">You earn 🍲 {creatorEarns(price)} per sale</span>
          </label>
          <label className="block">
            <span className="label">Who can see it</span>
            <select className="input" value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)}>
              {VISIBILITY.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </label>
        </div>
        <p className="text-xs text-muted">{VISIBILITY.find((v) => v.value === visibility)!.hint} You can change this or remove it later. You pay Soup credits to use your own item, too.</p>

        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button className="btn w-full" disabled={busy || name.trim().length < 2 || (art && !file)} onClick={() => void submit()}>Publish to Community Shop</button>
      </div>
    </Modal>
  )
}

const clampOff = (n: number) => Math.min(0.5, Math.max(-0.5, n))

/**
 * Lets the creator move a decoration's art so it sits exactly on the profile picture:
 * drag it, nudge it with the arrows, or type exact numbers. The dotted cross marks the picture's center.
 */
function PositionPad({ me, config, offX, offY, onChange }: { me: Profile | null; config: ItemConfig; offX: number; offY: number; onChange: (x: number, y: number) => void }) {
  const AV = 96 // picture size in this pad, in pixels
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)
  const set = (x: number, y: number) => onChange(Math.round(clampOff(x) * 1000) / 1000, Math.round(clampOff(y) * 1000) / 1000)
  const nudge = (dx: number, dy: number) => set(offX + dx, offY + dy)
  const STEP = 0.01 // 1% of the picture's width = about one pixel here

  return (
    <div className="space-y-2">
      <span className="label">Position (drag the art, or use the arrows)</span>
      <div
        role="img"
        aria-label="Position preview. Drag to move the art."
        className="relative mx-auto flex h-60 w-60 cursor-grab touch-none items-center justify-center overflow-hidden rounded-xl bg-rail active:cursor-grabbing"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { px: e.clientX, py: e.clientY, x: offX, y: offY }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (d) set(d.x + (e.clientX - d.px) / AV, d.y + (e.clientY - d.py) / AV)
        }}
        onPointerUp={() => { drag.current = null }}
        onPointerCancel={() => { drag.current = null }}
      >
        <span className="relative inline-block" style={{ width: AV, height: AV }}>
          <Avatar user={me} size={AV} decoration={null} />
          <span className="pointer-events-none absolute inset-0">{decorationFromConfig(config, AV)}</span>
        </span>
        <span aria-hidden className="pointer-events-none absolute left-0 right-0 top-1/2 border-t border-dashed border-white/40" />
        <span aria-hidden className="pointer-events-none absolute bottom-0 top-0 left-1/2 border-l border-dashed border-white/40" />
      </div>
      <div className="grid grid-cols-[auto_1fr_1fr] items-center gap-2">
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="Nudge the art">
          <span />
          <button type="button" className="btn-ghost !px-2" aria-label="Move up" onClick={() => nudge(0, -STEP)}>▲</button>
          <span />
          <button type="button" className="btn-ghost !px-2" aria-label="Move left" onClick={() => nudge(-STEP, 0)}>◀</button>
          <button type="button" className="btn-ghost !px-2" aria-label="Center the art" title="Center" onClick={() => set(0, 0)}>●</button>
          <button type="button" className="btn-ghost !px-2" aria-label="Move right" onClick={() => nudge(STEP, 0)}>▶</button>
          <span />
          <button type="button" className="btn-ghost !px-2" aria-label="Move down" onClick={() => nudge(0, STEP)}>▼</button>
          <span />
        </div>
        <label className="block">
          <span className="label">Left / right (%)</span>
          <input className="input" type="number" step={0.5} min={-50} max={50} aria-label="Horizontal position in percent" value={Math.round(offX * 1000) / 10} onChange={(e) => set((Number(e.target.value) || 0) / 100, offY)} />
        </label>
        <label className="block">
          <span className="label">Up / down (%)</span>
          <input className="input" type="number" step={0.5} min={-50} max={50} aria-label="Vertical position in percent" value={Math.round(offY * 1000) / 10} onChange={(e) => set(offX, (Number(e.target.value) || 0) / 100)} />
        </label>
      </div>
      <p className="text-xs text-muted">Positive numbers move the art right / down. The dotted cross is the center of the picture. Press ● to reset to centered.</p>
    </div>
  )
}
