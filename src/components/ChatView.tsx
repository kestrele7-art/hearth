import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react'
import { supabase } from '../lib/supabase'
import { CHAT_IMAGE_TYPES, CHAT_MEDIA_TYPES, MAX_MESSAGE, attempt, check, errorText, formatTime, prepareChatImage, prepareChatMedia } from '../lib/util'
import { useLive } from '../hooks/useLive'
import { useTyping } from '../hooks/useTyping'
import { mentionAtCaret, renderMentions } from '../lib/mentions'
import type { Message, Profile } from '../lib/types'
import { Avatar } from './ui'
import ChatImage from './ChatImage'

const PAGE = 50

/** Where a conversation's messages live: a server channel or a direct message. */
export interface ChatSource {
  table: 'messages' | 'direct_messages'
  column: 'channel_id' | 'conversation_id'
  id: string
  topic: string
  event: 'message' | 'dm'
}

const select = (s: ChatSource) =>
  `id, author_id, content, image_path, created_at, edited_at, author:profiles!${s.table}_author_id_fkey(id, username, avatar_path, equipped_decoration)`

const byTime = (a: Message, b: Message) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)

function merge(list: Message[], incoming: Message[]) {
  const map = new Map(list.map((m) => [m.id, m]))
  incoming.forEach((m) => map.set(m.id, m))
  return [...map.values()].sort(byTime)
}

