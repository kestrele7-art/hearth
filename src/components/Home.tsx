import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { attempt, check, serverArtUrl } from '../lib/util'
import { useMutedServers, useMyData, usePresence, useServerData, useVoiceOverview } from '../hooks/useData'
import { useLive } from '../hooks/useLive'
import { playFriendSound, playMessageSound, unlockAudioOnFirstTouch } from '../lib/sound'
import { syncPush } from '../lib/push'
import { useWallet } from '../hooks/useWallet'
import { useVoice } from '../voice/useVoice'
import type { Channel, Profile, Status } from '../lib/types'
import { Avatar, STATUS_LABEL, StatusDot } from './ui'
import { AddServerDialog, ChannelDialog, ServerDialog, SettingsDialog } from './Dialogs'
import ChatView from './ChatView'
import FriendsView from './FriendsView'
import ProfileDialog from './ProfileDialog'
import ShopView from './ShopView'
import QuestsView from './QuestsView'
import MembersSidebar from './MembersSidebar'
import ScreenStage from './ScreenStage'
import MediaStage from './MediaStage'
import { parseMediaCommand } from '../lib/media'
import { VoiceBar, VoiceChannel } from './VoicePanel'

type View = { serverId: string; channelId?: string } | { serverId: null; conversationId?: string; shop?: boolean; quests?: boolean }
type Dialog = 'add' | 'channel' | 'server' | 'settings' | null

const STATUS_CHOICES: { value: Status; label: string; hint: string }[] = [
  { value: 'online', label: 'Online', hint: 'Shows Idle by itself when you step away.' },
  { value: 'idle', label: 'Idle', hint: 'Show a yellow dot.' },
  { value: 'dnd', label: 'Do Not Disturb', hint: 'No message sounds at all.' },
  { value: 'invisible', label: 'Invisible', hint: 'Appear offline to everyone.' },
]

/** Listens to one server for new messages (so you hear a ding even if you are in another channel). */
function ServerWatcher({ serverId, onMessage, onVoice }: { serverId: string; onMessage: (serverId: string, payload: Record<string, any>) => void; onVoice: () => void }) {
  useLive(`server:${serverId}`, ({ event, payload }) => {
    if (event === 'message' && payload.op === 'INSERT') onMessage(serverId, payload)
    if (event === 'voice') onVoice()
  })
  return null
}

