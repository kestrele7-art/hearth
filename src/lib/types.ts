export interface Profile {
  id: string
  username: string
  avatar_path: string | null
  equipped_decoration?: string | null
}
/** Everything shown on a profile card. */
export interface FullProfile extends Profile {
  bio: string | null
  pronouns: string | null
  banner_color: string | null
  favorite_game: string | null
  games: string[]
  equipped_effect: string | null
  equipped_frame: string | null
  created_at: string
}
export type Status = 'online' | 'idle' | 'dnd' | 'invisible'
/** What you see next to a person: their status, or offline. */
export type Shown = 'online' | 'idle' | 'dnd' | 'offline'
export type Visibility = 'public' | 'friends' | 'private'
/** The look of a community-made item (checked again by the database). */
export interface ItemConfig {
  colors: string[]
  anim?: string
  emoji?: string
  mode?: string
  /** Uploaded art (decorations, effects and frames): a path in the public 'decoration-art' bucket. */
  image?: string
  /** How wide the art canvas is compared to the profile picture (1 to 2). Decorations only. */
  scale?: number
  /** Moves decoration art right (+x) / down (+y) by this fraction of the picture's width (-0.5 to 0.5). */
  x?: number
  y?: number
}
export interface ShopItem {
  id: string
  kind: 'decoration' | 'effect' | 'frame'
  name: string
  price: number
  // Only present on community items:
  creator_id?: string | null
  visibility?: Visibility
  config?: ItemConfig | null
  active?: boolean
  created_at?: string
  creator?: { username: string } | null
}
export interface Server { id: string; name: string; owner_id: string; icon_path: string | null; banner_path: string | null }
export interface Channel { id: string; server_id: string; name: string; type: 'text' | 'voice' }
export interface Message {
  id: string
  author_id: string
  content: string
  image_path: string | null
  created_at: string
  edited_at: string | null
  author: Profile | null
}
export interface Friendship {
  id: string
  requester_id: string
  addressee_id: string
  status: 'pending' | 'accepted'
  other: Profile
}
export interface Conversation { id: string; other: Profile }
export interface VoiceParticipant {
  user_id: string
  channel_id: string
  server_id: string
  session_id: string
  muted: boolean
}
