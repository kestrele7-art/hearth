import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { check, errorText } from '../lib/util'
import type { Channel, Conversation, Friendship, Profile, Server, VoiceParticipant } from '../lib/types'
import { useLive } from './useLive'

const PROFILE = 'id, username, avatar_path, equipped_decoration'

/** Loads data, and reloads it when key changes or reload() is called. */
function useLoad<T>(key: string | null, empty: T, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string | null; data: T; error: string }>({ key: null, data: empty, error: '' })
  const latest = useRef({ key, load, seq: 0, pending: Promise.resolve() })
  latest.current.key = key
  latest.current.load = load

  // Resolves only once the newest data is in, even if another reload overtook this one.
  const reload = useCallback((): Promise<void> => {
    const { key, load } = latest.current
    if (!key) return Promise.resolve()
    const seq = ++latest.current.seq
    const run = async () => {
      try {
        const data = await load()
        if (seq === latest.current.seq) return setState({ key, data, error: '' })
      } catch (e) {
        if (seq === latest.current.seq) return setState((s) => ({ ...s, key, error: errorText(e) }))
      }
      await latest.current.pending
    }
    return (latest.current.pending = run())
  }, [])

  useEffect(() => {
    void reload()
  }, [key, reload])

  const fresh = state.key === key
  return { data: fresh ? state.data : empty, error: fresh ? state.error : '', loaded: fresh, reload }
}

/** Your servers, friends and private conversations. */
export function useMyData(userId: string, onDm: (conversationId: string, authorId: string) => void) {
  const profile = useLoad<Profile | null>(userId, null, async () =>
    check(await supabase.from('profiles').select(PROFILE).eq('id', userId).single()),
  )
  const servers = useLoad<Server[]>(userId, [], async () =>
    check(await supabase.from('servers').select('id, name, owner_id, icon_path, banner_path').order('created_at')),
  )
  const friends = useLoad<Friendship[]>(userId, [], async () => {
    const rows = check(
      await supabase
        .from('friendships')
        .select(`id, requester_id, addressee_id, status, requester:profiles!friendships_requester_id_fkey(${PROFILE}), addressee:profiles!friendships_addressee_id_fkey(${PROFILE})`),
    ) as any[]
    return rows.map((r) => ({ ...r, other: r.requester_id === userId ? r.addressee : r.requester }))
  })
  const conversations = useLoad<Conversation[]>(userId, [], async () => {
    const rows = check(
      await supabase
        .from('dm_conversations')
        .select(`id, user_a, a:profiles!dm_conversations_user_a_fkey(${PROFILE}), b:profiles!dm_conversations_user_b_fkey(${PROFILE})`)
        .order('created_at', { ascending: false }),
    ) as any[]
    return rows.map((r) => ({ id: r.id, other: r.user_a === userId ? r.b : r.a }))
  })

  useLive(`user:${userId}`, ({ event, payload }) => {
    if (event === 'resync') {
      void servers.reload()
      void friends.reload()
      void conversations.reload()
    }
    if (event === 'servers') void servers.reload()
    if (event === 'friends') void friends.reload()
    if (event === 'conversations') void conversations.reload()
    if (event === 'dm' && payload.op === 'INSERT') onDm(payload.conversation_id, payload.author_id)
  })

  return { profile, servers, friends, conversations }
}

export interface Member extends Profile { owner: boolean }

/** Channels, members and voice participants of the open server. */
export function useServerData(server: Server | null, onServerChanged: () => void) {
  const id = server?.id ?? null
  const channels = useLoad<Channel[]>(id, [], async () =>
    check(await supabase.from('channels').select('id, server_id, name, type').eq('server_id', id!).order('created_at')),
  )
  const members = useLoad<Member[]>(id, [], async () => {
    const rows = check(
      await supabase.from('server_members').select(`user_id, profile:profiles(${PROFILE})`).eq('server_id', id!).order('joined_at'),
    ) as any[]
    return rows.map((r) => ({ ...r.profile, owner: r.user_id === server!.owner_id }))
  })
  const voice = useLoad<VoiceParticipant[]>(id, [], async () =>
    check(
      await supabase
        .from('voice_participants')
        .select('user_id, channel_id, server_id, session_id, muted')
        .eq('server_id', id!)
        // Hide people whose connection died without leaving.
        .gt('last_seen', new Date(Date.now() - 45_000).toISOString()),
    ),
  )

  useLive(id && `server:${id}`, ({ event }) => {
    const all = event === 'resync'
    if (all || event === 'channels') void channels.reload()
    if (all || event === 'members') void members.reload()
    if (all || event === 'voice') void voice.reload()
    if (all || event === 'servers') onServerChanged()
  })

  // Catches dropped connections and heartbeats that stopped.
  useEffect(() => {
    if (!id) return
    const timer = setInterval(() => void voice.reload(), 15_000)
    return () => clearInterval(timer)
  }, [id, voice.reload])

  return { channels, members, voice }
}

/** Sends "I'm online" every 30s and returns the ids of people you know who are online. */
export function useOnline(userId: string) {
  const [online, setOnline] = useState<Set<string>>(new Set([userId]))
  useEffect(() => {
    let stopped = false
    const tick = async () => {
      await supabase.rpc('heartbeat')
      const { data, error } = await supabase.rpc('online_user_ids')
      if (!stopped && !error) setOnline(new Set([userId, ...(data as string[])]))
    }
    void tick()
    const timer = setInterval(tick, 30_000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [userId])
  return online
}
