import type { ReactNode } from 'react'
import { avatarUrl } from '../lib/util'
import { drawDecoration, useCosmetic } from '../lib/cosmetics'
import type { Profile, Shown } from '../lib/types'

export const STATUS_LABEL: Record<Shown | 'invisible', string> = { online: 'Online', idle: 'Idle', dnd: 'Do Not Disturb', offline: 'Offline', invisible: 'Invisible' }
const DOT: Record<Shown | 'invisible', string> = { online: 'bg-emerald-500', idle: 'bg-amber-400', dnd: 'bg-red-500', offline: 'bg-zinc-500', invisible: 'bg-zinc-500' }

/** The little colored dot: green online, yellow idle, red (with a bar) do not disturb, grey offline. */
export function StatusDot({ status, className = '' }: { status: Shown | 'invisible'; className?: string }) {
  return (
    <span title={STATUS_LABEL[status]} className={`flex h-3 w-3 items-center justify-center rounded-full border-2 border-side ${DOT[status]} ${className}`}>
      {status === 'dnd' && <span className="h-[2px] w-1.5 rounded-full bg-side" />}
    </span>
  )
}

/** `speaking` draws the orange ring around the picture, like Discord. */
export function Avatar({ user, size = 32, status, speaking, decoration }: { user: Profile | null | undefined; size?: number; status?: Shown | 'invisible'; speaking?: boolean; decoration?: string | null }) {
  const deco = decoration === undefined ? user?.equipped_decoration : decoration
  useCosmetic(deco) // loads community-made decorations
  const url = avatarUrl(user?.avatar_path ?? null)
  return (
    <span
      data-speaking={speaking ? 'true' : undefined}
      className="relative inline-block shrink-0 rounded-full transition-[outline-color,box-shadow] duration-100"
      style={{
        width: size,
        height: size,
        outline: `2px solid ${speaking ? '#f97316' : 'transparent'}`,
        outlineOffset: 2,
        boxShadow: speaking ? '0 0 8px 1px rgba(249, 115, 22, 0.55)' : undefined,
      }}
    >
      {url ? (
        <img src={url} alt="" className="h-full w-full rounded-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-accent to-accent2 font-semibold text-white" style={{ fontSize: size * 0.42 }}>
          {(user?.username ?? '?')[0].toUpperCase()}
        </span>
      )}
      {drawDecoration(deco, size)}
      {status !== undefined && <StatusDot status={status} className="absolute -right-0.5 -bottom-0.5" />}
    </span>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={title} className="max-h-full w-full max-w-sm overflow-y-auto rounded-xl bg-main p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="link" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  )
}