export default function ChatView({ source, userId, title, people, onProfile, onCommand }: {
  source: ChatSource
  userId: string
  title: string
  /** Everyone in this chat (including you): used for @mentions and "is typing". */
  people: Profile[]
  onProfile?: (userId: string) => void
  /** Chat commands like "/video <link>" while in a call. Returns null if the text is a normal message, otherwise a note to show ('' = nothing to say). */
  onCommand?: (text: string) => string | null
}) {
  const [messages, setMessages] = useState<Message[]>([])
  const [hasOlder, setHasOlder] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [pending, setPending] = useState<{ file: File; preview: string; kind: 'image' | 'audio' | 'video' } | null>(null)
  const [recording, setRecording] = useState<{ recorder: MediaRecorder; seconds: number } | null>(null)
  const recordingRef = useRef<{ recorder: MediaRecorder; stream: MediaStream; cancelled: boolean } | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  const fileInput = useRef<HTMLInputElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null)
  const [pick, setPick] = useState(0)
  const { typingIds, notifyTyping, resetTyping, clearTyper } = useTyping(source.id, userId)

  const byName = useMemo(() => new Map(people.map((p) => [p.username.toLowerCase(), p])), [people])
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
  const candidates = useMemo(() => {
    if (!mention) return []
    return people
      .filter((p) => p.id !== userId && p.username.toLowerCase().includes(mention.query))
      .sort((a, b) => {
        const A = a.username.toLowerCase().startsWith(mention.query) ? 0 : 1
        const B = b.username.toLowerCase().startsWith(mention.query) ? 0 : 1
        return A - B || a.username.localeCompare(b.username)
      })
      .slice(0, 6)
  }, [mention, people, userId])

  const updateMention = (value: string, caret: number) => {
    setMention(mentionAtCaret(value, caret))
    setPick(0)
  }
  const insertMention = (p: Profile) => {
    if (!mention) return
    const el = textarea.current
    const caret = el?.selectionStart ?? draft.length
    setDraft(draft.slice(0, mention.start) + '@' + p.username + ' ' + draft.slice(caret))
    setMention(null)
    const pos = mention.start + p.username.length + 2
    requestAnimationFrame(() => {
      el?.focus()
      el?.setSelectionRange(pos, pos)
    })
  }

  // Someone's new message means they stopped typing.
  const lastMessage = messages[messages.length - 1]
  useEffect(() => {
    if (lastMessage) clearTyper(lastMessage.author_id)
  }, [lastMessage?.id, lastMessage?.author_id, clearTyper])
  const typers = typingIds.map((id) => byId.get(id)?.username ?? 'Someone')
  const typingText =
    typers.length === 0 ? '' : typers.length === 1 ? `${typers[0]} is typing…` : typers.length === 2 ? `${typers[0]} and ${typers[1]} are typing…` : 'Several people are typing…'

  const query = useCallback(
    () => supabase.from(source.table).select(select(source)).eq(source.column, source.id),
    [source.table, source.column, source.id],
  )

  const loadLatest = useCallback(async () => {
    const res = await query().order('created_at', { ascending: false }).limit(PAGE)
    if (res.error) setError(res.error.message)
    else {
      const rows = (res.data as unknown as Message[]).reverse()
      // Replace what we have for this time range (also removes deleted messages).
      setMessages((old) => merge(rows.length === PAGE ? old.filter((m) => m.created_at < rows[0].created_at) : [], rows))
      setHasOlder((h) => h || rows.length === PAGE)
      setError('')
    }
    setLoading(false)
  }, [query])

  useEffect(() => {
    void loadLatest()
  }, [loadLatest])

  useLive(source.topic, ({ event, payload }) => {
    if (event === 'resync') return void loadLatest()
    if (event !== source.event || payload[source.column] !== source.id) return
    if (payload.op === 'DELETE') return setMessages((old) => old.filter((m) => m.id !== payload.id))
    void query().eq('id', payload.id).maybeSingle().then(({ data }) => {
      if (data) setMessages((old) => merge(old, [data as unknown as Message]))
    })
  })

  const loadOlder = async () => {
    stickToBottom.current = false
    await attempt(async () => {
      const rows = check(await query().lt('created_at', messages[0].created_at).order('created_at', { ascending: false }).limit(PAGE)) as unknown as Message[]
      setMessages((old) => merge(old, rows))
      setHasOlder(rows.length === PAGE)
      // Reached the very first message of a server channel: counts towards a secret badge.
      if (rows.length < PAGE && source.table === 'messages') void supabase.rpc('badge_event', { kind: 'archaeologist' }).then(() => {}, () => {})
    })
  }

  useLayoutEffect(() => {
    const el = scroller.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [messages])

  // Keep the newest message in view when a picture finishes loading and makes the page taller.
  const keepBottom = () => {
    const el = scroller.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }

  const pickImage = (file: File | undefined) => {
    if (!file) return
    const type = file.type.split(';')[0]
    const kind = CHAT_IMAGE_TYPES.includes(type) ? 'image' : type.startsWith('audio/') && CHAT_MEDIA_TYPES.includes(type) ? 'audio' : type.startsWith('video/') && CHAT_MEDIA_TYPES.includes(type) ? 'video' : null
    if (!kind) return setError('Use a picture (PNG, JPG, WebP, GIF), a video (MP4, WebM, MOV) or a sound (MP3, M4A, OGG, WAV).')
    if (kind === 'image' && file.size > 25 * 1024 * 1024) return setError('That image is too big (25 MB max).')
    if (kind !== 'image' && file.size > 50 * 1024 * 1024) return setError('That file is too big (50 MB max).')
    setError('')
    setPending((old) => {
      if (old) URL.revokeObjectURL(old.preview)
      return { file, preview: URL.createObjectURL(file), kind }
    })
  }
  // ---- Voice messages: record from the microphone, then it appears as an attachment you can check before sending.
  const stopTracks = () => {
    recordingRef.current?.stream.getTracks().forEach((t) => t.stop())
  }
  const startRecording = async () => {
    if (recordingRef.current) return
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return setError('Voice recording is not supported in this browser.')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((m) => MediaRecorder.isTypeSupported(m))
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      const chunks: Blob[] = []
      const state = { recorder, stream, cancelled: false }
      recordingRef.current = state
      recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data)
      recorder.onstop = () => {
        stopTracks()
        recordingRef.current = null
        setRecording(null)
        if (state.cancelled || chunks.length === 0) return
        const type = (recorder.mimeType || mime || 'audio/webm').split(';')[0]
        const ext = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'weba'
        pickImage(new File(chunks, `voice-message.${ext}`, { type }))
      }
      recorder.start()
      setError('')
      setRecording({ recorder, seconds: 0 })
    } catch {
      setError('Could not use your microphone. Check that the browser is allowed to use it.')
    }
  }
  const stopRecording = (cancel = false) => {
    const r = recordingRef.current
    if (!r) return
    r.cancelled = cancel
    if (r.recorder.state !== 'inactive') r.recorder.stop()
  }
  useEffect(() => {
    if (!recording) return
    const timer = setInterval(() => {
      setRecording((r) => (r ? { ...r, seconds: r.seconds + 1 } : r))
    }, 1000)
    return () => clearInterval(timer)
  }, [!!recording])
  useEffect(() => {
    if (recording && recording.seconds >= 300) stopRecording() // five minutes is plenty
  }, [recording?.seconds])
  useEffect(() => () => {
    if (recordingRef.current) {
      recordingRef.current.cancelled = true
      if (recordingRef.current.recorder.state !== 'inactive') recordingRef.current.recorder.stop()
      stopTracks()
    }
  }, [])

  const clearPending = () =>
    setPending((old) => {
      if (old) URL.revokeObjectURL(old.preview)
      return null
    })

  const onPaste = (e: ClipboardEvent) => {
    const file = [...e.clipboardData.files].find((f) => /^(image|audio|video)\//.test(f.type))
    if (file) {
      e.preventDefault()
      pickImage(file)
    }
  }
  const onDrop = (e: DragEvent) => {
    const file = [...e.dataTransfer.files].find((f) => /^(image|audio|video)\//.test(f.type))
    if (file) {
      e.preventDefault()
      pickImage(file)
    }
  }

  const send = async () => {
    const content = draft.trim()
    if ((!content && !pending) || sending) return
    // "/music link", "/video link" and "/Mstop" run the shared player instead of posting a message.
    if (content.startsWith('/') && !pending && onCommand) {
      const note = onCommand(content)
      if (note !== null) {
        setDraft('')
        setMention(null)
        setError('')
        setNotice(note)
        resetTyping()
        return
      }
    }
    if (content.length > MAX_MESSAGE) return setError(`Messages can be at most ${MAX_MESSAGE} characters.`)
    setSending(true)
    setError('')
    let uploaded: string | null = null
    try {
      if (pending) {
        const img = pending.kind === 'image' ? await prepareChatImage(pending.file) : prepareChatMedia(pending.file)
        const path = `${source.id}/${crypto.randomUUID()}.${img.ext}`
        const up = await supabase.storage.from('chat-images').upload(path, img.blob, { contentType: img.type })
        if (up.error) throw new Error(up.error.message)
        uploaded = path
      }
      const row = check(
        await supabase
          .from(source.table)
          .insert({ [source.column]: source.id, content, ...(uploaded ? { image_path: uploaded } : {}) })
          .select(select(source))
          .single(),
      )
      stickToBottom.current = true
      setMessages((old) => merge(old, [row as unknown as Message]))
      setDraft('')
      setMention(null)
      resetTyping()
      clearPending()
    } catch (e) {
      // Don't leave an orphaned file behind if the message itself failed.
      if (uploaded) void supabase.storage.from('chat-images').remove([uploaded])
      setError(errorText(e))
    }
    setSending(false)
  }

  const saveEdit = async () => {
    if (!editing) return
    const content = editing.text.trim()
    const hasImage = !!messages.find((m) => m.id === editing.id)?.image_path
    if ((!content && !hasImage) || content.length > MAX_MESSAGE) return
    const ok = await attempt(async () => {
      const row = check(await supabase.from(source.table).update({ content }).eq('id', editing.id).select(select(source)).single())
      setMessages((old) => merge(old, [row as unknown as Message]))
    })
    if (ok) setEditing(null)
  }

  const remove = (id: string) =>
    confirm('Delete this message?') &&
    attempt(async () => {
      const imagePath = messages.find((m) => m.id === id)?.image_path
      check(await supabase.from(source.table).delete().eq('id', id))
      if (imagePath) void supabase.storage.from('chat-images').remove([imagePath])
      setMessages((old) => old.filter((m) => m.id !== id))
    })

  // Enter sends, Shift+Enter makes a new line.
  const onEnter = (action: () => void) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      action()
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()} onDrop={onDrop}>
      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3"
        onScroll={(e) => {
          const el = e.currentTarget
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
      >
        {hasOlder && <button className="link mb-3 block w-full" onClick={loadOlder}>Load older messages</button>}
        {!loading && messages.length === 0 && <p className="py-8 text-center text-sm text-muted">No messages yet. Say hello to {title}!</p>}
        {messages.map((m) => {
          const rendered = m.content ? renderMentions(m.content, byName, userId, onProfile) : null
          return (
          <div key={m.id} data-testid="message" className={`group flex gap-3 rounded-md px-1 py-1.5 ${rendered?.mentionsMe && m.author_id !== userId ? 'border-l-2 border-amber-400 bg-amber-400/10' : 'hover:bg-raised/40'}`}>
            <button className="h-9 shrink-0 cursor-pointer self-start" aria-label="View profile" onClick={() => onProfile?.(m.author_id)}><Avatar user={m.author} size={36} /></button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="cursor-pointer text-sm font-semibold hover:underline" onClick={() => onProfile?.(m.author_id)}>{m.author?.username ?? 'Unknown'}</span>
                <span className="text-xs text-muted">{formatTime(m.created_at)}</span>
                {m.author_id === userId && editing?.id !== m.id && (
                  <span className="ml-auto flex gap-2 md:invisible md:group-hover:visible md:group-focus-within:visible">
                    <button className="link" onClick={() => setEditing({ id: m.id, text: m.content })}>Edit</button>
                    <button className="link" onClick={() => void remove(m.id)}>Delete</button>
                  </span>
                )}
              </div>
              {editing?.id === m.id ? (
                <div>
                  <textarea
                    className="input" rows={2} autoFocus aria-label="Edit message" maxLength={MAX_MESSAGE} value={editing.text}
                    onChange={(e) => setEditing({ id: m.id, text: e.target.value })}
                    onKeyDown={(e) => (e.key === 'Escape' ? setEditing(null) : onEnter(() => void saveEdit())(e))}
                  />
                  <button className="link mr-3" onClick={() => void saveEdit()}>Save</button>
                  <button className="link" onClick={() => setEditing(null)}>Cancel</button>
                </div>
              ) : (
                (m.content || m.edited_at) && (
                  <p className="text-sm break-words whitespace-pre-wrap">
                    {rendered?.nodes}
                    {m.edited_at && <span className="ml-1 text-xs text-muted">(edited)</span>}
                  </p>
                )
              )}
              {m.image_path && <ChatImage path={m.image_path} onLoad={keepBottom} />}
            </div>
          </div>
          )
        })}
      </div>
      {error && <p role="alert" className="px-4 pb-1 text-sm text-red-400">{error}</p>}
      {notice && <p role="status" className="px-4 pb-1 text-sm text-amber-300">{notice}</p>}
      {pending && (
        <div className="mx-3 mb-1 flex items-center gap-3 rounded-md bg-raised p-2">
          {pending.kind === 'image' && <img src={pending.preview} alt="Image to send" className="h-16 w-16 rounded object-cover" />}
          {pending.kind === 'video' && <video src={pending.preview} controls playsInline preload="metadata" aria-label="Video to send" className="h-16 w-28 rounded bg-black object-cover" />}
          {pending.kind === 'audio' && <audio src={pending.preview} controls preload="metadata" aria-label="Sound to send" className="h-10 w-64 max-w-[60%]" />}
          <span className="min-w-0 flex-1 truncate text-xs text-muted">{pending.file.name || 'Pasted file'}</span>
          <button className="link" onClick={clearPending}>Remove</button>
        </div>
      )}
      <div aria-live="polite" data-testid="typing" className="h-5 truncate px-4 text-xs text-muted">{typingText}</div>
      <div className="relative flex items-end gap-2 p-3 pt-1">
        {candidates.length > 0 && (
          <div role="listbox" aria-label="Mention someone" className="absolute bottom-full left-12 z-10 mb-1 w-64 overflow-hidden rounded-md border border-line bg-side shadow-lg">
            {candidates.map((p, i) => (
              <button
                key={p.id} role="option" aria-selected={i === pick} type="button"
                className={`flex w-full cursor-pointer items-center gap-2 px-2 py-1.5 text-left text-sm ${i === pick ? 'bg-raised' : 'hover:bg-raised/60'}`}
                onMouseDown={(e) => {
                  e.preventDefault() // keep the cursor in the message box
                  insertMention(p)
                }}
                onMouseEnter={() => setPick(i)}
              >
                <Avatar user={p} size={24} />
                <span className="truncate">{p.username}</span>
              </button>
            ))}
          </div>
        )}
        <input
          ref={fileInput} type="file" accept={[...CHAT_IMAGE_TYPES, ...CHAT_MEDIA_TYPES].join(',')} className="hidden" aria-label="Attach image"
          onChange={(e) => {
            pickImage(e.target.files?.[0])
            e.target.value = '' // lets you pick the same file again
          }}
        />
        <button className="btn-ghost" title="Attach a picture, video or sound (or paste / drag one in)" aria-label="Attach image" onClick={() => fileInput.current?.click()}>📎</button>
        {recording ? (
          <>
            <button className="btn-danger" title="Stop and review your voice message" aria-label="Stop recording" onClick={() => stopRecording()}>⏹ {Math.floor(recording.seconds / 60)}:{String(recording.seconds % 60).padStart(2, '0')}</button>
            <button className="btn-ghost" title="Throw this recording away" aria-label="Cancel recording" onClick={() => stopRecording(true)}>✕</button>
          </>
        ) : (
          <button className="btn-ghost" title="Record a voice message" aria-label="Record voice message" disabled={!!pending} onClick={() => void startRecording()}>🎤</button>
        )}
        <textarea
          ref={textarea}
          className="input max-h-40 resize-none bg-raised" rows={1} maxLength={MAX_MESSAGE} aria-label="Message"
          placeholder={`Message ${title}`} value={draft}
          onChange={(e) => {
            setDraft(e.target.value)
            setNotice('')
            updateMention(e.target.value, e.target.selectionStart)
            if (e.target.value.trim()) notifyTyping()
          }}
          onSelect={(e) => updateMention(e.currentTarget.value, e.currentTarget.selectionStart)}
          onBlur={() => setMention(null)}
          onKeyDown={(e) => {
            if (candidates.length > 0 && !e.nativeEvent.isComposing) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                setPick((i) => (i + (e.key === 'ArrowDown' ? 1 : candidates.length - 1)) % candidates.length)
                return
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                insertMention(candidates[Math.min(pick, candidates.length - 1)])
                return
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                setMention(null)
                return
              }
            }
            onEnter(() => void send())(e)
          }}
          onPaste={onPaste}
        />
        <button className="btn" disabled={(!draft.trim() && !pending) || sending} onClick={() => void send()}>Send</button>
      </div>
    </div>
  )
}
