// Real peer-to-peer audio. Every person connects directly to every other person
// (a "mesh"), which works well for small groups (we allow 6).
// Connection setup messages travel through the database function send_signal().
import { supabase } from '../lib/supabase'
import { errorText } from '../lib/util'
import { listen } from '../hooks/useLive'
import type { VoiceParticipant } from '../lib/types'

export type PeerState = 'connecting' | 'connected' | 'failed'

export interface VoiceState {
  channelId: string | null
  serverId: string | null
  status: 'idle' | 'joining' | 'joined'
  muted: boolean
  peers: Record<string, PeerState>
  error: string
  audioBlocked: boolean
  /** user ids that are talking right now (only people in your call; includes you) */
  speaking: Record<string, boolean>
}

const idle: VoiceState = {
  channelId: null, serverId: null, status: 'idle', muted: false, peers: {}, error: '', audioBlocked: false, speaking: {},
}

// "Is this person talking?" is decided by loudness. Raise SPEAK_LEVEL if background noise
// lights the ring up; lower it if quiet talkers are missed.
const SPEAK_LEVEL = 0.015
const SPEAK_HOLD_MS = 300 // keep the ring on briefly so it doesn't flicker between words

interface Meter {
  source: MediaStreamAudioSourceNode
  analyser: AnalyserNode
  samples: Float32Array<ArrayBuffer>
  lastLoud: number
}

interface Peer {
  userId: string
  session: string
  pc: RTCPeerConnection
  audio: HTMLAudioElement
  caller: boolean // the person who joined later makes the call
  pending: RTCIceCandidateInit[]
  restarts: number
  timer?: ReturnType<typeof setTimeout>
}

type Signal =
  | { type: 'offer' | 'answer'; sdp: string }
  | { type: 'candidate'; candidate: RTCIceCandidateInit }

const STUN: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }]

export function microphoneError(e: unknown): string {
  const name = (e as { name?: string })?.name
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Microphone permission was blocked. Click the lock/settings icon next to the address bar, allow the microphone, then try again.'
  if (name === 'NotFoundError') return 'No microphone was found. Plug one in and try again.'
  if (name === 'NotReadableError') return 'Your microphone is being used by another program.'
  return `Could not use the microphone: ${errorText(e)}`
}

export class VoiceEngine {
  state: VoiceState = idle
  private peers = new Map<string, Peer>()
  private stream: MediaStream | null = null
  private session = ''
  private userId = ''
  private iceServers = STUN
  private stopListening?: () => void
  private heartbeat?: ReturnType<typeof setInterval>
  private queue: Promise<unknown> = Promise.resolve()
  private early: any[] = [] // signals that arrive while we are still joining
  private generation = 0
  private audioCtx: AudioContext | null = null
  private meters = new Map<string, Meter>()
  private meterTimer?: ReturnType<typeof setInterval>

  constructor(private onChange: (s: VoiceState) => void) {}

  private set(patch: Partial<VoiceState>) {
    this.state = { ...this.state, ...patch }
    this.onChange(this.state)
  }

  async join(userId: string, channelId: string, serverId: string) {
    if (this.state.channelId === channelId) return
    await this.leave()
    const generation = ++this.generation
    const cancelled = () => generation !== this.generation
    this.userId = userId
    this.session = crypto.randomUUID()
    this.set({ ...idle, status: 'joining', channelId, serverId })

    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      return this.fail('This browser does not support voice calls (the site must be opened with https).')
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
    } catch (e) {
      if (!cancelled()) await this.fail(microphoneError(e))
      return
    }
    if (cancelled()) return stream.getTracks().forEach((t) => t.stop())
    this.stream = stream
    this.addMeter(userId, stream)
    stream.getAudioTracks()[0].onended = () => void this.fail('Your microphone was disconnected.')

    // Listen first, so no answer can slip past us.
    this.stopListening = listen(`user:${userId}`, (e) => {
      if (e.event !== 'signal') return
      if (this.state.status === 'joined') this.enqueue(() => this.onSignal(e.payload))
      else this.early.push(e.payload)
    })

    const { data, error } = await supabase.rpc('join_voice', { cid: channelId, session: this.session })
    if (cancelled()) return void supabase.rpc('leave_voice', { session: this.session })
    if (error) return this.fail(error.message)

    this.iceServers = await this.loadIceServers()
    if (cancelled()) return

