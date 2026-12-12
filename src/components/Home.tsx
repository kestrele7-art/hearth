import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { attempt, check } from '../lib/util'
import { useMyData, useOnline, useServerData } from '../hooks/useData'
import { useVoice } from '../voice/useVoice'
import type { Channel, Profile } from '../lib/types'
import { Avatar } from './ui'
import { AddServerDialog, ChannelDialog, ServerDialog, SettingsDialog } from './Dialogs'
import ChatView from './ChatView'
import FriendsView from './FriendsView'
import MembersSidebar from './MembersSidebar'
import { VoiceBar, VoiceChannel } from './VoicePanel'

type View = { serverId: string; channelId?: string } | { serverId: null; conversationId?: string }
type Dialog = 'add' | 'channel' | 'server' | 'settings' | null

export default function Home({ userId }: { userId: string }) {
  const [view, setView] = useState<View>({ serverId: null })
  const [dialog, setDialog] = useState<Dialog>(null)
  const [drawer, setDrawer] = useState<'nav' | 'members' | null>(null) // small screens
  const [unread, setUnread] = useState<Set<string>>(new Set())
  const viewRef = useRef(view)
  viewRef.current = view

  const data = useMyData(userId, (conversationId, authorId) => {
    const v = viewRef.current
    if (authorId === userId || (v.serverId === null && v.conversationId === conversationId)) return
    setUnread((u) => new Set(u).add(conversationId))
    void data.conversations.reload()
  })
  const online = useOnline(userId)
  const server = data.servers.data.find((s) => s.id === view.serverId) ?? null
  const serverData = useServerData(server, () => void data.servers.reload())
  const { state: voice, engine } = useVoice()

  const me = data.profile.data
  const channels = serverData.channels.data
  const members = serverData.members.data
  const textChannels = channels.filter((c) => c.type === 'text')
  const channel = view.serverId !== null ? textChannels.find((c) => c.id === view.channelId) ?? textChannels[0] : undefined
  const conversation = view.serverId === null ? data.conversations.data.find((c) => c.id === view.conversationId) : undefined
  const isOwner = server?.owner_id === userId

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
  const title = server ? (channel ? `#${channel.name}` : server.name) : conversation ? `@${conversation.other.username}` : 'Friends'
  const loadError = data.profile.error || data.servers.error || data.friends.error || serverData.channels.error

  return (
    <div className="flex h-dvh overflow-hidden">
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
            <button key={s.id} title={s.name} aria-label={s.name} onClick={() => go({ serverId: s.id })} className={`h-12 w-12 shrink-0 cursor-pointer text-sm font-semibold uppercase transition-all ${view.serverId === s.id ? 'rounded-2xl bg-accent text-white' : 'rounded-3xl bg-side hover:rounded-2xl hover:bg-accent'}`}>
              {s.name.split(/\s+/).map((w) => [...w][0]).slice(0, 2).join('')}
            </button>
          ))}
          <button title="Create or join a server" aria-label="Add server" onClick={() => setDialog('add')} className="h-12 w-12 shrink-0 cursor-pointer rounded-3xl bg-side text-2xl text-emerald-400 hover:rounded-2xl">+</button>
        </nav>

        <aside className="flex w-60 flex-col bg-side">
          <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-3">
            <span className="truncate font-semibold">{server?.name ?? 'Direct messages'}</span>
            {server && <button className="link" onClick={() => setDialog('server')}>{isOwner ? 'Settings' : 'Options'}</button>}
          </header>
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
                <button className={`row ${!conversation ? 'row-active' : ''}`} onClick={() => go({ serverId: null })}>
                  <span aria-hidden>👥</span> Friends
                  {requests > 0 && <span className="ml-auto rounded-full bg-red-500 px-1.5 text-xs text-white">{requests}</span>}
                </button>
                <h3 className="heading">Messages</h3>
                {data.conversations.data.map((c) => (
                  <button key={c.id} className={`row ${conversation?.id === c.id ? 'row-active' : ''}`} onClick={() => go({ serverId: null, conversationId: c.id })}>
                    <Avatar user={c.other} size={28} online={online.has(c.other.id)} />
                    <span className="truncate">{c.other.username}</span>
                    {unread.has(c.id) && <span className="ml-auto h-2.5 w-2.5 rounded-full bg-red-500" />}
                  </button>
                ))}
              </>
            )}
          </div>
          <VoiceBar voice={voice} engine={engine} channelName={voiceName.current} />
          <div className="flex items-center gap-2 bg-rail/70 p-2">
            <Avatar user={me} online />
            <span data-testid="my-name" className="min-w-0 flex-1 truncate text-sm font-semibold">{me?.username}</span>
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
          {server && <button className="btn-ghost lg:hidden" onClick={() => setDrawer('members')}>Members</button>}
        </header>
        {loadError && <p role="alert" className="bg-red-950/60 p-2 text-center text-sm text-red-200">Could not load data: {loadError}</p>}
        {server ? (
          channel ? (
            <ChatView key={channel.id} userId={userId} title={`#${channel.name}`} source={{ table: 'messages', column: 'channel_id', id: channel.id, topic: `server:${server.id}`, event: 'message' }} />
          ) : (
            <p className="p-8 text-center text-muted">{serverData.channels.loaded ? 'No text channels yet.' : 'Loading…'}</p>
          )
        ) : conversation ? (
          <ChatView key={conversation.id} userId={userId} title={`@${conversation.other.username}`} source={{ table: 'direct_messages', column: 'conversation_id', id: conversation.id, topic: `user:${userId}`, event: 'dm' }} />
        ) : (
          <FriendsView userId={userId} friends={data.friends.data} online={online} onMessage={openDm} onChanged={() => void data.friends.reload()} />
        )}
      </main>

      {server && (
        <div className={`fixed inset-y-0 right-0 z-30 transition-transform lg:static lg:translate-x-0 ${drawer === 'members' ? 'translate-x-0' : 'translate-x-full'}`}>
          <MembersSidebar server={server} members={members} online={online} userId={userId} onMessage={openDm} />
        </div>
      )}

      {dialog === 'add' && (
        <AddServerDialog onClose={() => setDialog(null)} onDone={async (id) => { await data.servers.reload(); setDialog(null); go({ serverId: id }) }} />
      )}
      {dialog === 'channel' && server && (
        <ChannelDialog server={server} onClose={() => setDialog(null)} onDone={async (c) => { await serverData.channels.reload(); setDialog(null); if (c.type === 'text') go({ serverId: server.id, channelId: c.id }) }} />
      )}
      {dialog === 'server' && server && (
        <ServerDialog server={server} isOwner={isOwner} onClose={() => { setDialog(null); void data.servers.reload() }} />
      )}
      {dialog === 'settings' && me && (
        <SettingsDialog profile={me} onClose={() => setDialog(null)} onSaved={() => { void data.profile.reload(); void serverData.members.reload() }} />
      )}
    </div>
  )
}
