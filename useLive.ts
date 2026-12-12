import { useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'

/** An event from the database. "resync" means: reload everything, you may have missed something. */
export interface LiveEvent {
  event: string
  payload: Record<string, any>
}
type Listener = (e: LiveEvent) => void

// One websocket subscription per topic, shared by every component that listens to it.
const topics = new Map<string, { listeners: Set<Listener>; close: () => void }>()

export function listen(topic: string, listener: Listener): () => void {
  let entry = topics.get(topic)
  if (!entry) {
    const listeners = new Set<Listener>()
    const emit = (e: LiveEvent) => listeners.forEach((l) => l(e))
    let closed = false
    let channel: ReturnType<typeof supabase.channel> | null = null
    supabase.realtime.setAuth().then(() => {
      if (closed) return
      channel = supabase
        .channel(topic, { config: { private: true } })
        .on('broadcast', { event: '*' }, (m) => emit({ event: m.event, payload: m.payload ?? {} }))
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') emit({ event: 'resync', payload: {} })
        })
    })
    entry = {
      listeners,
      close: () => {
        closed = true
        if (channel) supabase.removeChannel(channel)
      },
    }
    topics.set(topic, entry)
  }
  entry.listeners.add(listener)
  const current = entry
  return () => {
    current.listeners.delete(listener)
    if (current.listeners.size === 0 && topics.get(topic) === current) {
      current.close()
      topics.delete(topic)
    }
  }
}

export function useLive(topic: string | null, listener: Listener) {
  const ref = useRef(listener)
  ref.current = listener
  useEffect(() => (topic ? listen(topic, (e) => ref.current(e)) : undefined), [topic])
}
