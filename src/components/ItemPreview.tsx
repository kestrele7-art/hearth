import type { ItemConfig, Profile } from '../lib/types'
import { Frame, ProfileEffect, decorationFromConfig } from '../lib/cosmetics'
import type { CosmeticKind } from '../lib/cosmetics'
import { Avatar } from './ui'

/**
 * Shows what an item looks like, using your own profile picture.
 * Give `config` to preview a community recipe (also used while creating one).
 */
export default function ItemPreview({ kind, id, config, me }: { kind: CosmeticKind; id?: string; config?: ItemConfig | null; me: Profile | null }) {
  if (kind === 'decoration') {
    if (config) {
      return (
        <span className="relative inline-block" style={{ width: 64, height: 64 }}>
          <Avatar user={me} size={64} decoration={null} />
          <span className="pointer-events-none absolute inset-0">{decorationFromConfig(config, 64)}</span>
        </span>
      )
    }
    return <Avatar user={me} size={64} decoration={id} />
  }
  if (kind === 'effect') {
    return (
      <>
        <div className="absolute inset-0 bg-gradient-to-b from-accent/40 to-accent2/20" />
        <ProfileEffect id={id} config={config} />
        <Avatar user={me} size={44} decoration={null} />
      </>
    )
  }
  return (
    <Frame id={id} config={config} className="w-24">
      <div className="flex h-20 items-center justify-center rounded-[13px] bg-side"><Avatar user={me} size={36} decoration={null} /></div>
    </Frame>
  )
}
