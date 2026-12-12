// Everything you can buy in the Shop is drawn here.
// TO ADD AN ITEM: (1) add an entry below with a new id, (2) add a matching row to
// shop_items in Supabase (see the catalog at the bottom of migration-003-shop-profiles.sql).
import type { CSSProperties, ReactNode } from 'react'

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

export function ProfileEffect({ id }: { id: string | null | undefined }) {
  const cfg = id ? EFFECTS[id] : undefined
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
export function Frame({ id, children, className = '' }: { id: string | null | undefined; children: ReactNode; className?: string }) {
  const frame = id ? FRAMES[id] : undefined
  return (
    <div className={`h-anim rounded-2xl ${className}`} style={frame ? { padding: 3, ...frame.style } : { padding: 1, background: 'var(--color-line)' }}>
      {children}
    </div>
  )
}

export const cosmeticName = (kind: CosmeticKind, id: string) =>
  (kind === 'decoration' ? DECORATIONS[id]?.name : kind === 'effect' ? EFFECTS[id]?.name : FRAMES[id]?.name) ?? id

export const hasDefinition = (kind: CosmeticKind, id: string) =>
  kind === 'decoration' ? id in DECORATIONS : kind === 'effect' ? id in EFFECTS : id in FRAMES
