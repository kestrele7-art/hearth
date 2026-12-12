import type { ReactNode } from 'react'
import { avatarUrl } from '../lib/util'
import { DECORATIONS } from '../lib/cosmetics'
import type { Profile } from '../lib/types'

/** `speaking` draws the orange ring around the picture, like Discord. */
export function Avatar({ user, size = 32, online, speaking, decoration }: { user: Profile | null | undefined; size?: number; online?: boolean; speaking?: boolean; decoration?: string | null }) {
  const deco = decoration === undefined ? user?.equipped_decoration : decoration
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
      {deco && DECORATIONS[deco]?.draw(size)}
      {online !== undefined && (
        <span title={online ? 'Online' : 'Offline'} className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-side ${online ? 'bg-emerald-500' : 'bg-zinc-500'}`} />
      )}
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
