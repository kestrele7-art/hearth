import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { USERNAME_RE, attempt, check, errorText, resizeAvatar, resizeCover, serverArtUrl } from '../lib/util'
import type { Channel, Profile, Server } from '../lib/types'
import { disablePush, enablePush, pushState, sendTestPush, type PushState } from '../lib/push'
import { playCallSound, playMessageSound, setSoundEnabled, soundEnabled } from '../lib/sound'
import { Avatar, Modal } from './ui'

/** A small form that shows errors and disables its button while working. */
function ActionForm({ button, onSubmit, children }: { button: string; onSubmit: () => Promise<void>; children: ReactNode }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onSubmit()
    } catch (err) {
      setError(errorText(err))
    }
    setBusy(false)
  }
  return (
    <form onSubmit={submit} className="space-y-2">
      {children}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <button className="btn w-full" disabled={busy}>{button}</button>
    </form>
  )
}

export function AddServerDialog({ onClose, onDone }: { onClose: () => void; onDone: (serverId: string) => void }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  return (
    <Modal title="Add a server" onClose={onClose}>
      <div className="space-y-6">
        <ActionForm button="Create server" onSubmit={async () => onDone(check(await supabase.rpc('create_server', { server_name: name.trim() })) as string)}>
          <label className="label" htmlFor="server-name">New server name</label>
          <input id="server-name" className="input" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        </ActionForm>
        <ActionForm button="Join server" onSubmit={async () => onDone(check(await supabase.rpc('join_server', { invite_code: code.trim() })) as string)}>
          <label className="label" htmlFor="invite-code">Or join with an invite code</label>
          <input id="invite-code" className="input" required maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} />
        </ActionForm>
      </div>
    </Modal>
  )
}

export function ChannelDialog({ server, onClose, onDone }: { server: Server; onClose: () => void; onDone: (c: Channel) => void }) {
  const [name, setName] = useState('')
  const [type, setType] = useState<'text' | 'voice'>('text')
  return (
    <Modal title="New channel" onClose={onClose}>
      <ActionForm
        button="Create channel"
        onSubmit={async () => {
          const res = await supabase.from('channels').insert({ server_id: server.id, name: name.trim(), type }).select('id, server_id, name, type').single()
          if (res.error?.code === '23505') throw new Error('A channel with that name already exists.')
          onDone(check(res) as Channel)
        }}
      >
        <label className="label" htmlFor="channel-name">Name</label>
        <input id="channel-name" className="input" required maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
        <label className="label" htmlFor="channel-type">Type</label>
        <select id="channel-type" className="input" value={type} onChange={(e) => setType(e.target.value as 'text' | 'voice')}>
          <option value="text">Text</option>
          <option value="voice">Voice</option>
        </select>
      </ActionForm>
    </Modal>
  )
}

type ArtKind = 'icon' | 'banner'

