// Everything you can buy in the Shop is drawn here.
// TO ADD AN ITEM: (1) add an entry below with a new id, (2) add a matching row to
// shop_items in Supabase (see the catalog at the bottom of migration-003-shop-profiles.sql).
import { useEffect, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { supabase } from './supabase'
import type { ItemConfig } from './types'
import { decorationArtUrl } from './util'

export type CosmeticKind = 'decoration' | 'effect' | 'frame'

// ---------------------------------------------------------------- Decorations
// Drawn around a profile picture. `size` is the avatar's width in pixels.
const ring = (size: number, background: string, thickness: number, extra?: CSSProperties) => {
  const pad = Math.max(3, Math.round(size * 0.1))
  const mask = `radial-gradient(farthest-side, transparent calc(100% - ${thickness}px), #000 calc(100% - ${thickness - 0.5}px))`
  return (
    <span
      aria-hidden
      className="h-anim pointer-events-none absolute"
      style={{ inset: -pad, borderRadius: '50%', background, WebkitMask: mask, mask, ...extra }}
    />
  )
}

export const DECORATIONS: Record<string, { name: string; draw: (size: number) => ReactNode }> = {
  gold_ring: {
    name: 'Golden Ring',
    draw: (s) => ring(s, 'conic-gradient(from 30deg, #fde68a, #f59e0b, #fef3c7, #d97706, #fde68a)', Math.max(2, s * 0.07)),
  },
  neon_spin: {
    name: 'Neon Spin',
    draw: (s) => ring(s, 'conic-gradient(#ff4fd8, #5b8cff, #29f0ff, #ff4fd8)', Math.max(2, s * 0.08), { animation: 'h-spin 3s linear infinite' }),
  },
  ember_ring: {
    name: 'Ember Ring',
    draw: (s) => ring(s, 'conic-gradient(#ff3b1f, #ff9a1f, #ffd34d, #ff3b1f)', Math.max(2, s * 0.08), {
      animation: 'h-spin 5s linear infinite, h-pulse 1.4s ease-in-out infinite',
      filter: 'drop-shadow(0 0 4px rgba(255,120,30,.8))',
    }),
  },
  halo: {
    name: 'Halo',
    draw: (s) => (
      <span
        aria-hidden
        className="pointer-events-none absolute"
        style={{
          left: '14%', width: '72%', top: -s * 0.3, height: s * 0.24, borderRadius: '50%',
          border: `${Math.max(2, s * 0.06)}px solid #fcd34d`, boxShadow: '0 0 8px 1px rgba(252,211,77,.8)',
        }}
      />
    ),
  },
  cat_ears: {
    name: 'Cat Ears',
    draw: (s) => (
      <svg aria-hidden className="pointer-events-none absolute" style={{ left: -s * 0.02, top: -s * 0.2, width: s * 1.04, height: s * 0.4 }} viewBox="0 0 104 40">
        <polygon points="6,38 14,2 38,22" fill="#f472b6" stroke="#be185d" strokeWidth="2" strokeLinejoin="round" />
        <polygon points="98,38 90,2 66,22" fill="#f472b6" stroke="#be185d" strokeWidth="2" strokeLinejoin="round" />
        <polygon points="14,26 16,12 28,22" fill="#fbcfe8" />
        <polygon points="90,26 88,12 76,22" fill="#fbcfe8" />
      </svg>
    ),
  },
  soup_bowl: {
    name: 'Soup Badge',
    draw: (s) => (
      <span aria-hidden className="pointer-events-none absolute leading-none" style={{ right: -s * 0.18, bottom: -s * 0.18, fontSize: Math.max(10, s * 0.46), filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.6))' }}>
        🍲
      </span>
    ),
  },
}

// -------------------------------------------------------------------- Effects
// Animated overlays for the profile card. Add a new one by adding a config here.
interface Particles {
  name: string
  mode: 'fall' | 'rise' | 'twinkle'
  count: number
  glyph?: string // an emoji/character, or...
  dot?: string // ...a coloured dot
  size: [number, number]
  seconds: [number, number]
}

export const EFFECTS: Record<string, Particles> = {
  sparkles: { name: 'Sparkles', mode: 'twinkle', count: 16, glyph: '✨', size: [10, 20], seconds: [2, 4] },
  snowfall: { name: 'Snowfall', mode: 'fall', count: 22, glyph: '❄', size: [8, 18], seconds: [5, 9] },
  steam: { name: 'Soup Steam', mode: 'rise', count: 14, dot: 'rgba(255,255,255,.28)', size: [14, 34], seconds: [4, 8] },
  embers: { name: 'Rising Embers', mode: 'rise', count: 22, dot: '#ff8a1f', size: [3, 7], seconds: [3, 6] },
}

// Same numbers every time, so the effect doesn't jump around when the card re-renders.
const rnd = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453
  return x - Math.floor(x)
}

