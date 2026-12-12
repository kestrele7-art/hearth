import { useEffect, useRef, useState } from 'react'
import { VoiceEngine, type VoiceState } from './VoiceEngine'
import { supabase } from '../lib/supabase'
import { useLive } from '../hooks/useLive'
import type { VoiceParticipant } from '../lib/types'

export function useVoice() {
  const [state, setState] = useState<VoiceState | null>(null)
  const ref = useRef<VoiceEngine | null>(null)
  ref.current ??= new VoiceEngine(setState)
  const engine = ref.current

  const refresh = async () => {
    const { serverId, status } = engine.state
    if (!serverId || status !== 'joined') return
    const { data, error } = await supabase
      .from('voice_participants').select('user_id, channel_id, server_id, session_id, muted').eq('server_id', serverId)
    if (!error) engine.sync(data as VoiceParticipant[])
  }
  // Follows the call's server even while you are looking at a different one.
  useLive(state?.serverId ? `server:${state.serverId}` : null, (e) => {
    if (e.event === 'voice' || e.event === 'resync') void refresh()
  })
  useEffect(() => () => void engine.leave(), [engine])

  return { state: state ?? engine.state, engine }
}