export function ServerDialog({ server, isOwner, onClose, onChanged }: { server: Server; isOwner: boolean; onClose: () => void; onChanged?: () => void }) {
  const [code, setCode] = useState('')
  const [name, setName] = useState(server.name)
  const [copied, setCopied] = useState(false)
  const [art, setArt] = useState<Record<ArtKind, string | null>>({ icon: server.icon_path, banner: server.banner_path })

  // Upload a new icon (square) or banner (wide), then delete the one it replaces.
  const setArtwork = (kind: ArtKind, file: File | undefined) =>
    file &&
    attempt(async () => {
      const blob = kind === 'icon' ? await resizeCover(file, 256, 256) : await resizeCover(file, 960, 320)
      const path = `${server.id}/${kind}-${Date.now()}.webp`
      const { error } = await supabase.storage.from('server-art').upload(path, blob, { contentType: 'image/webp' })
      if (error) throw new Error(error.message)
      check(await supabase.from('servers').update({ [`${kind}_path`]: path }).eq('id', server.id))
      if (art[kind]) await supabase.storage.from('server-art').remove([art[kind]!])
      setArt((a) => ({ ...a, [kind]: path }))
      onChanged?.()
    })

  const removeArtwork = (kind: ArtKind) =>
    attempt(async () => {
      check(await supabase.from('servers').update({ [`${kind}_path`]: null }).eq('id', server.id))
      if (art[kind]) await supabase.storage.from('server-art').remove([art[kind]!])
      setArt((a) => ({ ...a, [kind]: null }))
      onChanged?.()
    })

  useEffect(() => {
    if (!isOwner) return
    supabase.from('server_invites').select('code').eq('server_id', server.id).single().then(({ data }) => setCode(data?.code ?? ''))
  }, [server.id, isOwner])

  if (!isOwner) {
    return (
      <Modal title={server.name} onClose={onClose}>
        <p className="mb-4 text-sm text-muted">Only the owner can see the invite code.</p>
        <button
          className="btn-danger w-full"
          onClick={async () => {
            if (confirm(`Leave ${server.name}?`) && (await attempt(async () => check(await supabase.rpc('leave_server', { sid: server.id }))))) onClose()
          }}
        >
          Leave server
        </button>
      </Modal>
    )
  }
  return (
    <Modal title="Server settings" onClose={onClose}>
      <div className="space-y-5">
        <div className="space-y-3">
          <div>
            <span className="label">Server icon</span>
            <div className="flex items-center gap-3">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-side text-sm font-semibold uppercase">
                {art.icon ? <img src={serverArtUrl(art.icon)!} alt="Server icon" className="h-full w-full object-cover" /> : server.name.split(/\s+/).map((w) => [...w][0]).slice(0, 2).join('')}
              </span>
              <div className="min-w-0 flex-1">
                <input type="file" aria-label="Upload server icon" accept="image/png,image/jpeg,image/webp" className="block w-full text-xs text-muted" onChange={(e) => { void setArtwork('icon', e.target.files?.[0]); e.target.value = '' }} />
                {art.icon && <button className="link mt-1" onClick={() => void removeArtwork('icon')}>Remove icon</button>}
              </div>
            </div>
          </div>
          <div>
            <span className="label">Server banner</span>
            <div className="mb-2 aspect-[3/1] w-full overflow-hidden rounded-md bg-gradient-to-br from-accent to-accent2">
              {art.banner && <img src={serverArtUrl(art.banner)!} alt="Server banner" className="h-full w-full object-cover" />}
            </div>
            <input type="file" aria-label="Upload server banner" accept="image/png,image/jpeg,image/webp" className="block w-full text-xs text-muted" onChange={(e) => { void setArtwork('banner', e.target.files?.[0]); e.target.value = '' }} />
            {art.banner && <button className="link mt-1" onClick={() => void removeArtwork('banner')}>Remove banner</button>}
          </div>
        </div>
        <div>
          <span className="label">Invite code (send this to friends)</span>
          <div className="flex gap-2">
            <input className="input font-mono" readOnly aria-label="Invite code" value={code} onFocus={(e) => e.target.select()} />
            <button className="btn-ghost" onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
          <button className="link mt-1" onClick={() => void attempt(async () => { setCode(check(await supabase.rpc('regenerate_invite', { sid: server.id })) as string); setCopied(false) })}>
            Make a new code (the old one stops working)
          </button>
        </div>
        <ActionForm button="Rename server" onSubmit={async () => { check(await supabase.from('servers').update({ name: name.trim() }).eq('id', server.id)); onClose() }}>
          <label className="label" htmlFor="rename">Name</label>
          <input id="rename" className="input" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        </ActionForm>
        <button
          className="btn-danger w-full"
          onClick={async () => {
            if (confirm(`Permanently delete ${server.name} and all its messages?`) && (await attempt(async () => check(await supabase.rpc('delete_server', { sid: server.id }))))) onClose()
          }}
        >
          Delete server
        </button>
      </div>
    </Modal>
  )
}