    this.set({ status: 'joined' })
    for (const p of data as VoiceParticipant[]) {
      if (p.user_id !== userId) this.enqueue(() => this.call(p.user_id, p.session_id))
    }
    this.early.splice(0).forEach((s) => this.enqueue(() => this.onSignal(s)))
    this.heartbeat = setInterval(() => void this.beat(), 10_000)
  }

  async leave() {
    this.generation++
    const session = this.session
    const wasIn = this.state.channelId !== null
    this.cleanup()
    this.set(idle)
    if (wasIn) await supabase.rpc('leave_voice', { session })
  }

  toggleMute() {
    if (!this.stream) return
    const muted = !this.state.muted
    this.stream.getAudioTracks().forEach((t) => (t.enabled = !muted))
    this.set({ muted })
    void this.beat()
  }

  /** Browsers sometimes block sound until the user clicks. */
  unblockAudio() {
    this.set({ audioBlocked: false })
    this.peers.forEach((p) => void p.audio.play().catch(() => this.set({ audioBlocked: true })))
  }

  dismissError() {
    this.set({ error: '' })
  }

  /** Called when the participant list changes: drop people who left. */
  sync(participants: VoiceParticipant[]) {
    for (const peer of this.peers.values()) {
      const row = participants.find((p) => p.user_id === peer.userId)
      // The list may be slightly old, so double-check before hanging up.
      if (!row || row.channel_id !== this.state.channelId || row.session_id !== peer.session) void this.confirmStillHere(peer)
    }
  }

  private async confirmStillHere(peer: Peer) {
    const { data, error } = await supabase
      .from('voice_participants').select('channel_id, session_id').eq('user_id', peer.userId).maybeSingle()
    const gone = data?.channel_id !== this.state.channelId || data?.session_id !== peer.session
    if (!error && gone && this.peers.get(peer.userId) === peer) this.drop(peer.userId)
  }

  private async fail(message: string) {
    await this.leave()
    this.set({ error: message })
  }

  private cleanup() {
    clearInterval(this.heartbeat)
    clearInterval(this.meterTimer)
    this.meterTimer = undefined
    this.meters.forEach((m) => m.source.disconnect())
    this.meters.clear()
    void this.audioCtx?.close().catch(() => {})
    this.audioCtx = null
    this.stopListening?.()
    this.stopListening = undefined
    for (const id of [...this.peers.keys()]) this.drop(id)
    this.stream?.getTracks().forEach((t) => {
      t.onended = null
      t.stop()
    })
    this.stream = null
    this.early = []
  }

  private async beat() {
    const session = this.session
    const { data, error } = await supabase.rpc('voice_heartbeat', { session, is_muted: this.state.muted })
    if (session !== this.session || this.state.status !== 'joined') return
    if (!error && data === false) await this.fail('You were disconnected from voice (connection lost, removed, or joined somewhere else).')
  }

  private async loadIceServers(): Promise<RTCIceServer[]> {
    try {
      const { data } = await supabase.auth.getSession()
      const res = await fetch('/api/turn', {
        method: 'POST',
        headers: { authorization: `Bearer ${data.session?.access_token}` },
        signal: AbortSignal.timeout(5000),
      })
      if (!res.ok) return STUN
      const list = [(await res.json()).iceServers].flat() as RTCIceServer[]
      // Port 53 is blocked by browsers and only slows things down.
      const cleaned = list.map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => !/:53(\?|$)/.test(u)) }))
      return cleaned.length ? cleaned : STUN
    } catch {
      return STUN
    }
  }

  private enqueue(task: () => Promise<void>) {
    const generation = this.generation
    this.queue = this.queue
      .then(() => (generation === this.generation ? task() : undefined))
      .catch((e) => console.warn('voice:', e))
  }

  private send(peer: Peer, signal: Signal) {
    void supabase
      .rpc('send_signal', { target: peer.userId, from_session: this.session, to_session: peer.session, signal })
      .then(({ error }) => error && console.warn('signal failed:', error.message))
  }

  private setPeerState(userId: string, state: PeerState) {
    const failedMessage = 'Could not connect to someone in this call. Their network or yours may need a TURN server (see README).'
    const peers = { ...this.state.peers, [userId]: state }
    const anyFailed = Object.values(peers).includes('failed')
    this.set({ peers, error: anyFailed ? failedMessage : this.state.error === failedMessage ? '' : this.state.error })
  }

  private createPeer(userId: string, session: string, caller: boolean): Peer {
    this.drop(userId)
    const pc = new RTCPeerConnection({ iceServers: this.iceServers })
    const audio = new Audio()
    audio.autoplay = true
    const peer: Peer = { userId, session, pc, audio, caller, pending: [], restarts: 0 }
    this.peers.set(userId, peer)
    this.stream!.getTracks().forEach((t) => pc.addTrack(t, this.stream!))
    pc.onicecandidate = (e) => e.candidate && this.send(peer, { type: 'candidate', candidate: e.candidate.toJSON() })
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track])
      audio.srcObject = stream
      this.addMeter(userId, stream)
      audio.play().catch((err) => {
        if (err.name === 'NotAllowedError') this.set({ audioBlocked: true })
      })
    }
    pc.onconnectionstatechange = () => {
      if (this.peers.get(userId) !== peer) return
      if (pc.connectionState === 'connected') {
        clearTimeout(peer.timer)
        peer.restarts = 0
        this.setPeerState(userId, 'connected')
      } else if (pc.connectionState === 'failed') {
        this.retry(peer)
      } else if (pc.connectionState === 'disconnected') {
        this.setPeerState(userId, 'connecting')
        this.arm(peer)
      }
    }
    this.setPeerState(userId, 'connecting')
    this.arm(peer)
    return peer
  }

  private arm(peer: Peer) {
    clearTimeout(peer.timer)
    peer.timer = setTimeout(() => this.retry(peer), 15_000)
  }

  private retry(peer: Peer) {
    if (this.peers.get(peer.userId) !== peer || peer.pc.connectionState === 'connected') return
    clearTimeout(peer.timer)
    if (peer.restarts >= 2) return this.setPeerState(peer.userId, 'failed')
    peer.restarts++
    this.setPeerState(peer.userId, 'connecting')
    if (peer.caller) this.enqueue(() => this.offer(peer, true))
    this.arm(peer)
  }

  private async offer(peer: Peer, iceRestart = false) {
    await peer.pc.setLocalDescription(await peer.pc.createOffer({ iceRestart }))
    this.send(peer, { type: 'offer', sdp: peer.pc.localDescription!.sdp })
  }

  private async call(userId: string, session: string) {
    await this.offer(this.createPeer(userId, session, true))
  }

  private async onSignal(msg: any) {
    const { from, fromSession, toSession, signal } = msg as { from: string; fromSession: string; toSession: string; signal: Signal }
    if (toSession !== this.session || from === this.userId) return
    let peer = this.peers.get(from)
    // Candidates can arrive before the offer: create the peer and hold them.
    if (!peer || peer.session !== fromSession) {
      if (signal.type === 'answer') return
      peer = this.createPeer(from, fromSession, false)
    }
    const { pc } = peer
    if (signal.type === 'candidate') {
      if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate).catch(() => {})
      else peer.pending.push(signal.candidate)
      return
    }
    if (signal.type === 'answer' && pc.signalingState !== 'have-local-offer') return
    await pc.setRemoteDescription({ type: signal.type, sdp: signal.sdp })
    for (const c of peer.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {})
    if (signal.type === 'offer') {
      await pc.setLocalDescription(await pc.createAnswer())
      this.send(peer, { type: 'answer', sdp: pc.localDescription!.sdp })
    }
  }

  private drop(userId: string) {
    const peer = this.peers.get(userId)
    if (!peer) return
    this.peers.delete(userId)
    clearTimeout(peer.timer)
    peer.pc.onicecandidate = peer.pc.ontrack = peer.pc.onconnectionstatechange = null
    peer.pc.close()
    peer.audio.srcObject = null
    this.removeMeter(userId)
    const peers = { ...this.state.peers }
    delete peers[userId]
    const speaking = { ...this.state.speaking }
    delete speaking[userId]
    this.set({ peers, speaking })
  }

  // ----- Speaking detection (the orange ring) -----
  // Every browser listens to the audio it already has (your mic and each friend's voice)
  // and checks how loud it is. Nothing extra is sent over the network or stored.
  private addMeter(id: string, stream: MediaStream) {
    this.removeMeter(id)
    if (stream.getAudioTracks().length === 0) return
    try {
      const ctx = (this.audioCtx ??= new AudioContext())
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      source.connect(analyser) // deliberately NOT connected to the speakers (the <audio> element plays it)
      this.meters.set(id, { source, analyser, samples: new Float32Array(analyser.fftSize), lastLoud: -Infinity })
      this.meterTimer ??= setInterval(() => this.measure(), 100)
    } catch {
      // No ring in this browser, but voice still works.
    }
  }

  private removeMeter(id: string) {
    const meter = this.meters.get(id)
    if (!meter) return
    meter.source.disconnect()
    this.meters.delete(id)
  }

  private measure() {
    const now = performance.now()
    const next: Record<string, boolean> = {}
    for (const [id, m] of this.meters) {
      m.analyser.getFloatTimeDomainData(m.samples)
      let sum = 0
      for (const v of m.samples) sum += v * v
      if (Math.sqrt(sum / m.samples.length) > SPEAK_LEVEL) m.lastLoud = now
      const muted = id === this.userId && this.state.muted
      if (!muted && now - m.lastLoud < SPEAK_HOLD_MS) next[id] = true
    }
    const before = this.state.speaking
    const same = Object.keys(next).length === Object.keys(before).length && Object.keys(next).every((k) => before[k])
    if (!same) this.set({ speaking: next })
  }
}
