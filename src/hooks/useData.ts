import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { check, errorText } from '../lib/util'
import type { Channel, Conversation, Friendship, Profile, Server, Shown, Status, VoiceParticipant } from '../lib/types'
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

export interface VoiceRoom { channelId: string; name: string; users: Profile[] }

/**
 * Who is in a voice channel right now, in EVERY server you belong to (for the hover preview on the
 * server list). Returns serverId -> rooms that have people in them. Call reload() when a server says its voice changed.
 */
export function useVoiceOverview(userId: string, serverIds: string[]) {
  const [rooms, setRooms] = useState<Map<string, VoiceRoom[]>>(new Map())
  const key = serverIds.join()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const mine = ++seq.current
    if (!key) return setRooms(new Map())
    const { data, error } = await supabase
      .from('voice_participants')
      .select(`user_id, channel_id, server_id, profile:profiles(${PROFILE})`)
      .gt('last_seen', new Date(Date.now() - 45_000).toISOString())
    if (error || !data || mine !== seq.current) return
    const rows = data as any[]
    const channelIds = [...new Set(rows.map((r) => r.channel_id as string))]
    const names = new Map<string, string>()
    if (channelIds.length > 0) {
      const ch = await supabase.from('channels').select('id, name').in('id', channelIds)
      ;(ch.data ?? []).forEach((c: any) => names.set(c.id, c.name))
    }
    if (mine !== seq.current) return
    const byServer = new Map<string, Map<string, VoiceRoom>>()
    for (const r of rows) {
      if (!r.profile) continue
      const server = byServer.get(r.server_id) ?? new Map<string, VoiceRoom>()
      const room: VoiceRoom = server.get(r.channel_id) ?? { channelId: r.channel_id, name: names.get(r.channel_id) ?? 'Voice channel', users: [] }
      room.users.push(r.profile as Profile)
      server.set(r.channel_id, room)
      byServer.set(r.server_id, server)
    }
    setRooms(new Map([...byServer].map(([sid, m]) => [sid, [...m.values()]])))
  }, [key])

  // Servers report voice changes in bursts, so wait a moment and reload once.
  const reload = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void load(), 400)
  }, [load])

  useEffect(() => {
    void load()
    const poll = setInterval(() => void load(), 20_000)
    return () => {
      clearInterval(poll)
      clearTimeout(timer.current)
    }
  }, [load, userId])

  return { rooms, reload }
}

const IDLE_AFTER = 5 * 60_000

/**
 * Sends "I'm here" every 30s (saying Idle after 5 quiet minutes) and returns who is online
 * and with which status. Also holds YOUR chosen status (Online / Idle / Do Not Disturb / Invisible).
 */
export function usePresence(userId: string) {
  const [online, setOnline] = useState<Map<string, Shown>>(new Map())
  const [mine, setMine] = useState<Status>('online')
  const lastActive = useRef(Date.now())
  const idle = useRef(false)
  const tickRef = useRef<() => Promise<void>>(async () => {})

  useEffect(() => {
    let stopped = false
    // Your saved choice (kept on the server, so it follows you between devices).
    void supabase.from('user_status').select('status').eq('user_id', userId).maybeSingle().then(({ data }) => {
      if (!stopped && data) setMine(data.status as Status)
    })
    const tick = async () => {
      idle.current = Date.now() - lastActive.current > IDLE_AFTER
      await supabase.rpc('heartbeat', { is_idle: idle.current })
      const { data, error } = await supabase.rpc('online_statuses')
      if (stopped || error) return
      const map = new Map<string, Shown>()
      for (const r of data as { user_id: string; status: Shown }[]) map.set(r.user_id, r.status)
      setOnline(map)
    }
    tickRef.current = tick
    // Any movement counts as being here. Coming back from idle updates right away.
    const active = () => {
      lastActive.current = Date.now()
      if (idle.current) void tick()
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel'] as const
    events.forEach((e) => window.addEventListener(e, active, { passive: true }))
    void tick()
    const timer = setInterval(tick, 30_000)
    return () => {
      stopped = true
      clearInterval(timer)
      events.forEach((e) => window.removeEventListener(e, active))
    }
  }, [userId])

  const setStatus = async (status: Status) => {
    const before = mine
    setMine(status)
    const { error } = await supabase.rpc('set_status', { new_status: status })
    if (error) {
      setMine(before)
      throw new Error(error.message)
    }
    await tickRef.current()
  }

  // What YOU see next to your own name.
  const myShown: Shown | 'invisible' = mine === 'invisible' ? 'invisible' : online.get(userId) ?? (mine === 'idle' || mine === 'dnd' ? mine : 'online')
  return { online, mine, myShown, setStatus }
}

/** Servers whose notification sound you turned off. Saved on the server, so it follows you. */
export function useMutedServers(userId: string) {
  const [muted, setMuted] = useState<Set<string>>(new Set())
  useEffect(() => {
    let stopped = false
    void supabase.from('muted_servers').select('server_id').eq('user_id', userId).then(({ data }) => {
      if (!stopped && data) setMuted(new Set(data.map((r) => r.server_id as string)))
    })
    return () => {
      stopped = true
    }
  }, [userId])

  const setServerMuted = async (serverId: string, mute: boolean) => {
    const res = mute
      ? await supabase.from('muted_servers').insert({ user_id: userId, server_id: serverId })
      : await supabase.from('muted_servers').delete().eq('user_id', userId).eq('server_id', serverId)
    // 23505 = it was already muted, which is fine.
    if (res.error && res.error.code !== '23505') throw new Error(res.error.message)
    setMuted((old) => {
      const next = new Set(old)
      if (mute) next.add(serverId)
      else next.delete(serverId)
      return next
    })
  }
  return { muted, setServerMuted }
}