export function SettingsDialog({ profile, onClose, onSaved }: { profile: Profile; onClose: () => void; onSaved: () => void }) {
  const [username, setUsername] = useState(profile.username)
  const [password, setPassword] = useState('')
  const [note, setNote] = useState('')
  const [sound, setSound] = useState(soundEnabled())
  const [push, setPush] = useState<PushState | null>(null)
  const [pushNote, setPushNote] = useState('')
  useEffect(() => { void pushState().then(setPush) }, [])

  const upload = (file: File | undefined) =>
    file &&
    attempt(async () => {
      const path = `${profile.id}/${Date.now()}.webp`
      const { error } = await supabase.storage.from('avatars').upload(path, await resizeAvatar(file), { contentType: 'image/webp' })
      if (error) throw new Error(error.message)
      check(await supabase.from('profiles').update({ avatar_path: path }).eq('id', profile.id))
      if (profile.avatar_path) await supabase.storage.from('avatars').remove([profile.avatar_path])
      onSaved()
    })

  return (
    <Modal title="Account settings" onClose={onClose}>
      <div className="space-y-5">
        <label className="flex cursor-pointer items-center gap-3">
          <Avatar user={profile} size={56} />
          <span className="text-sm">
            Change profile picture
            <input type="file" accept="image/png,image/jpeg,image/webp" className="mt-1 block w-full text-xs text-muted" onChange={(e) => void upload(e.target.files?.[0])} />
          </span>
        </label>
        <ActionForm
          button="Save username"
          onSubmit={async () => {
            if (!USERNAME_RE.test(username)) throw new Error('Username: 3-20 letters, numbers or _')
            const res = await supabase.from('profiles').update({ username }).eq('id', profile.id)
            if (res.error?.code === '23505') throw new Error('That username is taken.')
            check(res)
            onSaved()
          }}
        >
          <label className="label" htmlFor="username">Username</label>
          <input id="username" className="input" maxLength={20} value={username} onChange={(e) => setUsername(e.target.value)} />
        </ActionForm>
        <ActionForm
          button="Change password"
          onSubmit={async () => {
            if (password.length < 8) throw new Error('Password must be at least 8 characters.')
            const { error } = await supabase.auth.updateUser({ password })
            if (error) throw error
            setPassword('')
            setNote('Password changed.')
          }}
        >
          <label className="label" htmlFor="new-password">New password</label>
          <input id="new-password" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          {note && <p className="text-sm text-emerald-400">{note}</p>}
        </ActionForm>
        <div className="flex items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={sound} onChange={(e) => { setSound(e.target.checked); setSoundEnabled(e.target.checked); if (e.target.checked) playMessageSound(true) }} />
            Message and friend request sounds
          </label>
          <button className="link" disabled={!sound} onClick={() => { playMessageSound(true); void supabase.rpc('badge_event', { kind: 'sound_test' }).then(() => {}, () => {}) }}>Test sound</button>
          <button className="link" onClick={() => playCallSound('join')}>Test join</button>
          <button className="link" onClick={() => playCallSound('leave')}>Test leave</button>
        </div>
        <p className="-mt-3 text-xs text-muted">Turn a single server's sound off with the 🔔 button at the top of that server. Do Not Disturb silences everything.</p>
        <div className="space-y-1.5 rounded-lg border border-line p-3">
          <div className="text-sm font-semibold">Push notifications (this device)</div>
          {push === 'unsupported' && <p className="text-xs text-muted">This browser can't show push notifications. Try Chrome, Edge, Firefox or Safari.</p>}
          {push === 'ios-install' && <p className="text-xs text-muted">On iPhone/iPad: tap the Share button in Safari, choose "Add to Home Screen", open Cheeto muncher from your Home Screen, then come back here.</p>}
          {push === 'denied' && <p className="text-xs text-muted">Notifications are blocked for this site. Allow them in your browser's site settings, then reload.</p>}
          {(push === 'off' || push === 'on') && (
            <>
              <p className="text-xs text-muted">Get a banner for new messages and friend requests even when the site is closed. Muted servers and Do Not Disturb stay silent.</p>
              <div className="flex flex-wrap gap-2">
                {push === 'off' ? (
                  <button className="btn" onClick={() => void attempt(async () => { await enablePush(); setPush(await pushState()); setPushNote('Push notifications are on for this device.') })}>Turn on</button>
                ) : (
                  <>
                    <button className="btn-ghost" onClick={() => void attempt(async () => { await disablePush(); setPush(await pushState()); setPushNote('Push notifications are off for this device.') })}>Turn off</button>
                    <button className="btn-ghost" onClick={() => void attempt(async () => {
                      const r = await sendTestPush()
                      setPushNote(r === 'sent' ? 'Test sent. It should arrive in a few seconds.' : r === 'no-devices' ? 'No device is registered yet. Turn it off and on again.' : 'The server side is not set up yet. See the README (Push notifications).')
                    })}>Send test</button>
                  </>
                )}
              </div>
            </>
          )}
          {pushNote && <p role="status" className="text-xs text-emerald-400">{pushNote}</p>}
        </div>
        <button className="btn-ghost w-full" onClick={() => void supabase.auth.signOut()}>Log out</button>
      </div>
    </Modal>
  )
}