/** A profile effect made from uploaded art (e.g. an animated aurora). Covers the whole card, behind the text. */
function ArtEffect({ image }: { image: string }) {
  const src = image.startsWith('blob:') ? image : decorationArtUrl(image) // blob: = preview before upload
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <img alt="" src={src} draggable={false} className="h-full w-full select-none object-cover" style={{ objectPosition: 'center top' }} />
    </div>
  )
}

export function ProfileEffect({ id, config }: { id?: string | null; config?: ItemConfig | null }) {
  const def = useCosmetic(id)
  const raw = config ?? (def?.kind === 'effect' ? def.config : undefined)
  if (raw && raw.image !== undefined) return raw.image ? <ArtEffect image={raw.image} /> : null // '' = nothing chosen yet
  const cfg = config ? effectFromConfig(config) : id ? EFFECTS[id] ?? (def?.kind === 'effect' ? effectFromConfig(def.config) : undefined) : undefined
  if (!cfg) return null
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: cfg.count }, (_, i) => {
        const size = cfg.size[0] + rnd(i, 1) * (cfg.size[1] - cfg.size[0])
        const secs = cfg.seconds[0] + rnd(i, 2) * (cfg.seconds[1] - cfg.seconds[0])
        const style: CSSProperties = {
          position: 'absolute',
          left: `${rnd(i, 3) * 96}%`,
          fontSize: size,
          lineHeight: 1,
          animationDuration: `${secs}s`,
          animationDelay: `-${rnd(i, 4) * secs}s`,
          animationIterationCount: 'infinite',
          animationTimingFunction: cfg.mode === 'twinkle' ? 'ease-in-out' : 'linear',
          animationName: `h-${cfg.mode}`,
          ...(cfg.mode === 'rise' ? { bottom: -40 } : cfg.mode === 'fall' ? { top: -30 } : { top: `${rnd(i, 5) * 92}%` }),
          ...(cfg.dot ? { width: size, height: size, borderRadius: '50%', background: cfg.dot, filter: cfg.mode === 'rise' && size < 10 ? 'drop-shadow(0 0 3px #ff6a00)' : undefined } : {}),
        }
        return <span key={i} className="h-anim" style={style}>{cfg.glyph}</span>
      })}
    </div>
  )
}

// --------------------------------------------------------------------- Frames
// The border around the whole profile card.
export const FRAMES: Record<string, { name: string; style: CSSProperties }> = {
  gold_trim: { name: 'Gold Trim', style: { background: 'linear-gradient(135deg,#fde68a,#d97706,#fef3c7,#b45309)', boxShadow: '0 0 14px rgba(245,158,11,.35)' } },
  frost: { name: 'Frost', style: { background: 'linear-gradient(135deg,#e0f2fe,#7dd3fc,#f0f9ff,#38bdf8)', boxShadow: '0 0 16px rgba(125,211,252,.45)' } },
  neon_pink: { name: 'Neon Pink', style: { background: 'linear-gradient(135deg,#ff4fd8,#8b5cf6,#ff4fd8)', boxShadow: '0 0 18px rgba(255,79,216,.55)' } },
  ember_glow: { name: 'Ember Glow', style: { background: 'linear-gradient(135deg,#ff3b1f,#ff9a1f,#ffd34d,#ff3b1f)', boxShadow: '0 0 18px rgba(255,120,30,.55)' } },
  aurora: {
    name: 'Aurora',
    style: { background: 'linear-gradient(120deg,#34d399,#22d3ee,#a78bfa,#f472b6,#34d399)', backgroundSize: '300% 100%', animation: 'h-aurora 6s linear infinite', boxShadow: '0 0 18px rgba(34,211,238,.45)' },
  },
}

