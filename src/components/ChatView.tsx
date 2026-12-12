import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { supabase } from '../lib/supabase'
import { MAX_MESSAGE, attempt, check, errorText, formatTime } from '../lib/util'
import { useLive } from '../hooks/useLive'
import type { Message } from '../lib/types'
import { Avatar } from './ui'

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
  `id, author_id, content, created_at, edited_at, author:profiles!${s.table}_author_id_fkey(id, username, avatar_path)`

const byTime = (a: Message, b: Message) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)

function merge(list: Message[], incoming: Message[]) {
  const map = new Map(list.map((m) => [m.id, m]))
  incoming.forEach((m) => map.set(m.id, m))
  return [...map.values()].sort(byTime)
}

export default function ChatView({ source, userId, title }: { source: ChatSource; userId: string; title: string }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [hasOlder, setHasOlder] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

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
    })
  }

  useLayoutEffect(() => {
    const el = scroller.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const send = async () => {
    const content = draft.trim()
    if (!content || sending) return
    if (content.length > MAX_MESSAGE) return setError(`Messages can be at most ${MAX_MESSAGE} characters.`)
    setSending(true)
    setError('')
    try {
      const row = check(await supabase.from(source.table).insert({ [source.column]: source.id, content }).select(select(source)).single())
      stickToBottom.current = true
      setMessages((old) => merge(old, [row as unknown as Message]))
      setDraft('')
    } catch (e) {
      setError(errorText(e))
    }
    setSending(false)
  }

  const saveEdit = async () => {
    if (!editing) return
    const content = editing.text.trim()
    if (!content || content.length > MAX_MESSAGE) return
    const ok = await attempt(async () => {
      const row = check(await supabase.from(source.table).update({ content }).eq('id', editing.id).select(select(source)).single())
      setMessages((old) => merge(old, [row as unknown as Message]))
    })
    if (ok) setEditing(null)
  }

  const remove = (id: string) =>
    confirm('Delete this message?') &&
    attempt(async () => {
      check(await supabase.from(source.table).delete().eq('id', id))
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
    <div className="flex min-h-0 flex-1 flex-col">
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
        {messages.map((m) => (
          <div key={m.id} data-testid="message" className="group flex gap-3 rounded-md px-1 py-1.5 hover:bg-raised/40">
            <Avatar user={m.author} size={36} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-sm font-semibold">{m.author?.username ?? 'Unknown'}</span>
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
                <p className="text-sm break-words whitespace-pre-wrap">
                  {m.content}
                  {m.edited_at && <span className="ml-1 text-xs text-muted">(edited)</span>}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
      {error && <p role="alert" className="px-4 pb-1 text-sm text-red-400">{error}</p>}
      <div className="flex items-end gap-2 p-3 pt-1">
        <textarea
          className="input max-h-40 resize-none bg-raised" rows={1} maxLength={MAX_MESSAGE} aria-label="Message"
          placeholder={`Message ${title}`} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onEnter(() => void send())}
        />
        <button className="btn" disabled={!draft.trim() || sending} onClick={() => void send()}>Send</button>
      </div>
    </div>
  )
}
