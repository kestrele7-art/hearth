import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'

const SEND_EVERY = 3000 // while you keep typing, tell the others at most this often
const SHOW_FOR = 5000 // someone who stops sending disappears after this long

/**
 * "Sam is typing…". Uses a private live channel named typing:<chat id>; nothing is stored.
 * The database only lets people who can read that chat listen or send (migration-009).
 */
export function useTyping(chatId: string, userId: string) {
  const [typing, setTyping] = useState<Record<string, number>>({}) // user id -> when to stop showing
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const ready = useRef(false)
  const lastSent = useRef(0)

  useEffect(() => {
    let closed = false
    let channel: ReturnType<typeof supabase.channel> | null = null
    void supabase.realtime.setAuth().then(() => {
      if (closed) return
      channel = supabase
        .channel(`typing:${chatId}`, { config: { private: true, broadcast: { self: false } } })
        .on('broadcast', { event: 'typing' }, (m) => {
          const id = m.payload?.user_id
          if (typeof id === 'string' && id !== userId) setTyping((t) => ({ ...t, [id]: Date.now() + SHOW_FOR }))
        })
        .subscribe((status) => {
          ready.current = status === 'SUBSCRIBED'
        })
      channelRef.current = channel
    })
    return () => {
      closed = true
      ready.current = false
      channelRef.current = null
      if (channel) void supabase.removeChannel(channel)
    }
  }, [chatId, userId])

  // Drop people whose time ran out.
  useEffect(() => {
    if (Object.keys(typing).length === 0) return
    const timer = setInterval(() => {
      const now = Date.now()
      setTyping((old) => {
        const next = Object.fromEntries(Object.entries(old).filter(([, until]) => until > now))
        return Object.keys(next).length === Object.keys(old).length ? old : next
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [typing])

  /** Call whenever the person types. Sends at most one notice every few seconds. */
  const notifyTyping = useCallback(() => {
    const now = Date.now()
    if (!ready.current || now - lastSent.current < SEND_EVERY) return
    lastSent.current = now
    void channelRef.current?.send({ type: 'broadcast', event: 'typing', payload: { user_id: userId } })
  }, [userId])

  /** Call after you send a message, so the next one announces itself right away. */
  const resetTyping = useCallback(() => {
    lastSent.current = 0
  }, [])

  /** Someone's message arrived, so they are obviously not typing any more. */
  const clearTyper = useCallback((id: string) => {
    setTyping((old) => {
      if (!(id in old)) return old
      const { [id]: _gone, ...rest } = old
      return rest
    })
  }, [])

  return { typingIds: Object.keys(typing), notifyTyping, resetTyping, clearTyper }
}