/** Wraps a card in the chosen frame (or a plain thin border if none). */
export function Frame({ id, config, children, className = '' }: { id?: string | null; config?: ItemConfig | null; children: ReactNode; className?: string }) {
  const def = useCosmetic(id)
  const raw = config ?? (def?.kind === 'frame' ? def.config : undefined)
  if (raw && raw.image !== undefined) {
    // A frame made from uploaded art: the picture is drawn over the whole card, on top of the content.
    // While nothing is chosen yet ('') we show the plain border.
    if (raw.image) {
      const src = raw.image.startsWith('blob:') ? raw.image : decorationArtUrl(raw.image) // blob: = preview before upload
      return (
        <div className={`relative rounded-2xl ${className}`}>
          {children}
          <img
            aria-hidden
            alt=""
            src={src}
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full select-none"
            style={{ objectFit: 'fill' }}
          />
        </div>
      )
    }
  }
  const style = config ? frameFromConfig(config) : id ? FRAMES[id]?.style ?? (def?.kind === 'frame' ? frameFromConfig(def.config) : undefined) : undefined
  return (
    <div className={`h-anim rounded-2xl ${className}`} style={style ? { padding: 3, ...style } : { padding: 1, background: 'var(--color-line)' }}>
      {children}
    </div>
  )
}

export const cosmeticName = (kind: CosmeticKind, id: string) =>
  (kind === 'decoration' ? DECORATIONS[id]?.name : kind === 'effect' ? EFFECTS[id]?.name : FRAMES[id]?.name) ?? community.get(id)?.name ?? id

export const hasDefinition = (kind: CosmeticKind, id: string) =>
  kind === 'decoration' ? id in DECORATIONS : kind === 'effect' ? id in EFFECTS : id in FRAMES

// ------------------------------------------------------------ Community items
// Items made by users are stored as a small "recipe" (colors, animation, an emoji).
// These functions turn a recipe into the same kind of drawing the built-in items use.
export const ANIMS = {
  decoration: [['none', 'Still'], ['spin', 'Spinning'], ['pulse', 'Pulsing']],
  frame: [['none', 'Still'], ['flow', 'Flowing colors']],
} as const
export const MODES = [['twinkle', 'Twinkle'], ['fall', 'Falling'], ['rise', 'Rising']] as const

// A gradient needs at least two colors, so a single color is doubled.
const palette = (c: ItemConfig) => (c.colors.length === 1 ? [c.colors[0], c.colors[0]] : c.colors)

/**
 * A decoration made from uploaded art. The art canvas is centered on the profile picture and is
 * `scale` times as wide as it, so ears, wings, tails and so on can stick out past the edge.
 */