export default function Home({ userId }: { userId: string }) {
  const [view, setView] = useState<View>({ serverId: null })
  const [dialog, setDialog] = useState<Dialog>(null)
  const [drawer, setDrawer] = useState<'nav' | 'members' | null>(null) // small screens
  const [profileId, setProfileId] = useState<string | null>(null)
  const [unread, setUnread] = useState<Set<string>>(new Set())
  const [statusMenu, setStatusMenu] = useState(false)
  /** The server whose icon you are pointing at, and where to draw its preview. */
  const [tip, setTip] = useState<{ serverId: string; top: number; left: number } | null>(null)
  const viewRef = useRef(view)
  viewRef.current = view

  const presence = usePresence(userId)
  const online = presence.online
  const { muted, setServerMuted } = useMutedServers(userId)
  const mineRef = useRef(presence.mine)
  mineRef.current = presence.mine
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  const openChannelRef = useRef<string | undefined>(undefined)
  const nameCache = useRef(new Map<string, string>()) // so a streamer's name shows even if you are in another server

  // Ding! Not when you chose Do Not Disturb, and not for the chat you are already looking at.
  const ding = (viewingThisChat: boolean) => {
    if (mineRef.current === 'dnd') return
    if (viewingThisChat && document.hasFocus() && !document.hidden) return
    playMessageSound()
  }
  useEffect(() => unlockAudioOnFirstTouch(), [])
  useEffect(() => void syncPush(), [userId])

  const data = useMyData(userId, (conversationId, authorId) => {
    const v = viewRef.current
    if (authorId === userId) return
    void wallet.refresh() // a friend may have just gifted you Soup credits
    const viewing = v.serverId === null && v.conversationId === conversationId
    ding(viewing)
    if (viewing) return
    setUnread((u) => new Set(u).add(conversationId))
    void data.conversations.reload()
  })
  // Chime for a new friend request, or when someone accepts yours. Compares with the last
  // list we saw, so nothing plays for what was already there when you opened the site.
  const seenFriends = useRef<Map<string, string> | null>(null)
  useEffect(() => {
    if (!data.friends.loaded || data.friends.error) return
    const before = seenFriends.current
    const list = data.friends.data
    seenFriends.current = new Map(list.map((f) => [f.id, f.status]))
    if (!before || mineRef.current === 'dnd') return
    const news = list.some((f) =>
      f.status === 'pending'
        ? f.addressee_id === userId && !before.has(f.id)
        : f.requester_id === userId && before.get(f.id) === 'pending',
    )
    if (news) playFriendSound()
  }, [data.friends.data, data.friends.loaded, data.friends.error, userId])
  const onServerMessage = (serverId: string, payload: Record<string, any>) => {
    if (payload.author_id === userId) return
    // A muted server stays quiet, unless somebody @mentioned you.
    const mentioned = Array.isArray(payload.mentions) && payload.mentions.includes(userId)
    if (mutedRef.current.has(serverId) && !mentioned) return
    ding(viewRef.current.serverId === serverId && openChannelRef.current === payload.channel_id)
  }
  const server = data.servers.data.find((s) => s.id === view.serverId) ?? null
  const serverData = useServerData(server, () => void data.servers.reload())
  const { state: voice, engine } = useVoice()
  /** "/music link", "/video link" and "/Mstop", typed in any chat while you are in a call. Null = a normal message. */
  const mediaCommand = (text: string): string | null => {
    const cmd = parseMediaCommand(text)
    if (!cmd) return null
    if (cmd.name === 'usage') return cmd.message
    if (cmd.name === 'stop') return engine.stopMedia()
    return engine.playMedia(cmd.kind, cmd.url)
  }
  const wallet = useWallet(userId)
  const voiceOverview = useVoiceOverview(userId, data.servers.data.map((s) => s.id))

  const me = data.profile.data
  const channels = serverData.channels.data
  const members = serverData.members.data
  members.forEach((m) => nameCache.current.set(m.id, m.username))
  const textChannels = channels.filter((c) => c.type === 'text')
  const channel = view.serverId !== null ? textChannels.find((c) => c.id === view.channelId) ?? textChannels[0] : undefined
  openChannelRef.current = channel?.id
  const conversation = view.serverId === null ? data.conversations.data.find((c) => c.id === view.conversationId) : undefined
  const dmPeople = useMemo(() => (conversation ? [conversation.other, ...(me ? [me] : [])] : []), [conversation, me])
  const isOwner = server?.owner_id === userId
  const serverMuted = !!server && muted.has(server.id)
  const inShop = view.serverId === null && !!view.shop
  const inQuests = view.serverId === null && !!view.quests

  // You were removed, or the server was deleted.
  useEffect(() => {
    if (view.serverId && data.servers.loaded && !data.servers.error && !server) {
      setView({ serverId: null })
      setDialog(null)
    }
  }, [view.serverId, data.servers.loaded, data.servers.error, server])
  const serverIds = data.servers.data.map((s) => s.id).join()
  useEffect(() => {
    if (data.servers.loaded && voice.serverId && !serverIds.includes(voice.serverId)) void engine.leave()
  }, [serverIds, data.servers.loaded, voice.serverId, engine])
  // The voice channel was deleted.
  useEffect(() => {
    if (voice.status === 'joined' && voice.serverId === server?.id && serverData.channels.loaded && !channels.some((c) => c.id === voice.channelId)) void engine.leave()
  }, [channels, serverData.channels.loaded, server?.id, voice.status, voice.serverId, voice.channelId, engine])
  // Remember the voice channel's name while browsing other servers.
  const voiceName = useRef('Voice channel')
  const found = channels.find((c) => c.id === voice.channelId)
  if (found) voiceName.current = `${found.name} / ${server?.name}`

  const go = (v: View) => {
    setView(v)
    setDrawer(null)
    if (v.serverId === null && v.conversationId) setUnread((u) => new Set([...u].filter((id) => id !== v.conversationId)))
  }

  const openDm = (user: Profile) =>
    void attempt(async () => {
      const id = check(await supabase.rpc('start_dm', { target: user.id })) as string
      await data.conversations.reload()
      go({ serverId: null, conversationId: id })
    })

  const deleteChannel = (c: Channel) =>
    confirm(`Delete channel "${c.name}" and its messages?`) &&
    void attempt(async () => {
      check(await supabase.from('channels').delete().eq('id', c.id))
      await serverData.channels.reload()
    })

  const signOut = async () => {
    await engine.leave()
    await supabase.auth.signOut()
  }

  const requests = data.friends.data.filter((f) => f.status === 'pending' && f.addressee_id === userId).length
  const title = server ? (channel ? `#${channel.name}` : server.name) : conversation ? `@${conversation.other.username}` : inShop ? 'Shop' : inQuests ? 'Quests' : 'Friends'
  const loadError = data.profile.error || data.servers.error || data.friends.error || serverData.channels.error

  return (
    <div className="flex h-dvh overflow-hidden">
      {data.servers.data.map((s) => <ServerWatcher key={s.id} serverId={s.id} onMessage={onServerMessage} onVoice={voiceOverview.reload} />)}
      {drawer && <div className="fixed inset-0 z-20 bg-black/60 lg:hidden" onClick={() => setDrawer(null)} />}

      {/* Server rail + channel list */}
      <div className={`fixed inset-y-0 left-0 z-30 flex transition-transform md:static md:translate-x-0 ${drawer === 'nav' ? 'translate-x-0' : '-translate-x-full'}`}>
        <nav aria-label="Servers" className="flex w-[68px] flex-col items-center gap-2 overflow-y-auto bg-rail py-3">
          <button title="Friends and direct messages" aria-label="Home" onClick={() => go({ serverId: null })} className={`relative h-12 w-12 shrink-0 cursor-pointer p-2 transition-all ${view.serverId === null ? 'rounded-2xl bg-raised' : 'rounded-3xl bg-side'}`}>
            <img src="/favicon.svg" alt="" />
            {(unread.size > 0 || requests > 0) && <span data-testid="badge" className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-red-500" />}
          </button>
          <span className="h-px w-8 shrink-0 bg-line" />
          {data.servers.data.map((s) => (
            <div key={s.id} className="relative shrink-0" onMouseLeave={() => setTip(null)}>
              <button
                aria-label={s.name}
                onMouseEnter={(e) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ serverId: s.id, top: r.top + r.height / 2, left: r.right + 10 }) }}
                onFocus={(e) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ serverId: s.id, top: r.top + r.height / 2, left: r.right + 10 }) }}
                onBlur={() => setTip(null)}
                onClick={() => { setTip(null); go({ serverId: s.id }) }} className={`h-12 w-12 cursor-pointer overflow-hidden text-sm font-semibold uppercase transition-all ${view.serverId === s.id ? 'rounded-2xl bg-accent text-white' : 'rounded-3xl bg-side hover:rounded-2xl hover:bg-accent'}`}>
                {s.icon_path ? <img src={serverArtUrl(s.icon_path)!} alt="" className="h-full w-full object-cover" /> : s.name.split(/\s+/).map((w) => [...w][0]).slice(0, 2).join('')}
              </button>
              {(voiceOverview.rooms.get(s.id)?.length ?? 0) > 0 && <span aria-hidden className="pointer-events-none absolute -bottom-0.5 -left-0.5 rounded-full bg-rail px-0.5 text-[10px] leading-4">🔊</span>}
              {muted.has(s.id) && <span aria-hidden title="Notifications off" className="pointer-events-none absolute -right-0.5 -bottom-0.5 rounded-full bg-rail px-0.5 text-[10px] leading-4">🔕</span>}
            </div>
          ))}
          <button title="Create or join a server" aria-label="Add server" onClick={() => setDialog('add')} className="h-12 w-12 shrink-0 cursor-pointer rounded-3xl bg-side text-2xl text-emerald-400 hover:rounded-2xl">+</button>
        </nav>

        <aside className="flex w-60 flex-col bg-side">
          {server?.banner_path ? (
            <header className="relative h-24 shrink-0 overflow-hidden border-b border-line">
              <img src={serverArtUrl(server.banner_path)!} alt="" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 px-3 py-2">
                <span className="truncate font-semibold text-white">{server.name}</span>
                <button className="cursor-pointer text-xs text-white/80 hover:text-white hover:underline" onClick={() => setDialog('server')}>{isOwner ? 'Settings' : 'Options'}</button>
              </div>
            </header>
          ) : (
            <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-3">
              <span className="truncate font-semibold">{server?.name ?? 'Direct messages'}</span>
              {server && <button className="link" onClick={() => setDialog('server')}>{isOwner ? 'Settings' : 'Options'}</button>}
            </header>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {server ? (
              <>
                <div className="flex items-center justify-between">
                  <h3 className="heading">Text channels</h3>
                  {isOwner && <button className="link pt-3 pr-1" onClick={() => setDialog('channel')}>+ Add</button>}
                </div>
                {textChannels.map((c) => (
                  <div key={c.id} className="group flex items-center">
                    <button className={`row ${channel?.id === c.id ? 'row-active' : ''}`} onClick={() => go({ serverId: server.id, channelId: c.id })}>
                      <span aria-hidden>#</span>
                      <span className="truncate">{c.name}</span>
                    </button>
                    {isOwner && <button className="link px-1 md:invisible md:group-hover:visible" aria-label={`Delete ${c.name}`} onClick={() => deleteChannel(c)}>✕</button>}
                  </div>
                ))}
                <h3 className="heading">Voice channels</h3>
                {channels.filter((c) => c.type === 'voice').map((c) => (
                  <VoiceChannel
                    key={c.id} channel={c} voice={voice} members={members} participants={serverData.voice.data}
                    onJoin={() => void engine.join(userId, c.id, server.id)}
                    onDelete={isOwner ? () => deleteChannel(c) : undefined}
                  />
                ))}
              </>
            ) : (
              <>
                <button className={`row ${!conversation && !inShop && !inQuests ? 'row-active' : ''}`} onClick={() => go({ serverId: null })}>
                  <span aria-hidden>👥</span> Friends
                  {requests > 0 && <span className="ml-auto rounded-full bg-red-500 px-1.5 text-xs text-white">{requests}</span>}
                </button>
                <button className={`row ${inShop ? 'row-active' : ''}`} onClick={() => go({ serverId: null, shop: true })}>
                  <span aria-hidden>🛍️</span> Shop
                </button>
                <button className={`row ${inQuests ? 'row-active' : ''}`} onClick={() => go({ serverId: null, quests: true })}>
                  <span aria-hidden>🎯</span> Quests
                </button>
                <h3 className="heading">Messages</h3>
                {data.conversations.data.map((c) => (
                  <button key={c.id} className={`row ${conversation?.id === c.id ? 'row-active' : ''}`} onClick={() => go({ serverId: null, conversationId: c.id })}>
                    <Avatar user={c.other} size={28} status={online.get(c.other.id) ?? 'offline'} />
                    <span className="truncate">{c.other.username}</span>
                    {unread.has(c.id) && <span className="ml-auto h-2.5 w-2.5 rounded-full bg-red-500" />}
                  </button>
                ))}
              </>
            )}
          </div>
          <VoiceBar voice={voice} engine={engine} channelName={voiceName.current} onCommand={mediaCommand} />
          <div className="flex items-center gap-2 bg-rail/70 p-2">
            <button className="cursor-pointer" aria-label="My profile" onClick={() => setProfileId(userId)}><Avatar user={me} status={presence.myShown} speaking={!!voice.speaking[userId]} /></button>
            <div className="relative min-w-0 flex-1">
              <button className="block w-full cursor-pointer text-left" aria-label="Change status" aria-haspopup="menu" aria-expanded={statusMenu} onClick={() => setStatusMenu((o) => !o)}>
                <div data-testid="my-name" className="truncate text-sm font-semibold">{me?.username}</div>
                <div data-testid="my-status" className="truncate text-xs text-muted">{STATUS_LABEL[presence.myShown]} ▾</div>
              </button>
              {wallet.credits !== null && (
                <div data-testid="soup-credits" title="Soup credits: you earn 20 every day you log in" className="truncate text-xs text-amber-300">🍲 {wallet.credits.toLocaleString()}</div>
              )}
              {statusMenu && (
                <>
                  <button aria-label="Close status menu" className="fixed inset-0 z-40 cursor-default" onClick={() => setStatusMenu(false)} />
                  <div role="menu" aria-label="Set your status" className="absolute bottom-full left-0 z-50 mb-2 w-60 rounded-lg border border-line bg-raised p-1 shadow-2xl">
                    {STATUS_CHOICES.map((c) => (
                      <button
                        key={c.value} role="menuitemradio" aria-checked={presence.mine === c.value}
                        className={`row items-start text-ink ${presence.mine === c.value ? 'row-active' : ''}`}
                        onClick={() => { setStatusMenu(false); void attempt(() => presence.setStatus(c.value)) }}
                      >
                        <StatusDot status={c.value} className="mt-1 !border-raised" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm">{c.label}</span>
                          <span className="block text-xs text-muted">{c.hint}</span>
                        </span>
                        {presence.mine === c.value && <span aria-hidden>✓</span>}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <button className="link" onClick={() => setDialog('settings')}>Settings</button>
            <button className="link" onClick={() => void signOut()}>Log out</button>
          </div>
        </aside>
      </div>

      {/* Conversation */}
      <main className="flex min-w-0 flex-1 flex-col bg-main">
        <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-3">
          <button className="btn-ghost md:hidden" aria-label="Open menu" onClick={() => setDrawer('nav')}>☰</button>
          <h2 className="min-w-0 flex-1 truncate font-semibold">{title}</h2>
          {voice.status === 'joined' && (
            <button
              className={voice.sharing ? 'btn-danger' : 'btn'} data-testid="share-button"
              title={voice.sharing ? 'Stop sharing your screen' : 'Share your screen or a window with everyone in the call'}
              onClick={() => void (voice.sharing ? engine.stopShare() : engine.startShare())}
            >
              {voice.sharing ? '⏹ Stop sharing' : '🖥️ Share screen'}
            </button>
          )}
          {server && (
            <button
              className="btn-ghost" aria-pressed={serverMuted} data-testid="server-bell"
              title={serverMuted ? 'Notifications are off for this server. Click to turn them on.' : 'Notifications are on for this server. Click to turn them off.'}
              onClick={() => void attempt(() => setServerMuted(server.id, !serverMuted))}
            >
              {serverMuted ? '🔕 Off' : '🔔 On'}
            </button>
          )}
          {server && <button className="btn-ghost lg:hidden" onClick={() => setDrawer('members')}>Members</button>}
        </header>
        <ScreenStage voice={voice} userId={userId} names={(id) => nameCache.current.get(id) ?? 'Someone'} onStop={() => void engine.stopShare()} />
        <MediaStage media={voice.media} names={(id) => nameCache.current.get(id) ?? 'Someone'} onStop={() => void engine.stopMedia()} />
        {loadError && <p role="alert" className="bg-red-950/60 p-2 text-center text-sm text-red-200">Could not load data: {loadError}</p>}
        {server ? (
          channel ? (
            <ChatView key={channel.id} userId={userId} people={members} onProfile={setProfileId} onCommand={mediaCommand} title={`#${channel.name}`} source={{ table: 'messages', column: 'channel_id', id: channel.id, topic: `server:${server.id}`, event: 'message' }} />
          ) : (
            <p className="p-8 text-center text-muted">{serverData.channels.loaded ? 'No text channels yet.' : 'Loading…'}</p>
          )
        ) : conversation ? (
          <ChatView key={conversation.id} userId={userId} people={dmPeople} onProfile={setProfileId} onCommand={mediaCommand} title={`@${conversation.other.username}`} source={{ table: 'direct_messages', column: 'conversation_id', id: conversation.id, topic: `user:${userId}`, event: 'dm' }} />
        ) : inShop ? (
          <ShopView userId={userId} me={me} credits={wallet.credits} onCredits={wallet.setCredits} onProfileChanged={() => { void data.profile.reload(); void serverData.members.reload() }} />
        ) : inQuests ? (
          <QuestsView credits={wallet.credits} onCredits={wallet.setCredits} />
        ) : (
          <FriendsView userId={userId} friends={data.friends.data} online={online} onMessage={openDm} onProfile={setProfileId} onChanged={() => void data.friends.reload()} credits={wallet.credits} onCredits={wallet.setCredits} />
        )}
      </main>

      {server && (
        <div className={`fixed inset-y-0 right-0 z-30 transition-transform lg:static lg:translate-x-0 ${drawer === 'members' ? 'translate-x-0' : 'translate-x-full'}`}>
          <MembersSidebar server={server} members={members} online={online} userId={userId} onMessage={openDm} onProfile={setProfileId} speaking={voice.serverId === server.id ? voice.speaking : undefined} />
        </div>
      )}

      {wallet.earned > 0 && (
        <button
          data-testid="soup-toast" onClick={wallet.dismiss}
          className="fixed right-4 bottom-4 z-50 cursor-pointer rounded-xl border border-amber-400/40 bg-raised px-4 py-3 text-left text-sm shadow-2xl"
        >
          <span className="font-semibold text-amber-300">🍲 +{wallet.earned} Soup credits</span>
          <span className="block text-xs text-muted">Daily login bonus. See you tomorrow!</span>
        </button>
      )}

      {tip && (() => {
        const s = data.servers.data.find((x) => x.id === tip.serverId)
        if (!s) return null
        const rooms = voiceOverview.rooms.get(s.id) ?? []
        return (
          <div role="tooltip" data-testid="server-tip" className="pointer-events-none fixed z-[60] w-56 -translate-y-1/2 rounded-lg border border-line bg-raised p-3 text-sm shadow-2xl" style={{ top: tip.top, left: tip.left }}>
            <div className="truncate font-semibold">{s.name}</div>
            {muted.has(s.id) && <div className="text-xs text-muted">🔕 Notifications off</div>}
            {rooms.length === 0 ? (
              <div className="mt-1 text-xs text-muted">Nobody in voice right now</div>
            ) : (
              rooms.map((room) => (
                <div key={room.channelId} className="mt-2">
                  <div className="truncate text-xs font-semibold tracking-wide text-muted uppercase">🔊 {room.name}</div>
                  {room.users.map((u) => (
                    <div key={u.id} className="mt-1 flex items-center gap-2">
                      <Avatar user={u} size={20} />
                      <span className="truncate text-xs">{u.username}</span>
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        )
      })()}

      {profileId && (
        <ProfileDialog
          key={profileId} userId={profileId} me={userId} online={online} myShown={presence.myShown}
          onClose={() => setProfileId(null)} onMessage={openDm}
          onSaved={() => { void data.profile.reload(); void serverData.members.reload() }}
          onOpenShop={() => go({ serverId: null, shop: true })}
        />
      )}

      {dialog === 'add' && (
        <AddServerDialog onClose={() => setDialog(null)} onDone={async (id) => { await data.servers.reload(); setDialog(null); go({ serverId: id }) }} />
      )}
      {dialog === 'channel' && server && (
        <ChannelDialog server={server} onClose={() => setDialog(null)} onDone={async (c) => { await serverData.channels.reload(); setDialog(null); if (c.type === 'text') go({ serverId: server.id, channelId: c.id }) }} />
      )}
      {dialog === 'server' && server && (
        <ServerDialog server={server} isOwner={isOwner} onChanged={() => void data.servers.reload()} onClose={() => { setDialog(null); void data.servers.reload() }} />
      )}
      {dialog === 'settings' && me && (
        <SettingsDialog profile={me} onClose={() => setDialog(null)} onSaved={() => { void data.profile.reload(); void serverData.members.reload() }} />
      )}
    </div>
  )
}