function artDecoration(c: ItemConfig, s: number): ReactNode {
  const src = c.image!.startsWith('blob:') ? c.image! : decorationArtUrl(c.image!) // blob: = preview before upload
  const size = s * Math.min(2, Math.max(1, c.scale ?? 1.5))
  // x / y nudge the art from the center, as a fraction of the picture's width (right / down = positive).
  const dx = s * Math.min(0.5, Math.max(-0.5, c.x ?? 0))
  const dy = s * Math.min(0.5, Math.max(-0.5, c.y ?? 0))
  return (
    <img
      aria-hidden
      alt=""
      src={src}
      draggable={false}
      className="pointer-events-none absolute max-w-none select-none"
      style={{ width: size, height: size, left: '50%', top: '50%', transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))` }}
    />
  )
}

export function decorationFromConfig(c: ItemConfig, s: number): ReactNode {
  if (c.image !== undefined) return c.image ? artDecoration(c, s) : null // '' = art mode, nothing chosen yet
  const colors = palette(c)
  const spin = c.anim === 'spin'
  const pulse = c.anim === 'pulse'
  return (
    <>
      {ring(s, `conic-gradient(from 30deg, ${[...colors, colors[0]].join(', ')})`, Math.max(2, s * 0.08), {
        animation: spin ? 'h-spin 3s linear infinite' : pulse ? 'h-pulse 1.4s ease-in-out infinite' : undefined,
        filter: `drop-shadow(0 0 3px ${colors[0]}99)`,
      })}
      {c.emoji && (
        <span aria-hidden className="pointer-events-none absolute leading-none" style={{ right: -s * 0.18, bottom: -s * 0.18, fontSize: Math.max(10, s * 0.46), filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.6))' }}>
          {c.emoji}
        </span>
      )}
    </>
  )
}

export function frameFromConfig(c: ItemConfig): CSSProperties {
  if (c.colors.length === 0) return { background: 'var(--color-line)' } // art frame with no file yet
  const colors = palette(c)
  const flow = c.anim === 'flow'
  return {
    background: `linear-gradient(${flow ? '120deg' : '135deg'}, ${[...colors, ...(flow ? [colors[0]] : [])].join(', ')})`,
    ...(flow ? { backgroundSize: '300% 100%', animation: 'h-aurora 6s linear infinite' } : {}),
    boxShadow: `0 0 16px ${colors[0]}80`,
  }
}

export function effectFromConfig(c: ItemConfig): Particles {
  const mode = (c.mode as Particles['mode']) ?? 'twinkle'
  return c.emoji
    ? { name: '', mode, count: 18, glyph: c.emoji, size: [10, 20], seconds: [3, 7] }
    : { name: '', mode, count: 20, dot: c.colors[0], size: mode === 'rise' ? [3, 8] : [4, 10], seconds: [3, 7] }
}

export interface CommunityDef { id: string; kind: CosmeticKind; name: string; config: ItemConfig }

// A small shared notebook of every community item this browser has heard of, so
// avatars and profile cards can draw other people's items.
const community = new Map<string, CommunityDef>()
const asked = new Set<string>()
const waiting = new Set<string>()
let version = 0
const listeners = new Set<() => void>()
const bump = () => {
  version++
  listeners.forEach((l) => l())
}

export function registerCommunityItems(list: CommunityDef[]) {
  let changed = false
  for (const d of list) {
    asked.add(d.id)
    if (!d.config) continue
    const old = community.get(d.id)
    if (!old || old.name !== d.name || JSON.stringify(old.config) !== JSON.stringify(d.config)) {
      community.set(d.id, d)
      changed = true
    }
  }
  if (changed) bump()
}

let timer: ReturnType<typeof setTimeout> | undefined
function flush() {
  clearTimeout(timer)
  // Wait a moment so a whole chat of avatars becomes ONE request.
  timer = setTimeout(async () => {
    const ids = [...waiting].slice(0, 60)
    ids.forEach((i) => waiting.delete(i))
    if (ids.length) {
      const { data } = await supabase.rpc('item_defs', { ids })
      if (data) registerCommunityItems(data as CommunityDef[])
    }
    if (waiting.size) flush() // more were waiting than fit in one request
  }, 40)
}
function request(id: string) {
  if (asked.has(id)) return
  asked.add(id)
  waiting.add(id)
  flush()
}

/** Subscribes to the notebook; fetches the item's recipe if it is a community item we haven't seen. */
export function useCosmetic(id: string | null | undefined): CommunityDef | undefined {
  useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => version)
  useEffect(() => {
    if (id && id.startsWith('c_') && !community.has(id)) request(id)
  }, [id])
  return id ? community.get(id) : undefined
}

/** What to draw around an avatar for this item id (built-in or community). */
export function drawDecoration(id: string | null | undefined, size: number): ReactNode {
  if (!id) return null
  const builtIn = DECORATIONS[id]
  if (builtIn) return builtIn.draw(size)
  const def = community.get(id)
  return def?.kind === 'decoration' ? decorationFromConfig(def.config, size) : null
}
